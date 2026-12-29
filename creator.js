// CREATOR.JS: Handles LocalStorage Account Database & Custom Character Persistence

// Declare playerSprite globally so creator.js can access it before game.js loads
let playerSprite = new Image();
playerSprite.src = 'player.png';

function getUsersFromStorage() {
    let saved = localStorage.getItem('mmorpg_users');
    return saved ? JSON.parse(saved) : { "admin": "password123" };
}

function saveUsersToStorage(users) {
    localStorage.setItem('mmorpg_users', JSON.stringify(users));
}

let activeUsername = null;

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
}

function handleLogin() {
    let user = document.getElementById('loginUser').value.trim();
    let pass = document.getElementById('loginPass').value.trim();

    if (!user || !pass) {
        alert("Please fill in both fields.");
        return;
    }

    let userDb = getUsersFromStorage();

    // Convert old-style accounts (plain password string) so their skin can be saved
    if (typeof userDb[user] === 'string') {
        userDb[user] = { password: userDb[user], spriteData: null };
        saveUsersToStorage(userDb);
    }

    if (userDb[user] && userDb[user].password === pass) {
        activeUsername = user;
        alert(`Welcome back, ${user}!`);
        if (userDb[user].spriteData) {
            playerSprite.src = userDb[user].spriteData;
            showScreen('gameScreen');
            gameLoop();
        } else {
            showScreen('creatorScreen');
            initCharacterCreator();
        }
    } 
    else {
        alert("Invalid username or password.");
    }
}

function handleSignup() {
    let user = document.getElementById('signupUser').value.trim();
    let pass = document.getElementById('signupPass').value.trim();
    if (!user || !pass) {
        alert("Please enter a username and password.");
        return;
    }

    let userDb = getUsersFromStorage();

    if (userDb[user]) {
        alert("This username is already taken! Please choose another one.");
        return;
    }

    userDb[user] = { password: pass, spriteData: null };
    saveUsersToStorage(userDb);

    activeUsername = user;
    alert("Account created successfully! Let's create your custom character.");
    showScreen('creatorScreen');
    initCharacterCreator();
}

// Move the same account between devices without a server: copy a save code
// on one device and load it on the other (contains accounts + characters).
function exportSaveCode() {
    const db = JSON.parse(localStorage.getItem('mmorpg_users') || '{}');
    const box = document.getElementById('saveCodeBox');
    if (!box) return;
    if (!Object.keys(db).length) return alert("No saved accounts on this device yet.");
    const bytes = new TextEncoder().encode(JSON.stringify(db));
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    box.value = btoa(binary);
    box.select();
    alert("Copy the code in the box, then paste it on your other device and click Load Save Code.");
}

function importSaveCode() {
    const box = document.getElementById('saveCodeBox');
    if (!box) return;
    let db;
    try {
        const binary = atob(box.value.trim().replace(/\s+/g, ''));
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        db = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
        return alert("That save code is invalid. Copy the whole code carefully.");
    }
    const valid = db && typeof db === 'object' && !Array.isArray(db) &&
        Object.values(db).every(a => a && (typeof a === 'string' || typeof a.password === 'string'));
    if (!valid) return alert("That does not look like a game save code.");
    const current = JSON.parse(localStorage.getItem('mmorpg_users') || '{}');
    Object.assign(current, db);
    localStorage.setItem('mmorpg_users', JSON.stringify(current));
    alert("Loaded " + Object.keys(db).length + " account(s). Log in with the same username and password.");
}

// Studio State (pixel editor: one canvas pixel = one sprite pixel)
let creatorCanvas, creatorCtx;
let brushColor = '#ffffff';
let tool = 'pen', brushSize = 1, zoom = 9, mirror = false;
let FW = 32, FH = 48;
let frames = [], current = 0;   // six drawable frames, each with its own undo history
let stroke = null, hover = null;
let studio = null;              // settings for the editor that is open
const FORGE_FEE = 20;           // coins per item made at the forge
let forgeFee = 0;               // fee for the studio that is open
let forgePalette = [];          // materials currently in your inventory
let forgeInkBudget = {};        // each material unit gives INK_PER_MATERIAL ink
let forgeInkUsed = {};          // painted pixels per material
let activeForgeMaterial = null; // material selected in the forge palette

let baseTemplateImage = new Image();
baseTemplateImage.src = 'player.png';

const sheetRows = [0, 2, 3];    // down, right, up (left is mirrored from right)
const frameNames = ['Down 1', 'Down 2', 'Right 1', 'Right 2', 'Up 1', 'Up 2'];
const toolList = [['pen', 'Pen (P)'], ['eraser', 'Eraser (E)'], ['fill', 'Fill (B)'],
                  ['line', 'Line (L)'], ['rect', 'Box (R)'], ['pick', 'Pick (O)']];

