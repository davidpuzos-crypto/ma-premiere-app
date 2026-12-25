'use strict';
// Une bibliothèque Zotero simulée, qui répond comme api.zotero.org (d'après des réponses réelles relevées le 24 décembre 2026).
// Aucun compte réel. Dans node : createZotero({ call: api.fetch, … }). Dans le navigateur : await api.on(contexte).
//   api.requests        toutes les demandes reçues : { url, path, query, headers }
//   api.turns           réponses imposées aux prochaines demandes, dans l'ordre : { cut: true }, { status: 429, headers: { 'Retry-After': '3' } }, null (réponse normale)
//   api.down = true     plus de réseau, jusqu'à nouvel ordre ; api.slow = ms : chaque réponse attend

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'HEAD, GET, POST, PUT, PATCH, DELETE',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, If-None-Match, If-Modified-Since-Version, If-Unmodified-Since-Version, Zotero-API-Key, Zotero-API-Version, Zotero-Schema-Version, Zotero-Write-Token',
  'Access-Control-Expose-Headers': 'Backoff, ETag, Last-Modified-Version, Link, Retry-After, Total-Results, Zotero-API-Version',
  'Access-Control-Max-Age': '86400',
};
const SIGNS = '23456789ABCDEFGHIJKLMNPQRSTUVWXYZ';
const NAMES = [['Arnaud', 'Lise'], ['Besson', 'Marc'], ['Caron', 'Élodie'], ['Durieux', 'Paul'], ['Évrard', 'Nadia'], ['Fabre', 'Hugo'], ['Girard', 'Inès'], ['Hoarau', 'Luc'], ['Imbert', 'Zoé'], ['Joly', 'Rémi'], ['Lefèvre', 'Anne'], ['Œuvrard', 'Jean']];
const THEMES = ['Les ponts suspendus', 'L\'écriture au quotidien', 'Apprendre à relire', 'Mesurer le vent', 'Une histoire des câbles', 'La ville et le fleuve', 'Tenir un journal', 'Ce que lisent les ingénieurs'];
const wait = ms => new Promise(r => setTimeout(r, ms));

/** n fiches inventées, toutes différentes, dans la forme que rend format=csljson. */
const someRefs = n => Array.from({ length: n }, (_, i) => {
  const [family, given] = NAMES[i % NAMES.length];
  const base = { title: `${THEMES[i % THEMES.length]}, ${i + 1}`, author: [{ family, given }], issued: { 'date-parts': [[1990 + (i % 35)]] }, abstract: 'Un résumé, qui ne sert à rien ici. '.repeat(6), 'citation-key': `cle${i}` };
  return i % 3 ? { type: 'book', ...base, publisher: 'Éditions du Lac', 'publisher-place': 'Lyon' } : { type: 'article-journal', ...base, 'container-title': 'Revue des méthodes', volume: String(1 + (i % 20)), page: `${i + 1}-${i + 9}`, issued: { 'date-parts': [[1990 + (i % 35), 3, 5]], season: 'DL' } };
});

/** items : un nombre de fiches inventées, ou les fiches elles-mêmes, de la plus ancienne à la dernière ajoutée. */
function createZoteroApi({ userID = 4242, username = 'lectrice_essai', key = 'EssaiSansValeur123456789', items = 0, access = { user: { library: true } }, version = 100 } = {}) {
  const lib = new Map();                 // clé → { data, version, kind, at }
  let count = 0;
  const newKey = () => { count += 1; let n = count * 7919; let s = ''; while (s.length < 8) { s += SIGNS[n % SIGNS.length]; n = Math.floor(n / SIGNS.length) + count; } return lib.has(s) ? newKey() : s; };
  const api = {
    userID, username, key, access, requests: [], turns: [], down: false, slow: 0,
    get version() { return version; },
    add(data, kind = 'ref') { const k = newKey(); version += 1; lib.set(k, { data, version, kind, at: count }); return k; },
    change(k, more) { version += 1; const it = lib.get(k); lib.set(k, { ...it, data: { ...it.data, ...more }, version }); },
    remove(k) { version += 1; lib.delete(k); },
    /** L'adresse d'une référence, telle que Zotero l'écrit dans Word. */
    uri: k => `http://zotero.org/users/${userID}/items/${k}`,
    keys: () => [...lib.keys()],
    handle, fetch: fakeFetch, on,
  };
  for (const data of typeof items === 'number' ? someRefs(items) : items) api.add(data);

  function handle({ url, method = 'GET', headers = {} }) {
    const u = new URL(url);
    const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const out = (status, body = '', more = {}) => ({ status, body: typeof body === 'string' ? body : JSON.stringify(body), headers: { ...CORS, 'Zotero-API-Version': '3', 'Content-Type': typeof body === 'string' ? 'text/html; charset=UTF-8' : 'application/json', ...more } });
    if (method === 'OPTIONS') return out(200);
    const query = Object.fromEntries(u.searchParams);
    api.requests.push({ url, path: u.pathname, query, headers: h });
    if (api.down) return { cut: true };
    const turn = api.turns.shift();
    if (turn) return turn.cut ? turn : out(turn.status, turn.body || '', turn.headers);
    if (h['zotero-api-key'] !== api.key) return out(403, 'Forbidden');
    if (u.pathname === '/keys/current') return out(200, { key: api.key, userID, username, displayName: '', access: api.access });
    if (u.pathname !== `/users/${userID}/items/top` || !(api.access.user && api.access.user.library)) return out(403, 'Forbidden');
    const at = { 'Last-Modified-Version': String(version) };
    if (Number(h['if-modified-since-version']) >= version) return out(304, '', at);
    const not = (query.itemType || '').startsWith('-') ? query.itemType.slice(1).split(' || ') : [];
    const only = query.itemKey ? query.itemKey.split(',') : null;
    if (only && only.length > 50) return out(400, 'Cannot specify more than 50 item keys');
    const list = [...lib].filter(([k, it]) => !not.includes(it.kind) && (!only || only.includes(k)))
      .sort((a, b) => (query.sort === 'dateAdded' ? b[1].at - a[1].at : b[1].version - a[1].version) * (query.direction === 'asc' ? -1 : 1));
    at['Total-Results'] = String(list.length);
    if (query.format === 'versions') return out(200, Object.fromEntries(list.map(([k, it]) => [k, it.version])), at);
    if (query.format !== 'csljson') return out(400, 'Invalid \'format\' value', at);
    const from = Number(query.start) || 0;
    return out(200, { items: list.slice(from, from + Math.min(100, Number(query.limit) || 25)).map(([k, it]) => ({ id: `${userID + 1000}/${k}`, ...(it.kind === 'ref' ? it.data : { type: 'document', title: it.data.title || 'scan.pdf' }) })) }, at);
  }
  async function fakeFetch(url, init = {}) {
    if (api.slow) await wait(api.slow);
    const a = handle({ url, method: init.method, headers: init.headers });
    if (a.cut) throw new TypeError('Failed to fetch');
    return new Response(a.status === 304 ? null : a.body, { status: a.status, headers: a.headers });
  }
  /** Branche la bibliothèque simulée sur un contexte ou une page de Playwright. */
  function on(context) {
    return context.route('https://api.zotero.org/**', async route => {
      const r = route.request();
      if (api.slow) await wait(api.slow);
      const a = handle({ url: r.url(), method: r.method(), headers: await r.allHeaders() });
      return (a.cut ? route.abort('internetdisconnected') : route.fulfill({ status: a.status, headers: a.headers, body: a.body })).catch(() => {});      // page déjà fermée
    });
  }
  return api;
}
module.exports = { createZoteroApi, someRefs };
