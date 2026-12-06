// On-device gym photo verifier. Runs CLIP (Xenova/clip-vit-base-patch32) in the browser with transformers.js.
// Downloads the model once (cached by the browser), then works offline. Photos never leave the phone.
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
const MODEL = 'Xenova/clip-vit-base-patch32';
const LABEL_VERSION = 'v1';

export const POS = [
  'a photo inside a gym with exercise machines',
  'a photo of dumbbells on a rack in a gym',
  'a photo of a barbell with weight plates',
  'a mirror selfie of a person in a gym',
  'a photo of a person lifting weights in a gym',
  'a photo of treadmills and cardio machines in a fitness center',
  'a photo of a squat rack and bench in a gym',
  'a photo of a cable machine in a gym'
];
export const NEG = [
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
const LABELS = [...POS, ...NEG];
const NICE = s => s.replace(/^a (photo|selfie|screenshot|mirror selfie) (of |inside )?/, '').replace(/^a /, '');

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
export async function analyse(blob) {
  if (window.__aiStub) return window.__aiStub(blob);
  const img = await T.RawImage.fromBlob(blob);
  const inputs = await processor(img);
  const { image_embeds } = await vision(inputs);
  const emb = norm(Array.from(image_embeds.data));
  const logits = labelEmb.map(t => 100 * dot(emb, t));
  const m = Math.max(...logits);
  const ex = logits.map(x => Math.exp(x - m)); const sum = ex.reduce((a, b) => a + b, 0);
  const p = ex.map(x => x / sum);
  let score = 0; for (let i = 0; i < POS.length; i++) score += p[i];
  let ti = 0; p.forEach((v, i) => { if (v > p[ti]) ti = i; });
  return { score, top: NICE(LABELS[ti]), topIsGym: ti < POS.length, emb: emb.map(x => Math.round(x * 1e4) / 1e4) };
}