function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function initCharacterCreator() {
    const fw = Math.round(baseTemplateImage.naturalWidth / 4) || 32;
    const fh = Math.round(baseTemplateImage.naturalHeight / 4) || 48;
    openStudio({
        root: 'creatorScreen', w: fw, h: fh, limit: Infinity,
        saveLabel: 'Save character', save: finishCharacter,
        extraLabel: 'Use default skin', extra: useDefaultSkin,
        background(ctx, i, z) {
            if (!baseTemplateImage.naturalWidth) return;
            ctx.globalAlpha = 0.25;
            ctx.drawImage(baseTemplateImage, (i % 2) * fw, sheetRows[Math.floor(i / 2)] * fh, fw, fh, 0, 0, fw * z, fh * z);
            ctx.globalAlpha = 1;
        }
    });
}

function openStudio(settings) {
    studio = settings;
    FW = studio.w;
    FH = studio.h;
    stroke = hover = null;
    tool = 'pen';
    zoom = Math.max(2, Math.floor(540 / FH));
    frames = (studio.names || frameNames).map(() => {
        const canvas = makeCanvas(FW, FH);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        return { canvas, ctx, undo: [ctx.getImageData(0, 0, FW, FH)], redo: [] };
    });
    current = 0;
    buildStudio();
    selectFrame(0);
}

