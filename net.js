// Online play: shared world, accounts, other players and chat
const others = new Map(); // id -> player
if (location.protocol.startsWith('http')) startOnline();

function startOnline() {
    // Everyone opening the site connects to this shared server automatically,
    // so players only need one link and no setup. Override with ?server=wss://...
    // If the server can't be reached, fall back to offline single-player mode.
    // When your server address changes, update DEFAULT_SERVER here and push net.js.
    const DEFAULT_SERVER = 'wss://ovjnk-2600-8805-d281-a00-e888-eaff-fefc-3ec6.free.pinggy.net';
    const customServer = new URLSearchParams(location.search).get('server');
    const localHosts = ['localhost:3000', '127.0.0.1:3000', 'localhost'];
    const url = customServer || (localHosts.includes(location.host)
        ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
        : DEFAULT_SERVER);
    let socket;
    try { socket = new WebSocket(url); }
    catch (e) { useOfflineMode(); return; }

    const local = {
        getUsersFromStorage, saveUsersToStorage, handleLogin, handleSignup
    };
    let opened = false, offline = false, shownNotice = false;
    function useOfflineMode() {
        if (offline) return;
        offline = true;
        window.offlineMode = true;
        Object.assign(window, local);
        // Null hooks let the game handle its own respawns and skip network updates.
        sendWorldMobs = sendWorldNodes = sendWorldHit = sendWorldRespawn = null;
    }

    const send = (msg) => socket.readyState === 1 && socket.send(JSON.stringify(msg));
    let record = null, lastSaved = '', sentLook = '';

    // the rest of the game reads and writes accounts through these two functions
    window.getUsersFromStorage = () => record ? { [activeUsername]: record } : {};
    window.saveUsersToStorage = (users) => {
        record = users[activeUsername];
        const text = JSON.stringify(record);
        if (text !== lastSaved) { lastSaved = text; send({ type: 'save', data: record }); }
    };

    const submit = (type, prefix) => () => {
        if (socket.readyState !== 1) return alert('Not connected to the game server.');
        const msg = { type, name: document.getElementById(prefix + 'User').value.trim(),
            password: document.getElementById(prefix + 'Pass').value };
        if (type === 'signup') {
            const emailEl = document.getElementById('signupEmail');
            if (emailEl) msg.email = emailEl.value.trim();
        }
        send(msg);
    };
    window.handleLogin = submit('login', 'login');
    window.handleSignup = submit('signup', 'signup');

    // The game feeds the shared world state to the server through these hooks.
    sendWorldMobs = (mobs, x, y) => send({ type: 'mobs', mobs, x, y });
    sendWorldNodes = (nodes) => send({ type: 'nodes', nodes });
    sendWorldHit = (id, damage) => send({ type: 'hit', id, damage });
    sendWorldRespawn = (mobs) => send({ type: 'respawn', mobs });

    socket.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'error') alert(msg.error);
        if (msg.type === 'welcome') {
            activeUsername = msg.name;
            record = msg.data;
            if (typeof applyWorldWelcome === 'function') applyWorldWelcome(msg.world);
            addChatBox(send);
            if (record.spriteData) {
                playerSprite.src = record.spriteData;
                showScreen('gameScreen');
                gameLoop();
            } else {
                showScreen('creatorScreen');
                initCharacterCreator();
            }
        }
        if (msg.type === 'player') {
            const p = others.get(msg.id) || {
                skinImage: new Image(),
                gear: { head: new Image(), body: new Image(), legs: new Image(), weapon: new Image() },
                gearSrc: {}, skinSrc: '', look: {}
            };
            Object.assign(p, msg);
            // Only messages that actually carry a look can change appearance.
            const look = msg.look || p.look || {};
            p.look = look;
            const skin = look.skin || msg.skin || 'player.png';
            if ((p.skinSrc || '') !== skin) {
                p.skinSrc = skin;
                p.skinImage.src = skin;
            }
            p.weaponSheet = !!look.weaponSheet;
            for (const slot of ['head', 'body', 'legs', 'weapon']) {
                const src = look[slot] || (slot === 'weapon' ? msg.weapon : null) || '';
                if ((p.gearSrc[slot] || '') !== src) {
                    p.gearSrc[slot] = src;
                    p.gear[slot].src = src;
                }
            }
            others.set(msg.id, p);
        }
        if (msg.type === 'leave') others.delete(msg.id);
        if (msg.type === 'nodes' && typeof applyWorldNodes === 'function') applyWorldNodes(msg.nodes);
        if (msg.type === 'mobs' && typeof applyWorldMobs === 'function') applyWorldMobs(msg.mobs);
        if (msg.type === 'chat') addChatLine(`${msg.name}: ${msg.text}`);
    };
    socket.onopen = () => { opened = true; };
    socket.onerror = () => { if (!opened) useOfflineMode(); };
    socket.onclose = () => {
        if (!opened) { useOfflineMode(); return; }
        others.clear();
        alert('Lost connection to the server. Reload the page to log in again.');
    };

    const gearSrc = (slot) => {
        const gear = equipment[slot];
        if (!gear) return null;
        if (gear.sheetImage && gear.sheetImage.src) return gear.sheetImage.src;
        if (slot === 'weapon' && gear.iconImage && gear.iconImage.src) return gear.iconImage.src;
        return null;
    };

    setInterval(() => {
        if (offline && !shownNotice && activeUsername && document.getElementById('gameScreen').classList.contains('active')) {
            shownNotice = true;
            if (typeof showMessage === 'function') showMessage('Offline mode: progress saves in this browser');
        }
        if (!activeUsername || !document.getElementById('gameScreen').classList.contains('active')) return;
        const msg = { type: 'move', x: playerX, y: playerY, dir: currentDirection, frame: currentFrame };
        const look = {
            skin: playerSprite.src.startsWith('data:') ? playerSprite.src : 'player.png',
            head: gearSrc('head'), body: gearSrc('body'), legs: gearSrc('legs'), weapon: gearSrc('weapon'),
            weaponSheet: !!(equipment.weapon && equipment.weapon.sheetImage && equipment.weapon.sheetImage.src)
        };
        const lookKey = JSON.stringify(look);
        if (lookKey !== sentLook) { sentLook = lookKey; msg.look = look; }
        send(msg);
    }, 100);
}

