// Game server: run "npm install ws" once, then "node server.js"
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'accounts.json');
const WORLD_FILE = path.join(__dirname, 'world.json');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const scrypt = promisify(crypto.scrypt);
const accounts = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {};
const world = fs.existsSync(WORLD_FILE) ? JSON.parse(fs.readFileSync(WORLD_FILE, 'utf8')) : {};
if (!Number.isFinite(world.seed)) world.seed = Math.floor(Math.random() * 1e9) + 1;
world.nodes = world.nodes || {};   // chopped trees, mined ore, etc.
world.mobs = world.mobs || {};     // shared enemy positions and health
for (const m of Object.values(world.mobs)) {
    delete m.owner;                      // nobody is connected on startup
    if (!Number.isFinite(m.maxHp)) m.maxHp = (Number.isFinite(m.hp) ? m.hp : 0) || 50;
    if (m.dead && !m.deadAt) m.deadAt = Date.now();
}
if (!fs.existsSync(WORLD_FILE)) fs.writeFileSync(WORLD_FILE, JSON.stringify(world));
const mobReports = new Map();      // mob id -> player id -> closest report
const online = new Map(); // socket -> player
let dirty = false, worldDirty = false;

// Serves only the game's own files from this folder (never accounts.json or this file)
const web = http.createServer((req, res) => {
    let name;
    try { name = path.basename(decodeURIComponent(req.url.split('?')[0])) || 'index.html'; }
    catch { return res.writeHead(400).end(); }
    const type = TYPES[path.extname(name).toLowerCase()];
    if (!type || name.toLowerCase() === 'server.js') return res.writeHead(404).end();
    fs.readFile(path.join(__dirname, name), (err, data) => {
        if (err) return res.writeHead(404).end();
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(data);
    });
});

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const broadcast = (msg, except) => { for (const ws of online.keys()) if (ws !== except) send(ws, msg); };
const picture = (v) => typeof v === 'string' && v.length <= 1024 * 1024 &&
    (v === 'player.png' || v.startsWith('data:image/png;base64,')) ? v : null;
const num = (v) => Number.isFinite(v) ? v : 0;
const RESPAWN_MS = 60000;   // enemies stay dead for a full minute before returning
// attackAge is measured with the server's clock from the moment the owner's
// attack timestamp changed, so clients with different system clocks still agree.
const publicMob = (m, now = Date.now()) => ({ x: num(m.x), y: num(m.y), hp: num(m.hp), maxHp: num(m.maxHp),
    dead: !!m.dead, deadAt: num(m.deadAt), owner: m.owner || null,
    homeX: m.homeX, homeY: m.homeY, cave: !!m.cave,
    attackAge: m.attackAtServer ? Math.min(1000, Math.max(0, Math.floor((now - m.attackAtServer) / 100) * 100)) : -1,
    row: Number.isFinite(m.row) ? m.row : 2 });
const publicMobs = () => Object.fromEntries(Object.entries(world.mobs).map(([id, m]) => [id, publicMob(m)]));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function accountByEmail(email) {
    if (typeof email !== 'string') return null;
    const target = email.trim().toLowerCase();
    return Object.entries(accounts).find(([, a]) => a.email && a.email.toLowerCase() === target) || null;
}