function buildStudio() {
    const btn = (attr, label) => `<button ${attr} style="display:block;width:100%;margin:0 0 5px;padding:7px 2px;">${label}</button>`;
    const root = document.getElementById(studio.root);
    // empty the other studio so element ids are never duplicated
    for (const id of ['creatorScreen', 'weaponStudioScreen']) document.getElementById(id).innerHTML = '';
    root.innerHTML = `
    <div style="display:flex;gap:8px;padding:8px;height:584px;box-sizing:border-box;">
      <div style="width:100px;">
        ${toolList.map(([id, label]) => btn(`data-tool="${id}"`, label)).join('')}
        ${btn('id="sizeBtn"', 'Size: ' + brushSize)}
        ${btn('id="mirrorBtn"', 'Mirror: ' + (mirror ? 'On' : 'Off'))}
        <input type="color" id="brushColorPicker" value="${brushColor}" style="width:100%;height:44px;margin:0;padding:0;">
      </div>
      <div id="frameList" style="width:80px;overflow:auto;"></div>
      <div id="stage" style="flex:1;display:flex;overflow:auto;background:#181818;border:2px solid #cd9b1d;">
        <canvas id="creatorCanvas" style="margin:auto;flex:none;touch-action:none;cursor:crosshair;"></canvas>
      </div>
      <div style="width:110px;">
        ${studio.title ? `<p style="color:#00ffcc;font-size:11px;text-align:center;margin:0 0 6px;">${studio.title}</p>` : ''}
        ${studio.palette && studio.palette.length ? `
        <p style="color:#cd9b1d;font-size:11px;text-align:center;margin:0 0 4px;">Your materials</p>
        <div id="materialPalette" style="display:flex;flex-direction:column;gap:3px;margin-bottom:8px;">
          ${studio.palette.map(([name, color, matName]) => `
            <button data-color="${color}" data-material="${matName || ''}" title="${name}" style="display:flex;align-items:center;gap:4px;padding:3px 4px;font-size:10px;cursor:pointer;background:#332b22;color:#eee;border:1px solid #7a6040;">
              <span style="display:inline-block;width:12px;height:12px;background:${color};border:1px solid #000;flex:none;"></span>${name}
            </button>`).join('')}
        </div>` : ''}
        ${btn('id="zoomIn"', '+ Zoom')}
        ${btn('id="zoomOut"', '\u2212 Zoom')}
        ${btn('onclick="undoAction()"', 'Undo')}
        ${btn('onclick="redoAction()"', 'Redo')}
        ${btn('id="copyBtn"', 'Copy previous frame')}
        ${btn('id="saveBtn"', studio.saveLabel)}
        ${btn('id="extraBtn"', studio.extraLabel)}
        <p id="inkText" style="color:#cd9b1d;font-weight:bold;"></p>
        <p style="font-size:12px;">Right-click erases.<br>Mouse wheel zooms.</p>
      </div>
    </div>`;

    const $ = (id) => document.getElementById(id);
    $('saveBtn').onclick = studio.save;
    $('extraBtn').onclick = studio.extra;
    creatorCanvas = $('creatorCanvas');
    creatorCtx = creatorCanvas.getContext('2d');
    document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
    $('sizeBtn').onclick = (e) => { brushSize = brushSize % 4 + 1; e.target.textContent = 'Size: ' + brushSize; };
    $('mirrorBtn').onclick = (e) => { mirror = !mirror; e.target.textContent = 'Mirror: ' + (mirror ? 'On' : 'Off'); };
    $('brushColorPicker').oninput = (e) => { setBrushColor(e.target.value); if (tool === 'eraser') setTool('pen'); };
    document.querySelectorAll('#materialPalette [data-color]').forEach(b => b.onclick = () => {
        if (b.dataset.material) activeForgeMaterial = b.dataset.material;
        setBrushColor(b.dataset.color);
        updateInkText();
    });
    setBrushColor(brushColor);
    $('zoomIn').onclick = () => setZoom(zoom + 1);
    $('zoomOut').onclick = () => setZoom(zoom - 1);
    $('copyBtn').onclick = () => {
        if (!current) return;
        frames[current].ctx.clearRect(0, 0, FW, FH);
        frames[current].ctx.drawImage(frames[current - 1].canvas, 0, 0);
        saveState();
        redraw();
    };
    (studio.names || frameNames).forEach((name, i) => {
        const box = document.createElement('div');
        box.style.cssText = 'cursor:pointer;border:2px solid #555;margin-bottom:4px;font-size:11px;background:#333;';
        box.appendChild(makeCanvas(FW, FH)).style.cssText = `height:64px;image-rendering:pixelated;display:block;margin:auto;`;
        box.append(name);
        box.onclick = () => selectFrame(i);
        $('frameList').appendChild(box);
    });
    $('stage').addEventListener('wheel', (e) => {
        e.preventDefault();
        setZoom(zoom + (e.deltaY < 0 ? 1 : -1));
    }, { passive: false });

    creatorCanvas.oncontextmenu = (e) => e.preventDefault();
    creatorCanvas.onpointerdown = (e) => {
        if (!e.isPrimary || (e.button !== 0 && e.button !== 2)) return;
        const p = toPixel(e);
        const active = e.button === 2 ? 'eraser' : tool;
        if (active === 'pick') return pickColor(p);
        if (active === 'fill') { floodFill(p); saveState(); return redraw(); }
        creatorCanvas.setPointerCapture(e.pointerId);
        const before = frames[current].ctx.getImageData(0, 0, FW, FH);
        stroke = { tool: active, x0: p.x, y0: p.y, x: p.x, y: p.y, before, used: 0, maxInk: 0, material: activeForgeMaterial };
        if (studio && studio.forgeInk) refreshForgeInkUsed();
        applyStroke(p);
    };
    creatorCanvas.onpointermove = (e) => {
        if (!e.isPrimary) return;
        hover = toPixel(e);
        if (stroke) applyStroke(hover);
        else redraw();
    };
    creatorCanvas.onpointerup = creatorCanvas.onpointercancel = () => {
        if (!stroke) return;
        stroke = null;
        saveState();
        if (studio && studio.forgeInk) refreshForgeInkUsed();
        redraw();
    };
    creatorCanvas.onpointerleave = () => { hover = null; redraw(); };
    setTool(tool);
}

function setTool(name) {
    tool = name;
    document.querySelectorAll('[data-tool]').forEach(b => b.style.outline = b.dataset.tool === name ? '3px solid #fff' : 'none');
}

function setBrushColor(color) {
    brushColor = color;
    const picker = document.getElementById('brushColorPicker');
    if (picker) picker.value = color;
    document.querySelectorAll('#materialPalette [data-color]').forEach(b =>
        b.style.outline = b.dataset.color.toLowerCase() === color.toLowerCase() ? '2px solid #fff' : 'none');
}

function selectFrame(i) {
    if (stroke) return;
    current = i;
    [...document.getElementById('frameList').children].forEach((box, n) => box.style.borderColor = n === i ? '#cd9b1d' : '#555');
    redraw();
}

function setZoom(z) { zoom = Math.min(24, Math.max(2, z)); redraw(); }

function toPixel(e) {
    const r = creatorCanvas.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / zoom), y: Math.floor((e.clientY - r.top) / zoom) };
}