function drawOther(p, cameraX, cameraY) {
    const x = p.x - cameraX, y = p.y - cameraY, skin = p.skinImage;
    const fw = skin.naturalWidth / 4, fh = skin.naturalHeight / 4;
    const frame = p.frame || 0, dir = p.dir || 0;
    const sx = fw ? 48 / fw : 1, sy = fh ? 64 / fh : 1;

    const drawGear = (img) => {
        if (!img || !img.complete || !img.naturalWidth) return;
        const w = img.naturalWidth / 2, h = img.naturalHeight / 4;
        ctx.drawImage(img, frame * w, dir * h, w, h,
            x - 24 - PAD_X * sx, y - 56 - PAD_Y * sy, w * sx, h * sy);
    };
    const drawWeaponIcon = () => {
        const img = p.gear && p.gear.weapon;
        if (!img || !img.complete || !img.naturalWidth) return;
        let ox = 0, oy = -22, flipX = false, flipY = false;
        if (dir === 0) { ox = 15; oy = -10; flipY = true; }
        else if (dir === 1) { ox = -8; oy = -20; flipX = true; }
        else if (dir === 2) { ox = -1; oy = -18; }
        else if (dir === 3) { ox = 17; oy = -19; }
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
        ctx.drawImage(img, -16, -16, 32, 32);
        ctx.restore();
    };
    const drawWeapon = () => p.weaponSheet ? drawGear(p.gear && p.gear.weapon) : drawWeaponIcon();
    const drawBody = () => fw && ctx.drawImage(skin, frame * fw, dir * fh, fw, fh, x - 24, y - 56, 48, 64);

    // Same layering as the local player so custom outfits and weapons look identical.
    if (p.weaponSheet ? dir === 3 : dir !== 2) drawWeapon();
    drawBody();
    if (p.gear) for (const slot of ['legs', 'body', 'head']) drawGear(p.gear[slot]);
    if (p.weaponSheet ? dir !== 3 : dir === 2) drawWeapon();

    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.fillText(p.name, x - ctx.measureText(p.name).width / 2, y - 60);
}

function addChatBox(send) {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:8px;bottom:8px;width:300px;text-align:left;font-size:13px;';
    box.innerHTML = '<div id="chatLog" style="max-height:110px;overflow:auto;background:rgba(0,0,0,.6);padding:4px;"></div><input id="chatInput" maxlength="120" placeholder="Press Enter to chat" style="width:290px;margin:4px 0 0;padding:4px;">';
    document.getElementById('gameScreen').appendChild(box);
    const input = document.getElementById('chatInput');
    input.onkeydown = (e) => {
        if (e.key !== 'Enter' || !input.value.trim()) return;
        send({ type: 'chat', text: input.value });
        input.value = '';
    };
}

function addChatLine(text) {
    const log = document.getElementById('chatLog');
    if (!log) return;
    const line = document.createElement('div');
    line.textContent = text;
    log.appendChild(line);
    while (log.children.length > 50) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
}