async function login(ws, msg) {
    const fail = (error) => send(ws, { type: 'error', error });
    const name = typeof msg.name === 'string' ? msg.name.trim() : '';
    const password = msg.password;
    if (typeof password !== 'string' || password.length < 6 || password.length > 100)
        return fail('Password: at least 6 characters.');

    let key, account;
    if (msg.type === 'signup') {
        if (!/^[A-Za-z0-9_]{3,16}$/.test(name))
            return fail('Name: 3-16 letters or numbers.');
        key = 'u:' + name.toLowerCase();
        if (accounts[key]) return fail('That name is taken.');
        let email = '';
        if (msg.email !== undefined && msg.email !== null && String(msg.email).trim() !== '') {
            email = String(msg.email).trim().toLowerCase();
            if (email.length > 254 || !EMAIL_RE.test(email)) return fail('Please enter a valid Gmail/email address.');
            if (accountByEmail(email)) return fail('That email already has an account. Log in with it instead.');
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = (await scrypt(password, salt, 64)).toString('hex');
        account = accounts[key] = { name, salt, hash, email, data: { spriteData: null } };
        dirty = true;
    } else {
        // Players can log in with their username OR their Gmail/email from any device.
        const byEmail = name.includes('@') ? accountByEmail(name) : null;
        if (byEmail) [key, account] = byEmail;
        else {
            key = 'u:' + name.toLowerCase();
            account = accounts[key];
        }
        if (!account || !account.salt) return fail('Wrong username/email or password.');
        const hash = await scrypt(password, account.salt, 64);
        if (!hash || !account.hash || !crypto.timingSafeEqual(hash, Buffer.from(account.hash, 'hex')))
            return fail('Wrong username/email or password.');
    }
    if ([...online.values()].some(p => p.key === key)) return fail('That account is already playing.');
    const id = crypto.randomUUID();
    online.set(ws, { key, id, name: account.name });
    send(ws, { type: 'welcome', name: account.name, email: account.email || '', data: account.data,
        world: { seed: world.seed, yourId: id, nodes: world.nodes, mobs: publicMobs() } });
    for (const [other, p] of online) if (other !== ws && p.state) send(ws, { type: 'player', ...p.state });
}

new WebSocketServer({ server: web, maxPayload: 4 * 1024 * 1024 }).on('connection', (ws) => {
    let busy = false, lastTry = 0, lastChat = 0;
    ws.on('error', () => {});
    ws.on('message', async (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }
        if (!msg) return;
        const player = online.get(ws);
        if (!player) {
            if (!['login', 'signup'].includes(msg.type) || busy || Date.now() - lastTry < 1000) return;
            busy = true;
            lastTry = Date.now();
            await login(ws, msg).catch(console.error);
            busy = false;
        } else if (msg.type === 'save' && msg.data) {
            accounts[player.key].data = msg.data;
            dirty = true;
        } else if (msg.type === 'move') {
            const state = player.state || { id: player.id, name: player.name };
            Object.assign(state, { x: num(msg.x), y: num(msg.y), dir: num(msg.dir) & 3, frame: num(msg.frame) & 1 });
            // Custom skin and all four equipped gear sheets (weapon + head/body/legs).
            const lookChanged = 'look' in msg || 'skin' in msg || 'weapon' in msg;
            if ('look' in msg && msg.look && typeof msg.look === 'object') {
                state.look = {
                    skin: picture(msg.look.skin) || state.look?.skin || 'player.png',
                    head: picture(msg.look.head), body: picture(msg.look.body),
                    legs: picture(msg.look.legs), weapon: picture(msg.look.weapon),
                    weaponSheet: !!msg.look.weaponSheet
                };
            }
            if ('skin' in msg) state.look = Object.assign({}, state.look, { skin: picture(msg.skin) });
            if ('weapon' in msg) state.look = Object.assign({}, state.look, { weapon: picture(msg.weapon) });
            const update = { type: 'player', ...state };
            // Pictures are only sent when they change; never clear the receiver's cached look.
            if (!lookChanged) delete update.look;
            player.state = state;
            broadcast(update, ws);
        } else if (msg.type === 'nodes' && Array.isArray(msg.nodes)) {
            const changes = [];
            for (const n of msg.nodes.slice(0, 100)) {
                if (!n || typeof n.id !== 'string' || n.id.length > 80) continue;
                const patch = { id: n.id };
                for (const k of ['gone', 'isChopped']) if (typeof n[k] === 'boolean') patch[k] = n[k];
                for (const k of ['respawn', 'mined', 'respawnTimer'])
                    if (Number.isFinite(n[k])) patch[k] = Math.max(0, Math.min(1e6, n[k]));
                if (Object.keys(patch).length <= 1) continue;
                world.nodes[n.id] = Object.assign({}, world.nodes[n.id], patch);
                changes.push(patch);
                worldDirty = true;
            }
            if (changes.length) broadcast({ type: 'nodes', nodes: changes }, ws);
        } else if (msg.type === 'hit' && typeof msg.id === 'string' && msg.id.length <= 80) {
            const m = world.mobs[msg.id];
            if (!m || m.dead) return;
            m.hp = Math.max(0, num(m.hp) - Math.max(1, Math.min(1000, num(msg.damage))));
            m.dead = m.hp <= 0;
            m.deadAt = m.dead ? Date.now() : 0;
            m.updated = Date.now();
            worldDirty = true;
            // Send absolute HP to everyone, including the hitter, so nobody replays stale HP.
            // Don't include position here: movement reports alone drive where the enemy is.
            const st = publicMob(m);
            broadcast({ type: 'mobs', mobs: [{ id: msg.id, hit: true,
                hp: st.hp, maxHp: st.maxHp, dead: st.dead, deadAt: st.deadAt }] });
        } else if (msg.type === 'respawn' && Array.isArray(msg.mobs)) {
            const changes = [];
            for (const e of msg.mobs.slice(0, 300)) {
                if (!e || typeof e.id !== 'string' || e.id.length > 80) continue;
                const m = world.mobs[e.id];
                if (!m || !m.dead) continue;
                Object.assign(m, { hp: Number.isFinite(e.hp) ? Math.max(1, Math.min(10000, e.hp)) : num(m.maxHp),
                    dead: false, deadAt: 0, updated: Date.now() });
                if (!m.maxHp) m.maxHp = m.hp;
                if (Number.isFinite(e.x)) m.x = num(e.x);
                if (Number.isFinite(e.y)) m.y = num(e.y);
                changes.push({ id: e.id, ...publicMob(m) });
                worldDirty = true;
            }
            if (changes.length) broadcast({ type: 'mobs', mobs: changes }, ws);
        } else if (msg.type === 'mobs' && Array.isArray(msg.mobs)) {
            const px = num(msg.x), py = num(msg.y), now = Date.now();
            for (const e of msg.mobs.slice(0, 300)) {
                if (!e || typeof e.id !== 'string' || e.id.length > 80) continue;
                let by = mobReports.get(e.id);
                if (!by) mobReports.set(e.id, by = new Map());
                by.set(player.id, { dist: Math.hypot(num(e.x) - px, num(e.y) - py), entry: e, at: now });
            }
            const changes = [];
            for (const [id, by] of mobReports) {
                const last = Math.max(...[...by.values()].map(r => r.at));
                if (now - last > 3000) { mobReports.delete(id); continue; }
                let best = null;
                for (const [pid, r] of by) if (!best || r.dist < best.dist) best = { pid, ...r };
                if (!best) continue;
                const m = world.mobs[id] || (world.mobs[id] = {});
                // Keep the current owner unless someone else is clearly closer, so the enemy
                // doesn't flip targets back and forth when two players attack it at once.
                const ownerDist = m.owner && by.has(m.owner) ? by.get(m.owner).dist : Infinity;
                const nextOwner = m.dead ? m.owner :
                    (m.owner && ownerDist <= best.dist + 120 ? m.owner : best.pid);
                const e = (by.get(nextOwner) || best).entry;
                // Server owns HP and death: movement reports can never heal or revive an enemy.
                if (m.hp == null) {
                    m.maxHp = Number.isFinite(e.maxHp) ? e.maxHp : 50;
                    m.hp = Number.isFinite(e.hp) ? num(e.hp) : m.maxHp;
                    m.dead = !!e.dead || m.hp <= 0;
                    m.deadAt = m.dead ? now : 0;
                }
                if (!Number.isFinite(m.maxHp) && Number.isFinite(e.maxHp)) m.maxHp = e.maxHp;
                if (Number.isFinite(e.homeX)) m.homeX = num(e.homeX);
                if (Number.isFinite(e.homeY)) m.homeY = num(e.homeY);
                if (typeof e.cave === 'boolean') m.cave = e.cave;
                const clientAttackAt = Number.isFinite(e.attackAt) ? num(e.attackAt) : 0;
                if (clientAttackAt > 0 && clientAttackAt !== m.lastClientAttackAt) {
                    m.lastClientAttackAt = clientAttackAt;
                    m.attackAtServer = now;
                }
                const attackAge = publicMob(m, now).attackAge;
                const row = Number.isFinite(e.row) ? (Math.floor(e.row) & 3) : m.row;
                const changed = m.owner !== nextOwner || m.x !== num(e.x) || m.y !== num(e.y) ||
                    m.attackAge !== attackAge || m.row !== row ||
                    m.maxHp !== (Number.isFinite(e.maxHp) ? e.maxHp : m.maxHp) ||
                    m.homeX !== (Number.isFinite(e.homeX) ? num(e.homeX) : m.homeX) ||
                    m.homeY !== (Number.isFinite(e.homeY) ? num(e.homeY) : m.homeY) ||
                    m.cave !== (typeof e.cave === 'boolean' ? e.cave : m.cave);
                // Only the current owner drives a mob's movement, so nobody fights over its position.
                Object.assign(m, { x: num(e.x), y: num(e.y), owner: nextOwner,
                    attackAge, row, updated: now });
                worldDirty = true;
                if (changed) changes.push({ id, ...publicMob(m) });
            }
            if (changes.length) broadcast({ type: 'mobs', mobs: changes });
        } else if (msg.type === 'chat' && Date.now() - lastChat > 800) {
            const text = String(msg.text || '').trim().slice(0, 120);
            if (!text) return;
            lastChat = Date.now();
            broadcast({ type: 'chat', name: player.name, text });
        }
    });
    ws.on('close', () => {
        const player = online.get(ws);
        online.delete(ws);
        if (player) {
            for (const by of mobReports.values()) by.delete(player.id);
            for (const m of Object.values(world.mobs)) if (m.owner === player.id) delete m.owner;
            broadcast({ type: 'leave', id: player.id });
        }
    });
});