function dot(x, y) {
    const ctx = frames[current].ctx, o = Math.floor(brushSize / 2);
    const paint = (left) => {
        if (stroke.tool === 'eraser') return ctx.clearRect(left, y - o, brushSize, brushSize);
        ctx.fillStyle = brushColor;
        if (studio.limit === Infinity && !studio.forgeInk) return ctx.fillRect(left, y - o, brushSize, brushSize);
        const n = parseInt(brushColor.slice(1), 16);
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        for (let px = left; px < left + brushSize; px++) {
            for (let py = y - o; py < y - o + brushSize; py++) {
                if (px < 0 || py < 0 || px >= FW || py >= FH) continue;
                const d = ctx.getImageData(px, py, 1, 1).data;
                const empty = !d[3];
                const changes = studio.forgeInk
                    ? (!d[3] || d[0] !== r || d[1] !== g || d[2] !== b)
                    : empty;
                const cap = studio.forgeInk ? stroke.maxInk : studio.limit;
                if (changes && stroke.used >= cap) continue; // out of ink for this material
                if (changes) stroke.used++;
                ctx.fillRect(px, py, 1, 1);
            }
        }
    };
    paint(x - o);
    if (mirror) paint(FW - (x - o) - brushSize);
}

function line(x0, y0, x1, y1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
        dot(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps));
    }
}

function applyStroke(p) {
    const s = stroke;
    if (studio.forgeInk) {
        // Shapes are redrawn from scratch; then count what is already painted, once.
        if (s.tool === 'line' || s.tool === 'rect') frames[current].ctx.putImageData(s.before, 0, 0);
        refreshForgeInkUsed();
        s.used = 0;
        s.maxInk = remainingForgeInk(s.material);
    }
    if (s.tool === 'line' || s.tool === 'rect') {
        if (!studio.forgeInk) {
            frames[current].ctx.putImageData(s.before, 0, 0);
            s.used = studio.limit === Infinity ? 0 : countPixels(frames[current]);
        }
        if (s.tool === 'line') line(s.x0, s.y0, p.x, p.y);
        else {
            line(s.x0, s.y0, p.x, s.y0); line(p.x, s.y0, p.x, p.y);
            line(p.x, p.y, s.x0, p.y); line(s.x0, p.y, s.x0, s.y0);
        }
    } else {
        if (!studio.forgeInk) s.used = studio.limit === Infinity ? 0 : countPixels(frames[current]);
        line(s.x, s.y, p.x, p.y);
    }
    s.x = p.x;
    s.y = p.y;
    redraw();
}

