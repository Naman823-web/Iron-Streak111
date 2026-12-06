// On-device gym photo verifier. Runs CLIP (Xenova/clip-vit-base-patch32) in the browser with transformers.js.
// Downloads the model once (cached by the browser), then works offline. Photos never leave the phone.
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
const MODEL = 'Xenova/clip-vit-base-patch32';
const LABEL_VERSION = 'v2';

// Check 1: what is in the photo (gym equipment vs everything else, including home workouts)
export const POS = [
  'a photo inside a commercial gym with rows of exercise machines',
  'a photo of a gym floor with racks of dumbbells and big mirrors',
  'a photo of a squat rack and barbell in a gym',
  'a photo of a cable crossover machine in a gym',
  'a photo of treadmills and cardio machines in a fitness center',
  'a mirror selfie of a person in a gym with machines behind',
  'a photo of a person lifting weights in a busy gym',
  'a photo of weight plates stacked on a rack in a gym'
];
export const NEG = [
  'a photo of dumbbells on the floor at home',
  'a home workout setup in a bedroom or living room',
  'a robot vacuum cleaner on a floor',
  'a photo of household items on a floor',
  'a photo of a tiled floor inside a house',
  'a photo of furniture like a sofa, bed or table',
  'a photo of a yoga mat at home',
  'a photo of a bedroom',
  'a photo of a living room at home',
  'a photo of an office or classroom',
  'a photo of a street or outdoors',
  'a photo of food',
  'a screenshot of a phone screen',
  'a photo of a computer monitor or TV screen',
  'a selfie of a person at home',
  'a dark blurry photo',
  'a photo of a car or bike',
  'a photo of a kitchen',
  'a photo of a shop or mall'
];
// Check 2: where the photo was taken (a real gym vs a home or anywhere else)
const PLACE_GYM = ['a photo taken inside a commercial gym or fitness center', 'a photo of a public gym full of equipment'];
const PLACE_OTHER = ['a photo taken inside a house or apartment', 'a photo of a room in someone\'s home', 'a photo taken outdoors', 'a photo of a screen or a printed picture'];
const LABELS = [...POS, ...NEG, ...PLACE_GYM, ...PLACE_OTHER];
const NICE = s => s.replace(/^a (photo|selfie|screenshot|mirror selfie|home workout setup) (of |inside |taken inside )?/, '').replace(/^a /, '');

let T = null, processor = null, vision = null, labelEmb = null, loading = null;

const norm = a => { let s = 0; for (const x of a) s += x * x; s = Math.sqrt(s) || 1; return a.map(x => x / s); };
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export function isLoaded() { return !!(vision && labelEmb); }

// kv: {get(key), set(key,val)}; onProgress(fraction 0..1, text)
export function load(kv, onProgress = () => {}) {
  if (loading) return loading;
  loading = (async () => {
    if (window.__aiStub) { labelEmb = [[1]]; vision = true; onProgress(1, 'ready'); return; }
    T = await import(TJS);
    T.env.allowLocalModels = false;
    const files = new Map();
    const prog = p => {
      if (p && p.status === 'progress' && p.file) {
        files.set(p.file, [p.loaded || 0, p.total || 0]);
        let l = 0, t = 0; for (const [a, b] of files.values()) { l += a; t += b; }
        if (t) onProgress(Math.min(.99, l / t), `${(l / 1048576).toFixed(0)} / ${(t / 1048576).toFixed(0)} MB`);
      }
    };
    processor = await T.AutoProcessor.from_pretrained(MODEL, { progress_callback: prog });
    vision = await T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback: prog });
    const cached = await kv.get('labelEmb');
    if (cached && cached.v === LABEL_VERSION && cached.n === LABELS.length) labelEmb = cached.e;
    else {
      const tok = await T.AutoTokenizer.from_pretrained(MODEL, { progress_callback: prog });
      const text = await T.CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback: prog });
      const inputs = tok(LABELS, { padding: true, truncation: true });
      const { text_embeds } = await text(inputs);
      const d = text_embeds.dims[1], data = Array.from(text_embeds.data);
      labelEmb = LABELS.map((_, i) => norm(data.slice(i * d, (i + 1) * d)));
      await kv.set('labelEmb', { v: LABEL_VERSION, n: LABELS.length, e: labelEmb });
      try { await text.dispose?.(); } catch {}
    }
    onProgress(1, 'ready');
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

// Returns {score: 0..1 gym probability, top: label text, gym: bool-ish top is positive, emb: normalized image embedding}
const softmax = xs => { const m = Math.max(...xs), ex = xs.map(x => Math.exp(x - m)), t = ex.reduce((a, b) => a + b, 0); return ex.map(x => x / t); };

// Returns {pass, score 0..1, equip, place, home, top, emb}
export async function analyse(blob) {
  if (window.__aiStub) return window.__aiStub(blob);
  const img = await T.RawImage.fromBlob(blob);
  const inputs = await processor(img);
  const { image_embeds } = await vision(inputs);
  const emb = norm(Array.from(image_embeds.data));
  const logit = i => 100 * dot(emb, labelEmb[i]);
  const nC = POS.length + NEG.length, nP = PLACE_GYM.length + PLACE_OTHER.length;
  const pc = softmax(Array.from({ length: nC }, (_, i) => logit(i)));
  const pp = softmax(Array.from({ length: nP }, (_, i) => logit(nC + i)));
  let equip = 0; for (let i = 0; i < POS.length; i++) equip += pc[i];
  let place = 0; for (let i = 0; i < PLACE_GYM.length; i++) place += pp[i];
  let ti = 0; pc.forEach((v, i) => { if (v > pc[ti]) ti = i; });
  const home = pp[PLACE_GYM.length] + pp[PLACE_GYM.length + 1] > .5 || (ti >= POS.length && ti < POS.length + 7);
  const pass = equip >= .55 && place >= .6 && ti < POS.length;
  return { pass, score: Math.min(equip, place), equip, place, home, top: NICE(LABELS[ti]), emb: emb.map(x => Math.round(x * 1e4) / 1e4) };
}
