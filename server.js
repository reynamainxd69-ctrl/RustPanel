// Run: PLUGIN_TOKEN=secret ADMIN_PASSWORD=secret2 node server.js   (Node 18+, no dependencies)
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
const TOKEN = process.env.PLUGIN_TOKEN || 'change-me';
const ADMIN = process.env.ADMIN_PASSWORD || 'admin';
const FILE = path.join(__dirname, 'data.json');

let db = { chat: [], reports: [], events: [] };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch {}
let players = [], max = 0, lastSeen = 0, queue = [];

setInterval(() => fs.writeFile(FILE, JSON.stringify(db), () => {}), 30000);
const cap = (a, n) => { if (a.length > n) a.splice(0, a.length - n); };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(ok => {
  let b = '';
  req.on('data', d => { b += d; if (b.length > 1e6) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(b)); } catch { ok({}); } });
});

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  const isPlugin = req.headers['x-token'] === TOKEN;
  const isAdmin = req.headers['x-admin'] === ADMIN;

  if (req.method === 'GET' && url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
  }
  if (url === '/api/ingest' && req.method === 'POST') {
    if (!isPlugin) return send(res, 401, {});
    const e = await body(req); e.t = Date.now(); lastSeen = e.t;
    if (e.type === 'players') { players = Array.isArray(e.players) ? e.players : []; max = e.max || 0; }
    else if (e.type === 'chat') { db.chat.push(e); cap(db.chat, 500); }
    else if (e.type === 'report') { e.status = 'open'; e.rid = e.t + '-' + Math.random().toString(36).slice(2, 6); db.reports.push(e); cap(db.reports, 300); }
    else if (e.type === 'join' || e.type === 'leave') { db.events.push(e); cap(db.events, 200); }
    return send(res, 200, {});
  }
  if (url === '/api/plugin/commands') {
    if (!isPlugin) return send(res, 401, {});
    const q = queue; queue = []; return send(res, 200, q);
  }
  if (!isAdmin) return send(res, 401, { error: 'unauthorized' });
  if (url === '/api/state') {
    return send(res, 200, { players, max, online: Date.now() - lastSeen < 30000,
      chat: db.chat.slice(-200), reports: db.reports.slice(-100), events: db.events.slice(-50) });
  }
  if (url === '/api/action' && req.method === 'POST') {
    const a = await body(req);
    if (a.action === 'kick' || a.action === 'ban') {
      queue.push({ action: a.action, id: String(a.id), reason: String(a.reason || '').slice(0, 200) });
      return send(res, 200, { ok: true });
    }
    if (a.action === 'resolve') {
      const r = db.reports.find(x => x.rid === a.rid); if (r) r.status = 'resolved';
      return send(res, 200, { ok: true });
    }
  }
  send(res, 404, {});
}).listen(PORT, () => console.log('RustPanel on http://localhost:' + PORT));