function floodFill(p) {
    if (p.x < 0 || p.y < 0 || p.x >= FW || p.y >= FH) return;
    const ctx = frames[current].ctx;
    const img = ctx.getImageData(0, 0, FW, FH);
    const px = new Uint32Array(img.data.buffer);
    const target = px[p.y * FW + p.x];
    const n = parseInt(brushColor.slice(1), 16);
    const fill = new Uint32Array(new Uint8ClampedArray([n >> 16, (n >> 8) & 255, n & 255, 255]).buffer)[0];
    if (target === fill) return;
    const queue = [[p.x, p.y]];
    let filled = 0;
    while (queue.length) {
        const [x, y] = queue.pop();
        if (x < 0 || y < 0 || x >= FW || y >= FH || px[y * FW + x] !== target) continue;
        px[y * FW + x] = fill;
        filled++;
        queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    if (studio.forgeInk) {
        refreshForgeInkUsed();
        if (filled > remainingForgeInk(activeForgeMaterial)) {
            alert('Not enough ' + (forgePalette.find(m => m.name === activeForgeMaterial) || { label: 'material' }).label + ' ink to fill that area.');
            return;
        }
        ctx.putImageData(img, 0, 0);
        refreshForgeInkUsed();
        redraw();
        return;
    }
    const before = ctx.getImageData(0, 0, FW, FH);
    ctx.putImageData(img, 0, 0);
    if (countPixels(frames[current]) > studio.limit) {
        ctx.putImageData(before, 0, 0);
        alert('Not enough ink to fill that area.');
    }
}

function countPixels(frame) {
    const data = frame.ctx.getImageData(0, 0, FW, FH).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
    return n;
}

function pickColor(p) {
    if (p.x < 0 || p.y < 0 || p.x >= FW || p.y >= FH) return;
    const d = frames[current].ctx.getImageData(p.x, p.y, 1, 1).data;
    if (!d[3]) return;
    setBrushColor('#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''));
    setTool('pen');
}

function redraw() {
    const w = FW * zoom, h = FH * zoom;
    creatorCanvas.width = w;
    creatorCanvas.height = h;
    creatorCtx.imageSmoothingEnabled = false;
    for (let y = 0; y < FH; y++) {
        for (let x = 0; x < FW; x++) {
            creatorCtx.fillStyle = (x + y) % 2 ? '#3a3a3a' : '#444';
            creatorCtx.fillRect(x * zoom, y * zoom, zoom, zoom);
        }
    }
    studio.background(creatorCtx, current, zoom);
    creatorCtx.drawImage(frames[current].canvas, 0, 0, w, h);
    if (hover) {
        const size = tool === 'fill' || tool === 'pick' ? 1 : brushSize;
        const o = Math.floor(size / 2);
        creatorCtx.strokeStyle = '#fff';
        creatorCtx.strokeRect((hover.x - o) * zoom, (hover.y - o) * zoom, size * zoom, size * zoom);
    }
    const thumb = document.getElementById('frameList').children[current].firstChild.getContext('2d');
    thumb.clearRect(0, 0, FW, FH);
    thumb.drawImage(frames[current].canvas, 0, 0);
    updateInkText();
}

function refreshForgeInkUsed() {
    forgeInkUsed = paintedMaterialPixels();
}

function remainingForgeInk(name) {
    return Math.max(0, (forgeInkBudget[name] || 0) - (forgeInkUsed[name] || 0));
}

function updateInkText() {
    const el = document.getElementById('inkText');
    if (!el) return;
    if (studio && studio.forgeInk) {
        const m = forgePalette.find(x => x.name === activeForgeMaterial) || forgePalette[0];
        if (m) {
            refreshForgeInkUsed();
            el.textContent = `${m.label} ink left: ${remainingForgeInk(m.name)} / ${forgeInkBudget[m.name]}`;
        }
    } else {
        el.textContent = studio && studio.limit !== Infinity ? `Ink left: ${studio.limit - countPixels(frames[current])}` : '';
    }
}

function saveState() {
    const f = frames[current];
    f.undo.push(f.ctx.getImageData(0, 0, FW, FH));
    f.redo = [];
}

function undoAction() {
    const f = frames[current];
    if (stroke || f.undo.length < 2) return;
    f.redo.push(f.undo.pop());
    f.ctx.putImageData(f.undo[f.undo.length - 1], 0, 0);
    redraw();
}

function redoAction() {
    const f = frames[current];
    if (stroke || !f.redo.length) return;
    f.undo.push(f.redo.pop());
    f.ctx.putImageData(f.undo[f.undo.length - 1], 0, 0);
    redraw();
}

document.addEventListener('keydown', (e) => {
    const screen = document.querySelector('.screen.active').id;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
        if (key !== 'z' && key !== 'y') return;
        const redo = key === 'y' || e.shiftKey;
        if (screen !== 'creatorScreen' && screen !== 'weaponStudioScreen') return;
        redo ? redoAction() : undoAction();
        e.preventDefault();
    } else if (studio && screen === studio.root) {
        const shortcut = { p: 'pen', e: 'eraser', b: 'fill', l: 'line', r: 'rect', o: 'pick' }[key];
        if (shortcut) setTool(shortcut);
    }
});

function finishCharacter() {
    const painted = frames.map(f => f.ctx.getImageData(0, 0, FW, FH).data.some((v, i) => i % 4 === 3 && v > 0));
    if (!painted.includes(true)) return alert('Draw something first, or use the default skin.');

    const sheet = makeCanvas(FW * 4, FH * 4);
    const out = sheet.getContext('2d');
    frames.forEach((f, i) => {
        const row = sheetRows[Math.floor(i / 2)];
        // an empty frame borrows its partner, then the front view
        const partner = i ^ 1;
        const src = painted[i] ? f : painted[partner] ? frames[partner] : frames[painted.indexOf(true)];
        for (const col of [i % 2, i % 2 + 2]) out.drawImage(src.canvas, col * FW, row * FH);
    });
    for (let col = 0; col < 4; col++) {
        out.save();
        out.translate((col + 1) * FW, FH);
        out.scale(-1, 1);
        out.drawImage(sheet, col * FW, 2 * FH, FW, FH, 0, 0, FW, FH);
        out.restore();
    }

    const data = sheet.toDataURL();
    playerSprite.src = data;
    const userDb = getUsersFromStorage();
    if (userDb[activeUsername]) {
        userDb[activeUsername].spriteData = data;
        saveUsersToStorage(userDb);
    }
    showScreen('gameScreen');
    gameLoop();
}

function useDefaultSkin() {
    playerSprite.src = 'player.png';
    if (activeUsername) {
        let userDb = getUsersFromStorage();
        if (userDb[activeUsername]) {
            userDb[activeUsername].spriteData = 'player.png';
            saveUsersToStorage(userDb);
        }
    }
    showScreen('gameScreen');
    gameLoop();
}

// ---------- Forge studio: draw over your own character, then classify it ----------
const PAD_X = 16, PAD_Y = 8;    // extra room around the character for the gear
const INK_PER_MATERIAL = 10;    // 100 materials = 1000 ink, 10 materials = 100 ink, ...
const FORGE_CLASSES = [
    { key: 'weapon', label: 'Weapon' },
    { key: 'helmet', label: 'Helmet (head armor)' },
    { key: 'chest',  label: 'Chest Armor (body armor)' },
    { key: 'pants',  label: 'Pants Armor (leg armor)' },
    { key: 'wand',   label: 'Wand (magic, needs Mithril)' }
];

// Materials in your inventory become paint swatches: Wood = brown, Copper = copper, etc.
function ownedForgeMaterials() {
    return Object.keys(MATERIALS).map(name => {
        const it = inventory.find(x => x && x.name === name);
        return {
            name,
            label: name === 'Logs' ? 'Wood' : name.replace(' Ore', ''),
            color: MATERIALS[name].color,
            count: it ? (it.count || 1) : 0
        };
    }).filter(m => m.count > 0 && (forgeFee || m.name === 'Logs'));
}

function initWeaponStudio() {
    const oldClassifier = document.getElementById('forgeClassifier');
    if (oldClassifier) oldClassifier.remove();
    forgePalette = ownedForgeMaterials();
    if (!forgePalette.length) {
        showMessage('Gather Logs or ore to draw with');
        showScreen('gameScreen');
        return;
    }
    const fw = playerSprite.naturalWidth / 4 || 32;
    const fh = playerSprite.naturalHeight / 4 || 48;
    activeForgeMaterial = forgePalette[0].name;
    forgeInkBudget = {};
    for (const m of forgePalette) forgeInkBudget[m.name] = m.count * INK_PER_MATERIAL;
    forgeInkUsed = {};
    setBrushColor(forgePalette[0].color);
    openStudio({
        root: 'weaponStudioScreen', w: fw + PAD_X * 2, h: fh + PAD_Y * 2,
        names: [...frameNames, 'Icon'],
        title: `Each material gives ${INK_PER_MATERIAL} ink (100 materials = ${100 * INK_PER_MATERIAL} ink)`,
        palette: forgePalette.map(m => [`${m.label} x${m.count} (${m.count * INK_PER_MATERIAL} ink)`, m.color, m.name]),
        limit: Infinity,
        forgeInk: true,
        saveLabel: forgeFee ? `Classify (${forgeFee} coins)` : 'Classify drawing', save: () => saveCustomWeapon(),
        extraLabel: 'Cancel', extra: () => showScreen('gameScreen'),
        background(ctx, i, z) {
            if (i === 6 || !playerSprite.naturalWidth) return; // the icon has a blank background
            ctx.globalAlpha = 0.6;
            ctx.drawImage(playerSprite, (i % 2) * fw, sheetRows[Math.floor(i / 2)] * fh, fw, fh, PAD_X * z, PAD_Y * z, fw * z, fh * z);
            ctx.globalAlpha = 1;
        }
    });
}

// Count painted pixels by material color; custom colors count toward the selected swatch.
function ensureForgePalette() {
    if (!forgePalette.length) forgePalette = ownedForgeMaterials();
}

function paintedMaterialPixels() {
    ensureForgePalette();
    const byMaterial = {};
    const colorToMat = {};
    for (const m of forgePalette) {
        byMaterial[m.name] = 0;
        colorToMat[m.color.toLowerCase()] = m.name;
    }
    const fallback = (activeForgeMaterial && byMaterial[activeForgeMaterial] !== undefined)
        ? activeForgeMaterial : forgePalette[0].name;
    for (let i = 0; i < 6; i++) {
        const d = frames[i].ctx.getImageData(0, 0, FW, FH).data;
        for (let p = 3; p < d.length; p += 4) {
            if (!d[p]) continue;
            const hex = '#' + [d[p - 3], d[p - 2], d[p - 1]].map(v => v.toString(16).padStart(2, '0')).join('');
            byMaterial[colorToMat[hex] || fallback]++;
        }
    }
    return byMaterial;
}

// The painted materials decide the item's name, strength and material cost.
function forgeResult(byMaterial) {
    ensureForgePalette();
    let total = 0, weightedPower = 0, dominant = forgePalette[0].name, dominantPx = -1;
    const costs = {}, xpParts = [];
    for (const m of forgePalette) {
        const px = byMaterial[m.name] || 0;
        total += px;
        weightedPower += px * MATERIALS[m.name].power;
        if (px > dominantPx) { dominantPx = px; dominant = m.name; }
        const units = Math.min(m.count, Math.ceil(px / INK_PER_MATERIAL));
        costs[m.name] = units;
        if (units) xpParts.push(MATERIALS[m.name].xp * units);
    }
    if (!total) return null;
    const effort = Math.min(6, Math.floor(total / (25 * INK_PER_MATERIAL)));
    const strength = Math.max(2, Math.round(weightedPower / total) + effort);
    const base = dominant === 'Logs' ? 'Wood' : dominant.replace(' Ore', '');
    const summary = forgePalette.filter(m => costs[m.name] > 0)
        .map(m => `${m.label} x${costs[m.name]}`).join(', ');
    return {
        dominant,
        strength,
        xp: xpParts.reduce((a, b) => a + b, 0),
        costs,
        summary,
        names: {
            weapon: dominant === 'Logs' ? 'Wooden Weapon' : MATERIALS[dominant].weapon,
            helmet: `${base} Helmet`,
            chest: `${base} Chestplate`,
            pants: `${base} Leggings`,
            wand: 'Mithril Wand'
        }
    };
}

// Guess the gear class from where the drawn pixels sit relative to the character.
function guessForgeClass(pick) {
    const d = pick(0).getContext('2d').getImageData(0, 0, FW, FH).data;
    let head = 0, chest = 0, legs = 0, outside = 0, total = 0;
    const charH = Math.max(1, FH - 2 * PAD_Y);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
        if (!d[(y * FW + x) * 4 + 3]) continue;
        total++;
        const fy = (y - PAD_Y) / charH;
        if (x < PAD_X || x >= FW - PAD_X) outside++;
        else if (fy < 0.28) head++;
        else if (fy < 0.64) chest++;
        else legs++;
    }
    if (!total) return null;
    if (outside / total > 0.35) return 'weapon';
    const best = [['helmet', head], ['chest', chest], ['pants', legs]].sort((a, b) => b[1] - a[1])[0];
    return best[1] > total * 0.25 ? best[0] : null;
}

