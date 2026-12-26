// Sert le dossier du dessus, pour la page d'essai : node tests/detecteur.serveur.mjs [port]. Aucun en-tête particulier, comme sur le vrai site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };
export function serve(port = 0, root = ROOT) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const at = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/essai.html'));
    asked.push(req.url);
    if (!at.startsWith(root) || !fs.existsSync(at) || !fs.statSync(at).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(at)] || 'application/octet-stream', 'Content-Length': fs.statSync(at).size });
    fs.createReadStream(at).pipe(res);
  });
  return new Promise(yes => server.listen(port, '127.0.0.1', () => yes({ url: `http://127.0.0.1:${server.address().port}/`, asked, close: () => server.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) serve(Number(process.argv[2]) || 8123).then(s => console.log(s.url));