function saveAccounts() {
    if (!dirty) return;
    dirty = false;
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(accounts));
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
function saveWorld() {
    if (!worldDirty) return;
    worldDirty = false;
    fs.writeFileSync(WORLD_FILE + '.tmp', JSON.stringify(world));
    fs.renameSync(WORLD_FILE + '.tmp', WORLD_FILE);
}
setInterval(() => {
    const now = Date.now(), respawned = [];
    for (const [id, m] of Object.entries(world.mobs)) {
        if (!m.dead || m.cave) continue;
        if (now - num(m.deadAt) < RESPAWN_MS) continue;
        Object.assign(m, { hp: num(m.maxHp) || 50, dead: false, deadAt: 0,
            x: Number.isFinite(m.homeX) ? m.homeX : m.x,
            y: Number.isFinite(m.homeY) ? m.homeY : m.y, updated: now });
        respawned.push({ id, ...publicMob(m) });
        worldDirty = true;
    }
    if (respawned.length) broadcast({ type: 'mobs', mobs: respawned });
}, 1000);
setInterval(() => { saveAccounts(); saveWorld(); }, 3000);
process.on('SIGINT', () => { saveAccounts(); saveWorld(); process.exit(); });
web.listen(PORT, () => {
    console.log(`On this computer: http://localhost:${PORT}`);
    for (const net of Object.values(require('os').networkInterfaces()).flat())
        if (net.family === 'IPv4' && !net.internal) console.log(`On your phone (same Wi-Fi): http://${net.address}:${PORT}`);
});