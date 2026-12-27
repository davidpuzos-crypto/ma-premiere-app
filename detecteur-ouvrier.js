/* ============================================================
   DÉTECTEUR, à l'arrière-plan — télécharge le modèle une fois, le garde, puis note des passages
   Lancé par detecteur.js, dans un Worker. Aucun texte ne sort de l'appareil : la seule chose demandée au réseau, ce sont les
   fichiers du modèle, à côté du site. Pour tout arrêter, la page ferme le Worker : rien ne reste en mémoire.
============================================================ */
import { openTokens } from './detecteur-jetons.js';

let ort = null;
let session = null;
let tokens = null;
let longest = 512;
const dropped = new Set();                                     // les demandes abandonnées
const say = (what, more) => postMessage({ what, ...more });
const failed = (code, e) => { const x = new Error(String((e && e.message) || e || code)); x.code = code; return x; };
const heavy = e => /memory|allocat|bad_alloc|out of bounds|RangeError|Aborted|unreachable/i.test(String(e && (e.name + ' ' + e.message)) || String(e));
const full = e => /quota|storage|space|disk/i.test(String(e && (e.name + ' ' + e.message)));

async function sameAs(bytes, sha256) {
  if (!(self.crypto && crypto.subtle)) return true;
  const print = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(print, b => (b < 16 ? '0' : '') + b.toString(16)).join('') === sha256;
}
/** Un fichier : la copie gardée, sinon le réseau, avec l'avancement. Une copie abîmée est redemandée (again : elle se télécharge donc). */
async function take(box, base, file, step, again) {
  const url = new URL(file.path, base).href;
  const key = `${url}?${file.sha256.slice(0, 16)}`;
  const kept = await box.match(key);
  if (kept) {
    const bytes = new Uint8Array(await kept.arrayBuffer());
    if (bytes.length === file.bytes && await sameAs(bytes, file.sha256)) { step(file.bytes); return bytes; }
    again();
    await box.delete(key);
  }
  let bytes = null;
  try {
    const res = await fetch(key, { cache: 'no-store', credentials: 'omit' });
    if (!res.ok) throw new Error(`${file.path} : ${res.status}`);
    bytes = new Uint8Array(file.bytes);
    let at = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > bytes.length) throw new Error(`${file.path} : trop long`);
      bytes.set(value, at);
      at += value.length;
      step(value.length);
    }
    if (at !== bytes.length) throw new Error(`${file.path} : incomplet`);
  } catch (e) { throw failed(heavy(e) ? 'memory' : 'offline', e); }
  if (!await sameAs(bytes, file.sha256)) throw failed('offline', `${file.path} : contenu inattendu`);
  try { await box.put(key, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) } })); }
  catch (e) { throw failed('space', e); }
  return bytes;
}

async function open({ base, box: name, files, tokens: max, light }) {
  longest = max;
  const total = files.reduce((n, f) => n + f.bytes, 0);
  let box;
  try { box = await caches.open(name); } catch (e) { throw failed('space', e); }
  // les fichiers d'un modèle d'avant n'ont plus à prendre de place
  const wanted = new Set(files.map(f => `${new URL(f.path, base).href}?${f.sha256.slice(0, 16)}`));
  let missing = 0;
  const have = new Set((await box.keys()).map(r => r.url));
  for (const url of have) if (!wanted.has(url)) await box.delete(url);
  files.forEach(f => { if (!have.has(`${new URL(f.path, base).href}?${f.sha256.slice(0, 16)}`)) missing += f.bytes; });
  if (missing && navigator.storage && navigator.storage.estimate) {
    const { quota, usage } = await navigator.storage.estimate().catch(() => ({}));
    if (quota && quota - usage < missing * 1.1) throw failed('space', `${Math.round((quota - usage) / 1e6)} Mo libres`);
  }
  let done = 0;
  let told = 0;
  const step = n => { done += n; if (done - told > 250000 || done === total) { told = done; say('step', { done, total, fetched: missing > 0 }); } };
  const parts = {};
  for (const f of files) (parts[f.role] = parts[f.role] || []).push(await take(box, base, f, step, () => { missing += f.bytes; }));
  tokens = openTokens(new TextDecoder().decode(parts.words[0]));
  // le moteur de calcul : un seul fichier de code, lu dans la copie gardée (sans réseau, il n'est nulle part ailleurs)
  const code = URL.createObjectURL(new Blob([parts.code[0]], { type: 'text/javascript' }));
  try { ort = await import(code); } catch (e) { ort = await import(new URL(files.find(f => f.role === 'code').path, base).href); } finally { URL.revokeObjectURL(code); }
  ort.env.logLevel = 'error';
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = parts.engine[0].buffer;
  let whole = parts.model[0];
  if (parts.model.length > 1) {
    whole = new Uint8Array(parts.model.reduce((n, p) => n + p.length, 0));
    let at = 0;
    parts.model.forEach((p, i) => { whole.set(p, at); at += p.length; parts.model[i] = null; });
  }
  try {
    session = await ort.InferenceSession.create(whole, {
      executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false,
      // light : les poids restent sur 4 bits en mémoire. Sinon ils sont dépliés une fois pour toutes : un peu plus vite, 230 Mo de plus.
      ...(light ? {} : { extra: { session: { disable_quant_qdq: '1' } } }),
    });
    await run([tokens.tokensOf('Un essai.')[0], tokens.tokensOf('Un essai.')[1]]);
  } catch (e) { throw failed(heavy(e) ? 'memory' : 'old', e); }
}
async function run(ids) {
  const input = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
  const out = await session.run({ input_ids: input });
  const l = Array.from(out.logits.data);
  if (input.dispose) input.dispose();
  if (l.length === 1) return l[0];
  // trois réponses : écrit par une personne, par une IA, par les deux. La note est l'écart entre « IA » et « personne ».
  const top = Math.max(...l.slice(1));
  return top + Math.log(l.slice(1).reduce((n, x) => n + Math.exp(x - top), 0)) - l[0];
}

let line = Promise.resolve();
say('here', {});
onmessage = ({ data }) => {
  if (data.what === 'drop') { for (const id of data.ids || []) dropped.add(id); return; }
  line = line.then(async () => {
    if (data.what === 'open') { await open(data); say('ready', {}); return; }
    await new Promise(next => setTimeout(next));                // laisse arriver un « drop » avant de commencer le passage suivant
    if (dropped.delete(data.id)) return;
    const ids = tokens.tokensOf(data.text).slice(0, longest);  // un passage sur mille est plus long que cela : il perd sa fin
    say('note', { id: data.id, note: await run(ids), tokens: ids.length });
  }).catch(e => say('error', { id: data.id, code: e.code || (heavy(e) ? 'memory' : 'broken'), message: String(e.message || e) }));
};