function openForgeClassifier(drawn) {
    const old = document.getElementById('forgeClassifier');
    if (old) old.remove();
    const guess = guessForgeClass(drawn.pick);
    const suggested = guess ? FORGE_CLASSES.find(c => c.key === guess) : null;
    const panel = document.createElement('div');
    panel.id = 'forgeClassifier';
    panel.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:10000;' +
        'background:#2d1e12;border:3px solid #cd9b1d;padding:16px;width:320px;text-align:center;color:#fff;';
    const result = forgeResult(drawn.byMaterial);
    panel.innerHTML = `<h3 style="color:#cd9b1d;margin:0 0 8px;">Classify your drawing</h3>` +
        (result ? `<p style="font-size:12px;margin:0 0 8px;">Made with ${result.summary} &middot; Strength <b style="color:#00ffcc;">${result.strength}</b></p>` : '') +
        (suggested ? `<p style="font-size:12px;margin:0 0 12px;">Suggested: <b style="color:#00ffcc;">${suggested.label}</b></p>` : '');
    for (const c of FORGE_CLASSES) {
        const b = document.createElement('button');
        b.textContent = c.label + (c.key === guess ? ' (suggested)' : '');
        b.style.cssText = 'display:block;width:100%;margin:0 0 6px;padding:8px;cursor:pointer;' +
            (c.key === guess ? 'background:#cd9b1d;color:#141210;font-weight:bold;border:1px solid #ffe08a;' : 'background:#332b22;color:#eee;border:1px solid #7a6040;');
        b.onclick = () => { panel.remove(); finishForgedItem(drawn, c.key); };
        panel.appendChild(b);
    }
    const back = document.createElement('button');
    back.textContent = 'Back to drawing';
    back.style.cssText = 'display:block;width:100%;margin:8px 0 0;padding:6px;cursor:pointer;background:#553333;color:#eee;border:1px solid #7a6040;';
    back.onclick = () => { panel.remove(); showScreen('weaponStudioScreen'); };
    panel.appendChild(back);
    document.body.appendChild(panel);
}

