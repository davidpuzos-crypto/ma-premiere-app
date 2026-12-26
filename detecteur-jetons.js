/* ============================================================
   JETONS — du texte aux numéros que lit le modèle du détecteur
   Calculs seuls : ni page, ni réseau. Même découpage que celui de mmBERT (BPE, à la façon de Gemma), avec un vocabulaire réduit au
   français : un mot absent se découpe en morceaux plus petits, puis en lettres, puis en octets. Rien ne se perd.
   Le vocabulaire (vocab.txt) : un morceau par ligne, dans l'ordre des numéros ; la première ligne dit son genre.
============================================================ */
const SPACE = '\u2581';                                        // une espace, dans le vocabulaire
const encoder = new TextEncoder();
const bytesOf = c => Array.from(encoder.encode(c), b => '<0x' + (b < 16 ? '0' : '') + b.toString(16).toUpperCase() + '>');
const REMEMBERED = 50000;

export function openTokens(file) {
  const pieces = file.split('\n');
  if (pieces.shift() !== 'bpe') throw new Error('vocabulaire inconnu');
  if (pieces[pieces.length - 1] === '') pieces.pop();
  const ids = new Map(pieces.map((p, i) => [p, i]));
  const unknown = ids.get('<unk>');
  const first = ids.get('<bos>');
  const last = ids.get('<eos>');
  let seen = new Map();                                        // les mots déjà découpés
  /** Un mot : ses lettres, puis toujours la fusion de deux voisins dont le produit a le plus petit numéro. */
  function wordOf(word) {
    const parts = [];
    for (const c of word) {
      if (ids.has(c)) { parts.push(c); continue; }
      const raw = bytesOf(c);
      if (raw.every(b => ids.has(b))) parts.push(...raw); else parts.push('<unk>');
    }
    for (;;) {
      let rank = Infinity;
      let at = -1;
      for (let i = 0; i + 1 < parts.length; i++) {
        const v = ids.get(parts[i] + parts[i + 1]);
        if (v !== undefined && v < rank) { rank = v; at = i; }
      }
      if (at < 0) break;
      parts.splice(at, 2, parts[at] + parts[at + 1]);
    }
    return parts.map(p => (ids.has(p) ? ids.get(p) : unknown));
  }
  return {
    size: pieces.length,
    /** Les numéros d'un texte, début et fin compris. */
    tokensOf(text) {
      const flat = text.replace(/\s+/g, ' ').trim();
      const out = [first];
      if (flat) {
        for (const word of flat.split(' ')) {
          const key = SPACE + word;
          let part = seen.get(key);
          if (!part) { part = wordOf(key); if (seen.size > REMEMBERED) seen = new Map(); seen.set(key, part); }
          for (const id of part) out.push(id);
        }
      }
      out.push(last);
      return out;
    },
  };
}