function finishForgedItem(drawn, kind) {
    const { iconImage, sheetImage } = drawn;
    const result = forgeResult(drawn.byMaterial);
    if (!result) return showMessage('Draw your gear first');

    if (kind === 'wand' && (drawn.byMaterial['Mithril Ore'] || 0) < 3 * INK_PER_MATERIAL)
        return alert(`A wand needs at least ${3 * INK_PER_MATERIAL} squares of Mithril paint (3 Mithril Ore). Go back to drawing and add some.`);
    const needed = { weapon: 3, helmet: 3, chest: 6, pants: 4, wand: 3 }[kind] * INK_PER_MATERIAL;
    const used = Object.values(drawn.byMaterial);
    if (used.reduce((a, b) => a + b, 0) < needed) return alert(`That needs at least ${needed} painted squares. Go back to drawing and add more.`);
    if (Object.entries(drawn.byMaterial).some(([m, px]) => px > (forgeInkBudget[m] || 0))) return alert('You painted more than your materials allow. Erase some squares.');
    const slot = { weapon: 'weapon', helmet: 'head', chest: 'body', pants: 'legs', wand: 'weapon' }[kind];
    if (equipment[slot] && !inventory.includes(null)) return alert('Free an inventory slot first, so your old gear is not lost.');

    if (coins < forgeFee) return alert(`The forge costs ${forgeFee} coins.`);

    // Consume the materials actually painted with (capped by what is still in inventory).
    let spent = 0;
    for (const [name, units] of Object.entries(result.costs)) {
        if (!units) continue;
        const i = inventory.findIndex(x => x && x.name === name && x.count > 0);
        if (i === -1) continue;
        const take = Math.min(units, inventory[i].count);
        inventory[i].count -= take;
        spent += take;
        if (inventory[i].count <= 0) inventory[i] = null;
    }
    if (!spent) return showMessage('Not enough materials to forge');
    coins -= forgeFee;

    const spec = {
        weapon: { name: result.names.weapon, slot: 'weapon', type: 'weapon', stat: 'power', value: result.strength },
        helmet: { name: result.names.helmet, slot: 'head', type: 'armor', stat: 'defence', share: 0.75 },
        chest:  { name: result.names.chest,  slot: 'body', type: 'armor', stat: 'defence', share: 1.5 },
        pants:  { name: result.names.pants,  slot: 'legs', type: 'armor', stat: 'defence', share: 1.1 },
        wand:   { name: result.names.wand,   slot: 'weapon', type: 'weapon', stat: 'power', value: result.strength }
    }[kind];
    if (spec.type === 'armor') spec.value = Math.round(result.strength * spec.share / 4);
    const item = { name: spec.name, type: spec.type, count: 1, iconImage, sheetImage };
    if (spec.slot !== 'weapon') item.slot = spec.slot;
    if (kind === 'wand') item.magic = true;
    if (spec.slot === 'weapon') {
        item.maxDurability = durabilityFromMaterials(drawn.byMaterial);
        item.durability = item.maxDurability;
    }
    item[spec.stat] = spec.value;

    // keep the old gear if there is a free inventory slot
    const free = inventory.findIndex(it => !it);
    if (equipment[spec.slot] && free !== -1) inventory[free] = equipment[spec.slot];
    equipment[spec.slot] = item;

    showScreen('gameScreen');
    gainXp('smithing', result.xp);
    showMessage(`${spec.name} made from ${result.summary}! ${spec.stat === 'power' ? `Damage ${spec.value} + ${kind === 'wand' ? 'Magic' : 'Attack'} level` : `Defence ${spec.value}`}`);
}

function saveCustomWeapon() {
    const painted = frames.slice(0, 6).map(f => countPixels(f) > 0);
    if (!painted.includes(true)) return alert('Draw your gear first.');
    const pick = (i) => frames[painted[i] ? i : painted[i ^ 1] ? i ^ 1 : painted.indexOf(true)].canvas;

    // sheet: 2 walk frames across, rows = down, left, right, up
    const sheet = makeCanvas(FW * 2, FH * 4);
    const out = sheet.getContext('2d');
    for (let col = 0; col < 2; col++) {
        out.drawImage(pick(col), col * FW, 0);
        out.drawImage(pick(2 + col), col * FW, 2 * FH);
        out.drawImage(pick(4 + col), col * FW, 3 * FH);
        out.save();
        out.translate((col + 1) * FW, FH);
        out.scale(-1, 1);
        out.drawImage(pick(2 + col), 0, 0);
        out.restore();
    }

    // inventory icon: the first drawing, cropped to a square
    const src = countPixels(frames[6]) ? frames[6].canvas : pick(0);
    const data = src.getContext('2d').getImageData(0, 0, FW, FH).data;
    let x0 = FW, y0 = FH, x1 = 0, y1 = 0;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
        if (!data[(y * FW + x) * 4 + 3]) continue;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const size = Math.max(x1 - x0, y1 - y0) + 1;
    const icon = makeCanvas(size, size);
    icon.getContext('2d').drawImage(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1,
        (size - (x1 - x0 + 1)) / 2, (size - (y1 - y0 + 1)) / 2, x1 - x0 + 1, y1 - y0 + 1);

    const iconImage = new Image(), sheetImage = new Image();
    iconImage.src = icon.toDataURL();
    sheetImage.src = sheet.toDataURL();

    openForgeClassifier({ iconImage, sheetImage, pick, byMaterial: paintedMaterialPixels() });
}