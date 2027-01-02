// PART 1: Core Setup, Globals, and Asset Declarations
let canvas, ctx;
let attributes = { vitality: 10, endurance: 10, strength: 10, dexterity: 10, intelligence: 10, faith: 10 };

// Global Stats Object attached directly to window so it's bulletproof and persistent
if (!window.gameStats) {
    window.gameStats = [
        { label: 'HP', current: 100, max: 100, color: '#cc2222', y: 500 },
        { label: 'SP', current: 100, max: 100, color: '#22cc22', y: 530 },
        { label: 'MP', current: 100, max: 100, color: '#2266cc', y: 560 }
    ];
}

document.addEventListener("DOMContentLoaded", () => {
    canvas = document.getElementById('gameCanvas');
    if (canvas) {
        ctx = canvas.getContext('2d');
    }
    if (typeof musicButtonLabel === 'function') musicButtonLabel();
});

const GAME_VIEW_WIDTH = 800;
const GAME_VIEW_HEIGHT = 600;
const WORLD_WIDTH = 24000;
const WORLD_HEIGHT = 24000;

// Player State
let playerX = 12000;
let playerY = 12000;
let targetX = 12000;
let targetY = 12000;
let moveSpeed = 3.5;
let overworldObstacleGrid = new Map();   // spatial grid of village buildings and tree trunks for pathfinding
let currentDirection = 0;
let currentFrame = 0;
let animationTimer = 0;

// Shared world state received from the server (same seed, enemies, ore and trees for everyone)
let worldSeed = 1337;
let myPlayerId = null;
const worldNodes = {};
const worldMobs = {};
let worldMobTimer = 0;
let sendWorldMobs = null, sendWorldNodes = null, sendWorldHit = null, sendWorldRespawn = null;

// Inventory & Equipment State
let inventory = new Array(12).fill(null); 
let equipment = {
    head: null,
    body: null,
    legs: null,
    weapon: null
};

function countItem(itemName) {
    const needle = itemName.toLowerCase();
    return inventory.reduce((sum, it) => {
        if (!it) return sum;
        const name = typeof it === 'object' && it.name ? it.name : it;
        return String(name).toLowerCase() === needle ? sum + (it.count || 1) : sum;
    }, 0);
}

function addItemToInventory(itemName, quantity = 1) {
    let normalizedTarget = itemName.toLowerCase();

    for (let i = 0; i < inventory.length; i++) {
        let invItem = inventory[i];
        if (!invItem) continue; 

        let invName = typeof invItem === 'object' && invItem.name ? invItem.name.toLowerCase() : (typeof invItem === 'string' ? invItem.toLowerCase() : '');
        
        if (invName === normalizedTarget) {
            if (typeof inventory[i] === 'string') {
                inventory[i] = { name: itemName, count: 1 };
            }
            inventory[i].count = (inventory[i].count || 1) + quantity;
            return true;
        }
    }

    for (let i = 0; i < inventory.length; i++) {
        if (!inventory[i]) {
            inventory[i] = { name: itemName, count: quantity };
            return true;
        }
    }
    return false; 
}

// --- ENEMY ASSET CONFIGURATION ---
const slimeSprite = new Image();
slimeSprite.src = 'Slime1_Attack_full.png'; 
let isSlimeLoaded = false;
slimeSprite.onload = () => { isSlimeLoaded = true; };
slimeSprite.onerror = () => { isSlimeLoaded = true; };

// Asset Loading Flags
let isMapLoaded = false;
let isPlayerLoaded = false;
let isTreeLoaded = false;
let isGrassLoaded = false;
let isWaterLoaded = false;
let isSandLoaded = false;

const mapImage = new Image();
mapImage.src = 'Map.png';
mapImage.onload = () => { isMapLoaded = true; setupMapPixelSampling(); };
mapImage.onerror = () => { isMapLoaded = true; };

const itemSheet = new Image();
itemSheet.src = 'roguelikeitems.png'; 
let isItemSheetLoaded = false;
itemSheet.onload = () => { isItemSheetLoaded = true; };

// 16x16 cell coordinates (x = column, y = row) in roguelikeitems.png
const itemIcons = {
    'logs': { x: 2, y: 6 },
    'copper ore': { x: 0, y: 5 },
    'iron ore': { x: 2, y: 5 },
    'mithril ore': { x: 5, y: 5 },
    'raw fish': { x: 1, y: 12 },
    'cooked fish': { x: 5, y: 10 },
    'bread': { x: 3, y: 6 },
    'health potion': { x: 11, y: 4 },
    'stamina potion': { x: 10, y: 4 },
    'mana potion': { x: 12, y: 4 },
    'town map': { x: 12, y: 10 },
    'repair kit': { x: 6, y: 6 },
    'strength potion': { x: 10, y: 5 },
    'speed potion': { x: 8, y: 5 },
    'xp book': { x: 8, y: 12 },
    'teleport tablet': { x: 9, y: 3 },
    'mushroom stew': { x: 4, y: 12 },
    'wood sword': { x: 2, y: 8 },
    'wooden weapon': { x: 2, y: 8 },
    'copper weapon': { x: 8, y: 8 },
    'iron weapon': { x: 1, y: 7 },
    'mithril weapon': { x: 6, y: 7 },
    'copper helmet': { x: 4, y: 0 },
    'iron helmet': { x: 1, y: 0 },
    'mithril helmet': { x: 5, y: 0 },
    'copper chestplate': { x: 8, y: 9 },
    'iron chestplate': { x: 0, y: 9 },
    'mithril chestplate': { x: 5, y: 9 },
    'copper leggings': { x: 12, y: 9 },
    'iron leggings': { x: 2, y: 9 },
    'mithril leggings': { x: 10, y: 9 }
};

// The red fish from itemsfishinga.png (browned once it is cooked)
const fishIcons = { 'Raw Fish': new Image(), 'Cooked Fish': new Image() };
fishIcons['Raw Fish'].src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABsAAAAQCAYAAADnEwSWAAACUElEQVR4nJ2UX0hTYRjGf1tyHFGxU7ljn860xapZU1rRRQwcXnTTHxACuwkvJK+8iwq6LbroehdlsO4UhEAhhG4MZKyMwRZlIc4mruGGuoE51MzTxXaOZ+lyx/fmvC/f+7zP9zyH77VgIhRZqFqeyaUtZrAAVrOA3kCa6KMrZcRVkymyUKsBKrJQQz4Pjy8/gw/w40G/acIaAL9niYmpInAve5YnJ3keiUAkQnctDJmw1qLdujeQxip7eflmsQyoyEI15t21W9xqbNQHuJ1OPfe9/6jnRoxWl5FFlpu46rITiEvcSaQBGHQJRlIphtatDLpExVsbSY3E97qOE07k+Rrf3Fbm9yxx7uwZ+twupofnARhJpQDKlFQT420b9Lld3B2L0qHME3x3AijZaFQHYJW9BOKSKQJjuG87eTGdYCv3mVfjQre05t9Gq+wtqovP74tovG2DJ2PRUtUEbOpnuo03L2VJ/Bbcb3NjC+dZs9ux5be/WhhrLdf+19vEDNHTxeEOTxfNJ5tJziUZCIbI5NIWXVmucID86h9CU3P4pTooFECSoFAgu/oLh3yUbG4ZhyTpdW02Q2tHgGRphnNlheixZgAGgqEdqnVldQIa7DZiU2v6Yf+NTgCOzCQq2rbYWezJZDL8HB3l03pxKe325iyKLNT2U3lis/YdTYos1J6Weg6fb9UBCwZLtRieiOr5/x52DUBs1l6xKWb5TvsXaLDZePotCUBPSz0IeB1e2JOgqlBkofovHFIfXr+oGvenIgv1mu9gVfvUNOFuQ/dL9BeFovbofLooDgAAAABJRU5ErkJggg==';
fishIcons['Cooked Fish'].src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABsAAAAQCAYAAADnEwSWAAACPklEQVR4nJ2Uz0sUYRjHPzPNvqOujWuvsEVFgop40INJezAQTDrkTRCh6BL0D3SpW8cu0dVT0MWDBnsTFtGDYIQQEa6whEGKCbvkps2i7s7+eDuMMzvrj9z1e3m/z8zzPN/3+8y8r0YDkJZQHs/ajtZILYDeaMHkiEP8tVUjXC80r+iinUpLqDePw8QGIuzv5oh0XGX01U5DDg2Aod4iX77XJ7q/m+P9gg3YjA/A/Fr9o9W8XU+OOOihMLOLxZpCaQkV5OMD8KDf9Bt03qjyibe2z4M1Xlwj9m3TZLDHIBbVeTFTAODdE5OlZIH5NZefh6BoUHhqLMTXjRIbW6rqbKi3SNftFqaGm9n84QotJd016KQerGYqTA038/JDjns9BWYWBXA8xqA7AD0UJhZt+Ef10dltMvvpiErxgI/Lwh+pcTJRD4Vr3DWK1UyF6ZXccWQC1RPij3F0sMh2VvBsrAUzX6KgDEytunoIxh73vtdy8oj1P25zKTu4GW1iJ5NnLpEmazua78w+APtAEf+cZ+hWCCgf76VM1i4jLYOsXUJamh8LzaG7K8LOodvjuiyzbjcBMJdIn3LtO7sWgWi7TupnxX/59GE7AK0cnTu2PcPN2d1zyGxnSf5yn5915jRpCdV3p0RqyziVJC2hJmKCcFvYL/j9t3SyB4nVnM//d7ANgNSWcW5SKn1IHxBt05leyAMwERMQgviKc6FAXZCWUHd7r6jnj1qVtITybgJpCXW/X1eXuYgvFDyr6WWF/gE0vffrddlabAAAAABJRU5ErkJggg==';

function drawItemIcon(itemName, x, y, size) {
    const name = typeof itemName === 'string' ? itemName : (itemName && itemName.name) || '';
    const fish = fishIcons[name];
    if (fish && fish.complete && fish.naturalWidth) {
        ctx.imageSmoothingEnabled = false;
        const height = size * fish.naturalHeight / fish.naturalWidth;   // keep its shape
        ctx.drawImage(fish, x, y + (size - height) / 2, size, height);
        return true;
    }
    const icon = itemIcons[name.toLowerCase()];
    if (!isItemSheetLoaded || !icon) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(itemSheet, icon.x * 16, icon.y * 16, 16, 16, x, y, size, size);
    return true;
}

const slashSprite = new Image();
slashSprite.src = 'pixel_art_sword_slash_sprites.png';
let isSlashLoaded = false;
slashSprite.onload = () => { isSlashLoaded = true; };
slashSprite.onerror = () => { isSlashLoaded = true; };

// Active Slash Animation State
let currentSlash = null; // { frame: 0, timer: 0, direction: 0, maxFrames: 9 }

let frameWidth = 32;  
let frameHeight = 48; 
const TOTAL_FRAMES_PER_ROW = 2;

playerSprite.onload = () => { 
    frameWidth = playerSprite.naturalWidth / 4;    
    frameHeight = playerSprite.naturalHeight / 4; 
    isPlayerLoaded = true; 
};
playerSprite.onerror = () => { isPlayerLoaded = true; };

const treeSprite = new Image();
treeSprite.src = 'trees_01.png';
treeSprite.onload = () => { isTreeLoaded = true; };
treeSprite.onerror = () => { isTreeLoaded = true; };

const grassTile = new Image();
grassTile.src = 'tile_grass.png';
grassTile.onload = () => { isGrassLoaded = true; };
grassTile.onerror = () => { isGrassLoaded = true; };

const waterTile = new Image();
waterTile.src = 'tile_water.png';
waterTile.onload = () => { isWaterLoaded = true; };
waterTile.onerror = () => { isWaterLoaded = true; };

const sandTile = new Image();
sandTile.src = 'tile_sand.png';
sandTile.onload = () => { isSandLoaded = true; };
sandTile.onerror = () => { isSandLoaded = true; };

const treeTemplate = {
    width: 300,
    height: 210,
    offsetX: 130,
    offsetY: 155,
    trunkRadius: 22
};

// --- Town prop sheets ---
// Cell sizes: 1x1 = 128x256 (16x9), 2x2 = 256x286 (8x1), 4x4 = 512x512 (8x4), 0-based col/row.
const PROP_SHEETS = {
    '1x1': { image: new Image(), colW: 128, rowH: 256, file: 'props_1x1.png' },
    '2x2': { image: new Image(), colW: 256, rowH: 286, file: 'props_2x2.png' },
    '4x4': { image: new Image(), colW: 512, rowH: 512, file: 'props_4x4.png' }
};
for (const key in PROP_SHEETS) PROP_SHEETS[key].image.src = PROP_SHEETS[key].file;

// Tight alpha bounding boxes [x, y, w, h] inside each cell, so every prop is drawn
// without empty padding and anchored neatly on its tile.
const PROP_BOXES = {
    '1x1': {'0,0':[26,157,101,87], '0,1':[28,149,99,95], '0,2':[10,149,93,95], '0,3':[11,140,100,102], '0,4':[12,166,90,81], '0,5':[15,149,87,100], '0,6':[25,159,99,87], '0,7':[25,156,100,87], '0,8':[27,149,80,97], '0,9':[14,158,112,86], '0,10':[28,142,84,103], '0,11':[16,151,107,88], '0,12':[69,166,59,79], '0,13':[34,150,71,72], '0,14':[7,167,53,74], '0,15':[23,199,78,52], '1,0':[17,150,83,95], '1,1':[16,162,105,83], '1,2':[20,151,99,87], '1,3':[17,149,94,102], '1,4':[7,154,118,91], '1,5':[15,156,102,90], '1,6':[22,153,91,93], '1,7':[14,164,91,83], '1,8':[8,169,114,75], '1,9':[32,142,95,102], '1,10':[21,140,90,102], '1,11':[14,151,88,96], '1,12':[24,159,97,85], '1,13':[27,147,71,98], '1,14':[14,152,114,92], '1,15':[39,140,74,105], '2,0':[12,154,111,85], '2,1':[17,150,83,95], '2,2':[18,151,97,86], '2,3':[14,146,98,105], '2,4':[0,151,123,97], '2,5':[16,154,108,95], '2,6':[25,167,94,79], '2,7':[18,154,98,90], '2,8':[46,165,44,70], '2,9':[47,166,44,69], '2,10':[21,156,44,71], '2,11':[63,156,45,67], '2,12':[70,175,44,69], '2,13':[32,173,44,70], '2,14':[20,179,86,70], '2,15':[27,191,80,55], '3,0':[24,195,66,49], '3,1':[28,207,47,34], '3,2':[43,198,63,43], '3,3':[28,195,68,50], '3,4':[39,202,45,36], '3,5':[20,179,86,70], '3,6':[25,188,86,59], '3,7':[22,189,84,61], '3,8':[18,197,69,50], '3,9':[42,196,66,45], '3,10':[28,195,68,50], '3,11':[39,202,45,36], '3,12':[19,171,101,78], '3,13':[18,164,97,78], '3,14':[15,185,96,64], '3,15':[17,184,86,66], '4,0':[19,171,101,78], '4,1':[10,164,105,81], '4,2':[15,185,96,64], '4,3':[13,184,90,66], '4,4':[34,192,63,57], '4,5':[41,198,44,41], '4,6':[36,192,61,54], '4,7':[41,198,44,40], '4,8':[30,188,64,57], '4,9':[43,198,42,39], '4,10':[34,185,68,55], '4,11':[30,187,72,59], '4,12':[28,186,72,54], '4,13':[28,188,78,53], '4,14':[40,181,56,55], '4,15':[40,182,61,55], '5,0':[42,179,47,59], '5,1':[39,179,50,62], '5,2':[34,159,63,89], '5,3':[25,159,72,89], '5,4':[18,169,97,73], '5,5':[18,169,97,74], '5,6':[20,178,78,68], '5,7':[21,178,77,69], '5,8':[12,174,94,68], '5,9':[10,174,96,77], '5,10':[17,177,102,67], '5,11':[17,177,102,67], '5,12':[7,179,99,67], '5,13':[7,177,101,72], '5,14':[27,178,62,73], '5,15':[25,178,64,73], '6,0':[25,183,92,64], '6,1':[25,183,92,64], '6,2':[18,178,95,60], '6,3':[18,178,95,60], '6,4':[8,157,118,90], '6,5':[8,157,118,90], '6,6':[8,161,107,91], '6,7':[8,161,107,91], '6,8':[15,161,96,89], '6,9':[14,161,97,89], '6,10':[22,215,41,15], '6,11':[81,219,21,15], '6,12':[47,203,21,21], '6,13':[39,228,40,11], '6,14':[50,226,32,12], '6,15':[47,215,11,17], '7,0':[62,222,21,21], '7,1':[45,215,36,22], '7,2':[40,204,32,18], '7,3':[28,214,40,18], '7,4':[41,215,15,10], '7,5':[69,230,15,12], '7,6':[22,201,51,29]},
    '2x2': {'0,0':[13,39,233,206], '0,1':[11,40,235,204], '0,2':[11,32,233,224], '0,3':[13,24,235,262], '0,4':[3,38,244,248], '0,5':[7,39,229,213], '0,6':[9,28,243,221], '0,7':[20,23,226,224]},
    '4x4': {'0,0':[26,222,419,275], '0,1':[101,184,337,285], '0,2':[74,216,421,278], '0,3':[76,201,339,303], '0,4':[27,233,413,276], '0,5':[106,185,342,281], '0,6':[67,233,410,257], '0,7':[77,208,345,297], '1,0':[3,199,458,312], '1,1':[51,198,460,311], '1,2':[53,188,459,298], '1,3':[3,189,460,297], '1,4':[2,156,455,353], '1,5':[55,158,452,353], '1,6':[58,162,454,323], '1,7':[5,159,455,324], '2,0':[5,207,427,301], '2,1':[83,206,423,303], '2,2':[83,173,427,297], '2,3':[9,175,420,297], '2,4':[6,151,426,358], '2,5':[82,152,427,356], '2,6':[82,156,426,314], '2,7':[7,155,424,317]}
};

// Default prop for each station. To change a sprite, use props_preview.html, or edit these
// { sheet: '1x1'|'2x2'|'4x4', col, row, height } entries. height = drawn sprite height in px.
// Leather tent props from the single row of props_2x2.png for the four buildings.
const DEFAULT_STATION_PROPS = {
    forge: { sheet: '2x2', col: 0, row: 0, height: 145 },
    bank:  { sheet: '2x2', col: 2, row: 0, height: 145 },
    shop:  { sheet: '2x2', col: 4, row: 0, height: 150 },
    fire:  { sheet: '1x1', col: 4, row: 4, height: 65 },
    quest: { sheet: '2x2', col: 6, row: 0, height: 145 }
};
let STATION_PROPS = {};
function loadStationProps() {
    STATION_PROPS = Object.assign({}, DEFAULT_STATION_PROPS);
    try {
        const saved = JSON.parse(localStorage.getItem('stationProps') || '{}');
        // Ignore choices saved by the older version of the picker so the new defaults apply.
        if (saved._v !== 3) { localStorage.removeItem('stationProps'); return; }
        for (const type in saved) {
            const p = saved[type];
            if (p && PROP_SHEETS[p.sheet]) STATION_PROPS[type] = p;
        }
    } catch (e) { /* ignore bad saved config */ }
}
loadStationProps();
window.addEventListener('storage', e => { if (e.key === 'stationProps') loadStationProps(); });
window.addEventListener('station-props-changed', loadStationProps);

function getTrunkPosition(t) {
    return {
        x: t.x + treeTemplate.offsetX,
        y: t.y + treeTemplate.offsetY
    };
}

// PART 2: Procedural Map Sampling and Chunk Management
let blueprintCanvas, blueprintCtx;

// Map.png is stretched over this part of the world (2:3, centred on the town).
// Everything outside it is ocean.
const ISLAND = { x: -7200, y: -16800, width: 38400, height: 57600 };   // town is in the middle
let mapData = null;

function setupMapPixelSampling() {
    blueprintCanvas = document.createElement('canvas');
    blueprintCanvas.width = mapImage.width;
    blueprintCanvas.height = mapImage.height;
    blueprintCtx = blueprintCanvas.getContext('2d');
    blueprintCtx.drawImage(mapImage, 0, 0);
    try {
        mapData = blueprintCtx.getImageData(0, 0, mapImage.width, mapImage.height);
        loadedChunks = {};   // rebuild anything made before the map was ready
        dungeonsCache.seed = null;
    } catch (err) {
        // Browsers block pixel reads for pages opened straight from disk
        console.warn('Map.png cannot be read; using all grass. Run a local web server.', err);
    }
}

function getTerrainTypeFromBlueprint(worldX, worldY) {
    if (inCaveArea(worldX, worldY)) return caveGround(builtCave, worldX, worldY);
    if (builtDungeon && dungeonContains(builtDungeon, worldX, worldY)) {
        return dungeonGround(builtDungeon, worldX, worldY);
    }
    if (!mapData) return 'grass';
    const px = Math.floor((worldX - ISLAND.x) / ISLAND.width * mapData.width);
    const py = Math.floor((worldY - ISLAND.y) / ISLAND.height * mapData.height);
    if (px < 0 || px >= mapData.width || py < 0 || py >= mapData.height) return 'water';
    const i = (py * mapData.width + px) * 4;
    const r = mapData.data[i], g = mapData.data[i + 1], b = mapData.data[i + 2];
    if (b > 150 && r < 120) return 'water';
    if (r > 150 && g > 130 && b < 120) return 'sand';
    return 'grass';
}

const isWater = (x, y) => ['water', 'void'].includes(getTerrainTypeFromBlueprint(x, y)); // blocks walking
const isGreenGrass = (x, y) => getTerrainTypeFromBlueprint(x, y) === 'grass';

const CHUNK_SIZE = 800;
let loadedChunks = {};

// Deterministic PRNG shared by every client, so the same chunk and dungeon look the same to all players.
function seededRandom(seed) {
    let x = (Math.imul(Math.floor(seed), 2654435761) ^ worldSeed) >>> 0;
    x = x + 0x6D2B79F5 | 0;
    let t = Math.imul(x ^ x >>> 15, 1 | x);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
}

function makeRand(seed) {
    let s = seed >>> 0;
    return () => {
        s = s + 0x6D2B79F5 | 0;
        let t = Math.imul(s ^ s >>> 15, 1 | s);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function applyWorldWelcome(w) {
    if (!w) return;
    if (Number.isFinite(w.seed)) worldSeed = w.seed;
    myPlayerId = w.yourId || myPlayerId;
    if (w.nodes) for (const [id, patch] of Object.entries(w.nodes)) worldNodes[id] = Object.assign({}, worldNodes[id], patch);
    if (w.mobs) for (const [id, patch] of Object.entries(w.mobs)) worldMobs[id] = Object.assign({}, worldMobs[id], patch);
    loadedChunks = {};
    builtDungeon = null;
}

function applySharedMobState(s, st) {
    if (!st) return;
    // Dungeon skeletons get their toughness from the deterministic layout; never let an
    // older saved world record nerf them back down.
    if (Number.isFinite(st.maxHp) && st.maxHp > 0 && !s.dungeonMonster && !s.caveMonster) s.maxHp = st.maxHp;
    const wasAlive = s.hp > 0;
    // An update sent before the server heard about the kill must not bring it back to life
    const justDied = !wasAlive && s.deadAt && Date.now() - s.deadAt < 3000;
    if (Number.isFinite(st.hp) && !(justDied && st.hp > 0 && !st.dead)) {
        if (wasAlive && st.hp < s.hp) s.hurtAt = Date.now();
        s.hp = st.hp;
        if (st.dead || st.hp <= 0) {
            s.hp = Math.min(s.hp, 0);
            // the death starts once; a monster that was already dead when we first saw it plays nothing
            if (wasAlive) s.deadAt = Date.now();
            else if (!s.deadAt) s.deadAt = 1;
            s.respawnTimer = 0;
            // The server can land the finishing blow before our local HP catches up.
            // Credit our own kill so quest progress, drops and coins aren't lost to lag.
            if (st.hit && s.lastHitByMe && Date.now() - s.lastHitAt < 3000 && !s.rewarded) {
                s.rewarded = true;
                s.lastHitByMe = false;
                onKill(s);
                if (targetSlime === s) targetSlime = null;
            }
        } else if (!wasAlive) {
            s.deadAt = 0;
            s.rewarded = false;
            s.lastHitByMe = false;
            s.lastX = undefined;
            if (Number.isFinite(st.x) && Number.isFinite(st.y)) { s.x = st.x; s.y = st.y; }
            s.targetWorldX = s.targetWorldY = undefined;
        } else {
            s.deadAt = 0;
        }
    }
    // Share the owner's attack animation and facing so hits on another player look the same here.
    if (Number.isFinite(st.attackAge) && st.attackAge >= 0 && st.attackAge < 1000)
        s.attackAt = Date.now() - st.attackAge;
    if (Number.isFinite(st.row)) s.row = st.row;
    s.syncedRow = !!(st.owner && st.owner !== myPlayerId && Number.isFinite(st.row));
    // Only another player's client drives our view of a mob's movement.
    if (st.owner && st.owner !== myPlayerId && Number.isFinite(st.x) && Number.isFinite(st.y)) {
        if (s.hp > 0 && Math.hypot(st.x - s.x, st.y - s.y) < 600) {
            s.targetWorldX = st.x; s.targetWorldY = st.y;
        } else {
            s.x = st.x; s.y = st.y; s.targetWorldX = s.targetWorldY = undefined;
        }
    }
}

function restoreSharedState(nodes, mobs) {
    for (const n of nodes) if (worldNodes[n.id]) Object.assign(n, worldNodes[n.id]);
    for (const s of mobs) if (worldMobs[s.id]) applySharedMobState(s, worldMobs[s.id]);
}

function allLiveEntities() {
    const nodes = [], mobs = [];
    for (const chunk of Object.values(loadedChunks)) {
        nodes.push(...(chunk.trees || []));
        mobs.push(...(chunk.slimes || []));
    }
    if (builtDungeon) {
        nodes.push(...(builtDungeon.spots || []));
        mobs.push(...(builtDungeon.monsters || []));
    }
    return { nodes, mobs };
}

function applyWorldNodes(list) {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
        if (!entry || !entry.id) continue;
        const patch = {};
        for (const k of ['gone', 'respawn', 'mined', 'isChopped', 'respawnTimer']) if (k in entry) patch[k] = entry[k];
        if (Object.keys(patch).length) worldNodes[entry.id] = Object.assign(worldNodes[entry.id] || {}, patch);
    }
    const { nodes } = allLiveEntities();
    for (const n of nodes) if (worldNodes[n.id]) Object.assign(n, worldNodes[n.id]);
}

function applyWorldMobs(list) {
    if (!Array.isArray(list)) return;
    for (const e of list) {
        if (!e || !e.id) continue;
        const patch = {};
        for (const k of ['x', 'y', 'hp', 'maxHp', 'dead', 'deadAt', 'owner', 'homeX', 'homeY', 'cave', 'attackAge', 'row'])
            if (k in e) patch[k] = e[k];
        worldMobs[e.id] = Object.assign(worldMobs[e.id] || {}, patch);
    }
    const { mobs } = allLiveEntities();
    for (const s of mobs) applySharedMobState(s, worldMobs[s.id]);
}

function broadcastNodePatch(id, patch) {
    if (!id || !sendWorldNodes) return;
    sendWorldNodes([Object.assign({ id }, patch)]);
}

function generateChunk(chunkX, chunkY) {
    let chunkKey = `${chunkX},${chunkY}`;
    if (loadedChunks[chunkKey]) return loadedChunks[chunkKey];

    let trees = [];
    let slimes = []; 
    let seedBase = Math.abs(chunkX * 73856093 ^ chunkY * 19349663) + 1;
    let numTrees = 12;
    let numSlimes = 1; 

    for (let i = 0; i < numTrees; i++) {
        let rx = seededRandom(seedBase + i * 3) * CHUNK_SIZE;
        let ry = seededRandom(seedBase + i * 3 + 1) * CHUNK_SIZE;
        let worldTreeX = chunkX * CHUNK_SIZE + rx;
        let worldTreeY = chunkY * CHUNK_SIZE + ry;

        // Keep the spawn/town area open: no trees right around the stations,
        // and only a few scattered ones in the ring just outside town.
        const treeDistFromStart = Math.hypot(worldTreeX - 12000, worldTreeY - 12000);
        if (treeDistFromStart < 1100) continue;
        if (treeDistFromStart < 1800 && seededRandom(seedBase + i * 3 + 2) > 0.15) continue;

        if (isGreenGrass(worldTreeX, worldTreeY)) {
            trees.push({
                id: `t:${chunkX},${chunkY},${i}`,
                x: worldTreeX,
                y: worldTreeY,
                isChopped: false,
                respawnTimer: 0
            });
        }
    }

    for (let i = 0; i < numSlimes; i++) {
        let rx = seededRandom(seedBase + 50 + i * 3) * CHUNK_SIZE;
        let ry = seededRandom(seedBase + 50 + i * 3 + 1) * CHUNK_SIZE;
        let worldSlimeX = chunkX * CHUNK_SIZE + rx;
        let worldSlimeY = chunkY * CHUNK_SIZE + ry;

        let distFromStart = Math.sqrt((worldSlimeX - 12000)**2 + (worldSlimeY - 12000)**2);

        if (isGreenGrass(worldSlimeX, worldSlimeY) && distFromStart > 800) {
            const maxHp = distFromStart > 10000 ? 160 : distFromStart > 4500 ? 90 : 50;
            slimes.push({
                id: `m:${chunkX},${chunkY},${i}`,
                kind: distFromStart > 10000 ? 'Skeleton' : distFromStart > 4500 ? 'Orc' : 'Slime',
                x: worldSlimeX,
                y: worldSlimeY,
                home: { x: worldSlimeX, y: worldSlimeY },
                hp: maxHp,
                maxHp,
                moveTimer: 0,
                targetOffsetX: 0,
                targetOffsetY: 0
            });
        }
    }

    const onLand = slimes.filter(m => !isWater(m.x, m.y) && !nearDungeonEntrance(m.x, m.y));
    slimes.length = 0;
    slimes.push(...onLand);
    restoreSharedState(trees, slimes);
    loadedChunks[chunkKey] = { trees: trees, slimes: slimes };
    return loadedChunks[chunkKey];
}

function updateChunksAroundPlayer(px, py) {
    let currentChunkX = Math.floor(px / CHUNK_SIZE);
    let currentChunkY = Math.floor(py / CHUNK_SIZE);

    for (let x = currentChunkX - 1; x <= currentChunkX + 1; x++) {
        for (let y = currentChunkY - 1; y <= currentChunkY + 1; y++) {
            let key = `${x},${y}`;
            if (!loadedChunks[key]) {
                generateChunk(x, y);
            }
        }
    }
}

function nearbyChunks() {
    const cx = Math.floor(playerX / CHUNK_SIZE), cy = Math.floor(playerY / CHUNK_SIZE);
    const chunks = [];
    for (let x = cx - 3; x <= cx + 3; x++) {
        for (let y = cy - 3; y <= cy + 3; y++) {
            if (loadedChunks[`${x},${y}`]) chunks.push(loadedChunks[`${x},${y}`]);
        }
    }
    return chunks;
}

function getActiveTrees() {
    const allTrees = nearbyChunks().flatMap(chunk => chunk.trees || []);
    return [...spawnGrove(), ...allTrees].filter(t => !nearBuildings(getTrunkPosition(t)));
}

const TREE_CHAIN_RADIUS = 180;   // trunk-to-trunk distance for "next to it" trees
function chopTree(t) {
    t.isChopped = true;
    t.respawnTimer = 400;
    broadcastNodePatch(t.id, { isChopped: true, respawnTimer: 400 });
    gainXp('woodcutting', 25);
    if (Math.random() < levelOf('woodcutting') * 0.02) addItemToInventory('Logs', 1); // bonus log
    if (perks.woodsman) addItemToInventory('Logs', 1);
    if (perks.vein && Math.random() < 0.3) addItemToInventory('Logs', 1);
    addItemToInventory('Logs', 1);
}

function getActiveSlimes() {
    if (builtCave) return builtCave.monsters;
    if (builtDungeon) return builtDungeon.monsters;
    const allSlimes = nearbyChunks().flatMap(chunk => chunk.slimes || []);
    return allSlimes;
}

// PART 3: Mouse Input, Inventory Clicks, and Crafting Logic
let targetTree = null;
let treeChainActive = false;   // true while auto-walking between adjacent trees
let craftingOpen = false;

document.addEventListener('DOMContentLoaded', () => {
    if (!canvas) return;
    
    canvas.addEventListener('click', handleClick);
canvas.addEventListener('contextmenu', dropItem);
canvas.addEventListener('mousemove', (e) => { mouse = mousePos(e); });
});

function toggleCraftingPanel() {
    let panel = document.getElementById('craftingPanel');
    if (!panel) return;
    craftingOpen = !craftingOpen;
    panel.style.display = craftingOpen ? 'block' : 'none';
panel.querySelector('p').textContent = 'Needs 3 Logs. Each painted square uses 1 material.';
panel.querySelector('button').textContent = 'Open drawing studio';
}

function craftWoodenSword() {
    let logIndex = -1;
    let logCount = 0;

    for (let i = 0; i < inventory.length; i++) {
        let item = inventory[i];
        if (item) {
            let itemName = typeof item === 'object' && item.name ? item.name.toLowerCase() : String(item).toLowerCase();
            if (itemName.includes('log')) {
                logIndex = i;
                logCount = typeof item === 'object' && item.count ? item.count : 1;
                break;
            }
        }
    }

    if (logIndex !== -1 && logCount >= 3) {
        toggleCraftingPanel();
        forgeFee = 0;   // crafting from Logs is free
        openWeaponStudio();
    } else {
        alert('You need at least 3 Logs to craft a Custom Weapon!');
    }
}

function openWeaponStudio() {
    let weaponStudioScreen = document.getElementById('weaponStudioScreen');
    let gameScreen = document.getElementById('gameScreen');
    
    if (weaponStudioScreen && gameScreen) {
        gameScreen.classList.remove('active');
        weaponStudioScreen.classList.add('active');
        if (typeof initWeaponStudio === 'function') {
            initWeaponStudio();
        }
    }
}

// ---------- Background music: overworld waltz, dungeon cave theme ----------
const MUSIC_TRACKS = {
    world:   encodeURIComponent('Otto Halmén - Sylvan Waltz.mp3'),
    dungeon: 'nuclear_cave.mp3'
};
const MUSIC_BASE_VOLUME = { world: 0.45, dungeon: 0.4 };
let musicPlayers = null, currentTrack = null, musicUnlocked = false, musicMuted = false, musicVolume = 0.7;
try {
    musicMuted = localStorage.getItem('mmo_music_muted') === '1';
    const savedVolume = parseFloat(localStorage.getItem('mmo_music_volume'));
    if (!Number.isNaN(savedVolume)) musicVolume = Math.max(0, Math.min(1, savedVolume));
} catch (e) {}

function musicButtonLabel() {
    const btn = typeof document !== 'undefined' && document.getElementById('musicToggle');
    if (btn) btn.textContent = (musicMuted || musicVolume <= 0) ? '♪ OFF' : '♪ ON';
}

function toggleMusic() {
    musicMuted = !musicMuted;
    if (!musicMuted && musicVolume <= 0) setMusicVolume(0.7);
    try { localStorage.setItem('mmo_music_muted', musicMuted ? '1' : '0'); } catch (e) {}
    musicButtonLabel();
    updateMusic();
}

function setMusicVolume(value) {
    musicVolume = Math.max(0, Math.min(1, Number(value) || 0));
    try { localStorage.setItem('mmo_music_volume', String(musicVolume)); } catch (e) {}
    musicButtonLabel();
    updateMusic();
}

function updateMusic() {
    if (typeof Audio === 'undefined') return;
    if (!musicPlayers) {
        musicPlayers = {};
        for (const [name, src] of Object.entries(MUSIC_TRACKS)) {
            const audio = new Audio(src);
            audio.loop = true;
            audio.preload = 'auto';
            musicPlayers[name] = audio;
        }
    }
    const desired = (musicMuted || musicVolume <= 0) ? null : ((builtDungeon || builtCave) ? 'dungeon' : 'world');
    for (const [name, audio] of Object.entries(musicPlayers)) {
        audio.volume = (MUSIC_BASE_VOLUME[name] || 0.4) * musicVolume;
        if (name !== desired && !audio.paused) audio.pause();
    }
    if (desired && musicUnlocked) {
        const audio = musicPlayers[desired];
        if (audio.paused) {
            const p = audio.play();
            if (p && p.catch) p.catch(() => {});   // browser autoplay policy
        }
    }
}

function unlockMusic() {
    musicUnlocked = true;
    updateMusic();
}
if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', unlockMusic, { passive: true });
    document.addEventListener('keydown', unlockMusic, { passive: true });
}
if (typeof window !== 'undefined') {
    window.toggleMusic = toggleMusic;
    window.setMusicVolume = setMusicVolume;
    // openSettings is a top-level function declaration, so it is already global.
}

// PART 4: Tile & Terrain Rendering Loop
const TILE_W = 256; 
const TILE_H = 128; 

// Pause the world while the player is in the forge/studio, login screens, or a menu.
function isWorldPaused() {
    const game = document.getElementById('gameScreen');
    if (!game || !game.classList.contains('active')) return true;  // forge / character studio stays paused
    const menu = document.getElementById('townMenu');
    if (menu && menu.dataset.live !== '1') return true;
    if (document.getElementById('endingOverlay')) return true;
    return !!endingOpen;
}

function gameLoop() {
    if (!progressLoaded) loadProgress();
if (!ctx) {
        requestAnimationFrame(gameLoop);
        return;
    }
    if (isWorldPaused()) {
        updateMusic();
        requestAnimationFrame(gameLoop);
        return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false; // keep pixel art sharp

    if (!builtDungeon) updateChunksAroundPlayer(playerX, playerY);
    const activeTrees = getActiveTrees();
    const activeRocks = getActiveRocks();
    let activeSlimes = getActiveSlimes();
    if (!builtCave && !builtDungeon) buildOverworldObstacleGrid(activeTrees);
    else overworldObstacleGrid = new Map();

    let cameraX = playerX - GAME_VIEW_WIDTH / 2;
    let cameraY = playerY - GAME_VIEW_HEIGHT / 2;


    ctx.save(); 
    ctx.beginPath(); 
    ctx.rect(0, 0, GAME_VIEW_WIDTH, GAME_VIEW_HEIGHT); 
    ctx.clip();

    let worldStartX = Math.floor(cameraX / TILE_W) * TILE_W - TILE_W;
    let worldEndX = cameraX + GAME_VIEW_WIDTH + TILE_W;
    let worldStartY = Math.floor(cameraY / (TILE_H / 2)) * (TILE_H / 2) - TILE_H;
    let worldEndY = cameraY + GAME_VIEW_HEIGHT + TILE_H;

    const oreFloorTiles = [];
    if (drawCaveGround(cameraX, cameraY)) {
        // cave floor and lava are drawn
    } else if (builtDungeon) {
        ctx.fillStyle = '#120e0c';   // dark stone around the dungeon rooms
        ctx.fillRect(0, 0, GAME_VIEW_WIDTH, GAME_VIEW_HEIGHT);
        for (const key of builtDungeon.floor) {
            const [gx, gy] = key.split(',').map(Number);
            const c = dungeonTileCenter(builtDungeon, gx, gy);
            const screenX = c.x - cameraX - TILE_W / 2;
            const screenY = c.y - cameraY - TILE_H / 2;
            if (c.x < cameraX - TILE_W || c.x > cameraX + GAME_VIEW_WIDTH + TILE_W
                || c.y < cameraY - TILE_H || c.y > cameraY + GAME_VIEW_HEIGHT + TILE_H) continue;
            drawDungeonFloorTile(builtDungeon, gx, gy, screenX, screenY);
            const oreRock = activeRocks.find(r => !r.exit && !r.entrance && !r.descend && !r.bank &&
                Math.abs(c.x - r.x) / (TILE_W / 2) + Math.abs(c.y - r.y) / (TILE_H / 2) <= 1);
            if (oreRock) oreFloorTiles.push({ rock: oreRock, screenX, screenY });
        }
    } else {
        for (let wy = worldStartY; wy < worldEndY; wy += TILE_H / 2) {
            for (let wx = worldStartX; wx < worldEndX; wx += TILE_W) {
                let row = Math.floor(wy / (TILE_H / 2));
                let tileWorldX = wx + ((row % 2 !== 0) ? TILE_W / 2 : 0);
                let tileWorldY = wy;

                let screenX = tileWorldX - cameraX;
                let screenY = tileWorldY - cameraY;

                let sampleX = tileWorldX + TILE_W / 2;
                let sampleY = tileWorldY + TILE_H / 2;

                let terrainType = getTerrainTypeFromBlueprint(sampleX, sampleY);
                let currentTile = grassTile;
                if (terrainType === 'water') currentTile = waterTile;
                if (terrainType === 'sand') currentTile = sandTile;
                if (terrainType === 'void') currentTile = null;

                if (typeof drawWorldTile === 'function' && drawWorldTile(ctx, terrainType, sampleX, sampleY, screenX, screenY, TILE_W, TILE_H)) {
                    // drawn from the new tile packs (tiles.js)
                } else if (currentTile && currentTile.complete && currentTile.naturalWidth !== 0) {
                    ctx.drawImage(currentTile, screenX, screenY, TILE_W, TILE_H);
                }
            }
        }
    }
    for (const o of oreFloorTiles) drawOreFloorTile(o.rock, o.screenX, o.screenY);

    for (let i = 0; i < activeTrees.length; i++) {
        if (activeTrees[i].isChopped && --activeTrees[i].respawnTimer <= 0) {
            activeTrees[i].isChopped = false;
            if (typeof route !== 'undefined') route.key = '';   // obstacle changed: recompute paths
            broadcastNodePatch(activeTrees[i].id, { isChopped: false, respawnTimer: 0 });
        }
    }

    // PART 5: Player Movement & Collision Logic
    updateActions();
const aim = navAim();
    let dx = aim.x - playerX, dy = aim.y - playerY, distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > moveSpeed) {
        let nextX = playerX + (dx / distance) * moveSpeed; 
        let nextY = playerY + (dy / distance) * moveSpeed;
        let canMove = true;
        if (isWater(nextX, nextY) && !isWater(playerX, playerY)) canMove = false;

        // Only block steps toward a trunk, so you can always walk out of one.
        let blockedByTree = false;
        for (let i = 0; i < activeTrees.length; i++) {
            let t = activeTrees[i];
            if (!t.isChopped) {
                let trunk = getTrunkPosition(t);
                let nextDist = Math.hypot(nextX - trunk.x, nextY - trunk.y);
                if (nextDist <= treeTemplate.trunkRadius && nextDist < Math.hypot(playerX - trunk.x, playerY - trunk.y)) {
                    canMove = false;
                    blockedByTree = true;
                    break;
                }
            }
        }

        // Tents and the Chef's House are solid: block stepping into their footprint,
        // while leaving the spot in front of each station reachable for its menu.
        let blockedByStation = false;
        for (const st of STATIONS) {
            const solid = getStationSolid(st);
            if (solid && insideStationDepth(nextX, nextY, solid) > insideStationDepth(playerX, playerY, solid)) {
                canMove = false;
                blockedByStation = true;
                break;
            }
        }

        // Slide along a tree trunk or building edge instead of stopping dead when brushing an obstacle.
        if ((blockedByStation || blockedByTree) && !isWater(nextX, nextY)) {
            const slides = [];
            for (const [sx, sy] of [[nextX, playerY], [playerX, nextY]]) {
                if (isWater(sx, sy) && !isWater(playerX, playerY)) continue;
                if (stationBlockedAt(sx, sy, playerX, playerY)) continue;
                if (treeBlockedAt(sx, sy, playerX, playerY, activeTrees)) continue;
                slides.push([sx, sy]);
            }
            if (slides.length) {
                slides.sort((a, b) => Math.hypot(targetX - a[0], targetY - a[1]) - Math.hypot(targetX - b[0], targetY - b[1]));
                nextX = slides[0][0];
                nextY = slides[0][1];
                canMove = true;
            }
        }

        if (canMove) { 
            playerX = nextX; 
            playerY = nextY; 
            
            if (++animationTimer >= 8) { 
                currentFrame = (currentFrame + 1) % TOTAL_FRAMES_PER_ROW; 
                animationTimer = 0; 
            }
        } else { 
            targetX = playerX; 
            targetY = playerY; 
            currentFrame = 0;
        }

        if (Math.abs(dx) > Math.abs(dy)) {
            currentDirection = dx > 0 ? 2 : 1; 
        } else { 
            currentDirection = dy > 0 ? 0 : 3; 
        }
    } else {
        playerX = targetX; 
        playerY = targetY; 
        currentFrame = 0;
        
        if (targetTree && !targetTree.isChopped) {
            let trunk = getTrunkPosition(targetTree);
            let distToTrunk = Math.sqrt((playerX - trunk.x)**2 + (playerY - trunk.y)**2);
            
            if (distToTrunk <= treeTemplate.trunkRadius + 25 && hasStamina()) {
                wearTool();
                chopTree(targetTree);
                if (typeof route !== 'undefined') route.key = '';   // obstacle changed: recompute paths
                // Walk to the nearest adjacent tree and chop that one next, one at a time.
                const nextTree = activeTrees
                    .filter(t => !t.isChopped &&
                        Math.hypot(getTrunkPosition(t).x - trunk.x, getTrunkPosition(t).y - trunk.y) <= TREE_CHAIN_RADIUS)
                    .sort((a, b) => {
                        const pa = getTrunkPosition(a), pb = getTrunkPosition(b);
                        return Math.hypot(pa.x - playerX, pa.y - playerY) - Math.hypot(pb.x - playerX, pb.y - playerY);
                    })[0];
                targetTree = null;
                if (nextTree && window.gameStats[1].current >= SP_PER_WORK) {
                    if (!treeChainActive) showMessage('Auto-chopping nearby trees...');
                    treeChainActive = true;
                    targetTree = nextTree;
                    const nextTrunk = getTrunkPosition(nextTree);
                    targetX = nextTrunk.x;
                    targetY = nextTrunk.y + 36;
                    if (typeof route !== 'undefined') route.key = '';
                } else {
                    treeChainActive = false;
                }
            }
        }
    }

    // --- UPDATE SWORD SLASH ANIMATION ---
    if (currentSlash) {
        currentSlash.timer++;
        if (currentSlash.timer >= 3) {
            currentSlash.frame++;
            currentSlash.timer = 0;
            if (currentSlash.frame >= currentSlash.maxFrames) {
                currentSlash = null;
            }
        }
    }


    // PART 6: Y-Sorting Queue & Entity Rendering
    let renderQueue = []; 
    renderQueue.push({ type: 'player', ySortValue: playerY });

    for (let i = 0; i < activeTrees.length; i++) {
        let t = activeTrees[i];
        if (t.x >= cameraX - 150 && t.x <= cameraX + GAME_VIEW_WIDTH + 150 && t.y >= cameraY - 150 && t.y <= cameraY + GAME_VIEW_HEIGHT + 150) {
            renderQueue.push({ type: 'tree', ySortValue: getTrunkPosition(t).y, data: t });
        }
    }

    for (let i = 0; i < activeSlimes.length; i++) {
        let s = activeSlimes[i];
        if ((s.hp > 0 || Date.now() - s.deadAt < 900) && s.x >= cameraX - 150 && s.x <= cameraX + GAME_VIEW_WIDTH + 150 && s.y >= cameraY - 150 && s.y <= cameraY + GAME_VIEW_HEIGHT + 150) {
            renderQueue.push({ type: 'slime', ySortValue: s.y, data: s });
        }
    }

    for (const st of STATIONS) renderQueue.push({ type: 'station', ySortValue: st.y, data: st });
    drawCaveDoors(cameraX, cameraY);
    if (builtDungeon) {
        if (typeof queueDungeonDecor === 'function') queueDungeonDecor(renderQueue);
        for (const w of visibleDungeonWalls(cameraX, cameraY)) renderQueue.push({ type: 'dungeonwall', ySortValue: w.ySort, data: w });
        const exit = builtDungeon.spots.find(s => s.exit);
        if (exit) renderQueue.push({ type: 'dungeonexit', ySortValue: exit.y, data: exit });
        for (const s of builtDungeon.spots) if (s.bank)
            renderQueue.push({ type: 'bank', ySortValue: s.y, data: s });
        for (const s of builtDungeon.spots) if (s.descend && descendUnlocked(s))
            renderQueue.push({ type: 'descend', ySortValue: s.y, data: s });
    } else {
        for (const d of getDungeons()) {
            if (d.x >= cameraX - 160 && d.x <= cameraX + GAME_VIEW_WIDTH + 160
                && d.y >= cameraY - 220 && d.y <= cameraY + GAME_VIEW_HEIGHT + 160) {
                renderQueue.push({ type: 'dungeon', ySortValue: d.y + 30, data: d });
            }
        }
    }
if (typeof others !== "undefined") for (const p of others.values()) renderQueue.push({ type: 'other', ySortValue: p.y, data: p });
    renderQueue.sort((a, b) => a.ySortValue - b.ySortValue);
    
    for (let i = 0; i < renderQueue.length; i++) {
        if (renderQueue[i].type === 'player') {
            // Drawn gear uses the same directional sheet (2 walk frames x 4 directions) as the weapon.
            function drawGearSheet(gear) {
                if (!gear || !gear.sheetImage) return false;
                const sheet = gear.sheetImage;
                if (!sheet.complete || !sheet.naturalWidth) return true;
                const w = sheet.naturalWidth / 2, h = sheet.naturalHeight / 4;
                const sx = 48 / frameWidth, sy = 64 / frameHeight;
                ctx.drawImage(sheet, currentFrame * w, currentDirection * h, w, h,
                    playerX - cameraX - 24 - PAD_X * sx, playerY - cameraY - 56 - PAD_Y * sy, w * sx, h * sy);
                return true;
            }
            function drawPlayerWeapon() {
                if (drawGearSheet(equipment.weapon)) return;
                if (equipment.weapon && equipment.weapon.iconImage && equipment.weapon.iconImage.complete) {
                    let handOffsetX = 0, handOffsetY = -22; 
                    let flipHorizontally = false, flipVertically = false;

                    if (currentDirection === 0) { handOffsetX = 15; handOffsetY = -10; flipVertically = true; } 
                    else if (currentDirection === 1) { handOffsetX = -8; handOffsetY = -20; flipHorizontally = true; } 
                    else if (currentDirection === 2) { handOffsetX = -1; handOffsetY = -18; flipHorizontally = false; } 
                    else if (currentDirection === 3) { handOffsetX = 17; handOffsetY = -19; flipVertically = false; }

                    ctx.save();
                    if (flipHorizontally || flipVertically) {
                        ctx.translate(playerX - cameraX + handOffsetX, playerY - cameraY + handOffsetY);
                        ctx.scale(flipHorizontally ? -1 : 1, flipVertically ? -1 : 1);
                        ctx.drawImage(equipment.weapon.iconImage, -16, -16, 32, 32);
                    } else {
                        ctx.drawImage(equipment.weapon.iconImage, playerX - cameraX + handOffsetX - 16, playerY - cameraY + handOffsetY - 16, 32, 32);
                    }
                    ctx.restore();
                }
            }

            if (equipment.weapon && equipment.weapon.sheetImage ? currentDirection === 3 : currentDirection !== 2) {
                drawPlayerWeapon();
            }

            if (playerSprite.complete && playerSprite.naturalWidth !== 0) {
                ctx.drawImage(playerSprite, currentFrame * frameWidth, currentDirection * frameHeight, frameWidth, frameHeight, playerX - 24 - cameraX, playerY - 56 - cameraY, 48, 64);
            } else {
                ctx.fillStyle = '#ffff33'; ctx.beginPath(); ctx.arc(playerX - cameraX, playerY - 20 - cameraY, 15, 0, Math.PI * 2); ctx.fill();
            }

            for (const slot of ['legs', 'body', 'head']) drawGearSheet(equipment[slot]);

            if (equipment.weapon && equipment.weapon.sheetImage ? currentDirection !== 3 : currentDirection === 2) {
                drawPlayerWeapon();
            }

            

            // --- DIRECTIONAL SWORD SLASH ANIMATION RENDERING ---
            if (currentSlash && isSlashLoaded && slashSprite.complete && slashSprite.naturalWidth !== 0) {
                let cols = 3;
                let rows = 3;
                let frameW = slashSprite.naturalWidth / cols;
                let frameH = slashSprite.naturalHeight / rows;
                
                let col = currentSlash.frame % cols;
                let row = Math.floor(currentSlash.frame / cols);

                let renderX = playerX - cameraX;
                let renderY = playerY - cameraY - 25;
                let rotationAngle = 0;
                let flipX = 1;
                let flipY = 1;

                // 0 = Down, 1 = Left, 2 = Right, 3 = Up
                if (currentSlash.direction === 0) {
                    rotationAngle = Math.PI / 2; // Point down
                    renderY += 15;
                } else if (currentSlash.direction === 1) {
                    flipX = -1; // Flip left
                    renderX -= 20;
                } else if (currentSlash.direction === 2) {
                    flipX = 1;  // Right
                    renderX += 20;
                } else if (currentSlash.direction === 3) {
                    rotationAngle = -Math.PI / 2; // Point up
                    renderY -= 20;
                }

                ctx.save();
                ctx.translate(renderX, renderY);
                ctx.rotate(rotationAngle);
                ctx.scale(flipX, flipY);
                ctx.drawImage(
                    slashSprite,
                    col * frameW, row * frameH, frameW, frameH,
                    -24, -24, 48, 48
                );
                ctx.restore();
            }
        } 
        else if (renderQueue[i].type === 'slime') {
            let s = renderQueue[i].data;
            let screenX = s.x - cameraX;
            let screenY = s.y - cameraY;
        const barY = screenY - (s.boss ? 164 : s.kind === 'Slime' ? 52 : 76);
        ctx.fillStyle = '#771111'; ctx.fillRect(screenX - 25, barY, 50, 6);
        ctx.fillStyle = '#22cc22'; ctx.fillRect(screenX - 25, barY, 50 * Math.max(0, s.hp) / s.maxHp, 6);
        if (s === targetSlime) { ctx.strokeStyle = '#ffee00'; ctx.lineWidth = 2; ctx.strokeRect(screenX - 27, barY - 2, 54, 10); }

            if (s.kind !== 'Slime') {
    drawMonster(s, screenX, screenY);
} else {
            drawSlime(s, screenX, screenY);
        }
        } 
        else if (renderQueue[i].type === 'other') {
            drawOther(renderQueue[i].data, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'station') {
drawStation(renderQueue[i].data, cameraX, cameraY);
}
        else if (renderQueue[i].type === 'dungeon') {
            drawDungeonBuilding(renderQueue[i].data, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'decor') {
            drawDecor(renderQueue[i].data, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'dungeonwall') {
            const w = renderQueue[i].data;
            drawWallBlock(w, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'dungeonexit') {
            drawDungeonExit(renderQueue[i].data, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'descend') {
            drawDungeonDescend(renderQueue[i].data, cameraX, cameraY);
        }
        else if (renderQueue[i].type === 'bank') {
            drawDungeonBank(renderQueue[i].data, cameraX, cameraY);
        }
    else {
        let t = renderQueue[i].data;
            let trunk = getTrunkPosition(t);
            
            if (t.isChopped) {
                ctx.fillStyle = '#5c4033'; 
                ctx.beginPath(); 
                ctx.arc(trunk.x - cameraX, trunk.y - cameraY, 14, 0, Math.PI * 2); 
                ctx.fill();
            } else if (treeSprite.complete && treeSprite.naturalWidth !== 0) {
                ctx.drawImage(treeSprite, 0, 0, treeSprite.naturalWidth, treeSprite.naturalHeight, t.x - cameraX, t.y - cameraY, treeTemplate.width, treeTemplate.height);
            }
        }
    }
    drawWorldEffects(cameraX, cameraY);
    for (const rock of activeRocks) drawRockLabel(rock, cameraX, cameraY);
    ctx.restore();

    // PART 7: Right-hand dark gothic HUD (minimap, equipment, inventory, stats, bars)
    ctx.strokeStyle = '#8a6734'; ctx.lineWidth = 10; ctx.strokeRect(0, 0, GAME_VIEW_WIDTH, GAME_VIEW_HEIGHT);
    const sidebarGrad = ctx.createLinearGradient(800, 0, 800, 600);
    sidebarGrad.addColorStop(0, '#17110d');
    sidebarGrad.addColorStop(0.5, '#110d0a');
    sidebarGrad.addColorStop(1, '#17110d');
    ctx.fillStyle = sidebarGrad; ctx.fillRect(800, 0, 200, 600);
    ctx.strokeStyle = '#070504'; ctx.lineWidth = 4; ctx.strokeRect(800, 0, 200, 600);
    ctx.strokeStyle = '#8a6734'; ctx.lineWidth = 1; ctx.strokeRect(802, 2, 196, 596);
    const emberWash = ctx.createLinearGradient(800, 0, 800, 140);
    emberWash.addColorStop(0, 'rgba(190,85,20,.10)');
    emberWash.addColorStop(1, 'rgba(190,85,20,0)');
    ctx.fillStyle = emberWash; ctx.fillRect(802, 2, 196, 140);
    ctx.strokeStyle = '#5c4426'; ctx.lineWidth = 1;
    for (const y of [132, 275, 418, 500]) {
        ctx.beginPath(); ctx.moveTo(810, y); ctx.lineTo(990, y); ctx.stroke();
    }

    const miniMapX = 900, miniMapY = 70, miniMapRadius = 50; 
    const scaleFactor = 0.04;
    
    ctx.save(); ctx.beginPath(); ctx.arc(miniMapX, miniMapY, miniMapRadius, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#0a100c'; ctx.fillRect(miniMapX - miniMapRadius, miniMapY - miniMapRadius, miniMapRadius * 2, miniMapRadius * 2);

    // Blue safe zone / campsite marker (town radius 340 around 12000,12000)
    const safeX = miniMapX + (12000 - playerX) * scaleFactor;
    const safeY = miniMapY + (12000 - playerY) * scaleFactor;
    const safeR = 340 * scaleFactor;
    ctx.beginPath(); ctx.arc(safeX, safeY, safeR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60, 150, 255, 0.35)'; ctx.fill();
    ctx.strokeStyle = '#55bbff'; ctx.lineWidth = 1.5; ctx.stroke();
    for (const st of STATIONS) {
        const sx = miniMapX + (st.x - playerX) * scaleFactor;
        const sy = miniMapY + (st.y - playerY) * scaleFactor;
        if (Math.hypot(sx - miniMapX, sy - miniMapY) < miniMapRadius) {
            ctx.fillStyle = '#7fd8ff';
            ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
        }
    }
    if (!builtDungeon) for (const d of getDungeons()) {
        const bx = miniMapX + (d.x - playerX) * scaleFactor;
        const by = miniMapY + (d.y - playerY) * scaleFactor;
        if (Math.hypot(bx - miniMapX, by - miniMapY) < miniMapRadius) {
            ctx.fillStyle = '#ffd24a';
            ctx.fillRect(bx - 2, by - 2, 4, 4);
        }
    }
    
    for (let i = 0; i < activeTrees.length; i++) {
        if (!activeTrees[i].isChopped) {
            let mapDotX = miniMapX + (activeTrees[i].x - playerX) * scaleFactor;
            let mapDotY = miniMapY + (activeTrees[i].y - playerY) * scaleFactor;
            let distFromCenter = Math.sqrt((mapDotX - miniMapX)**2 + (mapDotY - miniMapY)**2);
            if (distFromCenter < miniMapRadius) {
                ctx.beginPath(); ctx.arc(mapDotX, mapDotY, 2, 0, Math.PI * 2);
                ctx.fillStyle = '#00ff00'; ctx.fill();
            }
        }
    }

    for (let i = 0; i < activeSlimes.length; i++) {
        let slime = activeSlimes[i];
        if (slime.hp > 0) {
            let mapDotX = miniMapX + (slime.x - playerX) * scaleFactor;
            let mapDotY = miniMapY + (slime.y - playerY) * scaleFactor;
            let distFromCenter = Math.sqrt((mapDotX - miniMapX)**2 + (mapDotY - miniMapY)**2);
            if (distFromCenter < miniMapRadius) {
                ctx.beginPath(); 
                ctx.arc(mapDotX, mapDotY, 2.5, 0, Math.PI * 2); 
                ctx.fillStyle = '#ff3333'; 
                ctx.fill();
            }
        }
    }

    ctx.beginPath(); ctx.arc(miniMapX, miniMapY, 2.5, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.arc(miniMapX, miniMapY, miniMapRadius, 0, Math.PI * 2); ctx.strokeStyle = '#a67c3d'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(miniMapX, miniMapY, miniMapRadius - 4, 0, Math.PI * 2); ctx.strokeStyle = '#3c2c19'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#7ec8ff'; ctx.font = 'bold 10px Georgia, serif'; ctx.fillText('SAFE', 956, 74);

    // PART 8: Equipment Slots & Preview Rendering
    ctx.fillStyle = '#e89a3c';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText('EQUIPMENT', 835, 144);

    ctx.fillStyle = '#16110d';
    ctx.fillRect(860, 150, 80, 110);
    ctx.strokeStyle = '#8a6734';
    ctx.lineWidth = 1;
    ctx.strokeRect(860, 150, 80, 110);

    const previewWidth = 48, previewHeight = 64;
    const previewX = 860 + (80 - previewWidth) / 2;
    const previewY = 150 + (110 - previewHeight) / 2;
    if (playerSprite.complete && playerSprite.naturalWidth !== 0) {
        ctx.drawImage(playerSprite, 0, 0, frameWidth, frameHeight, previewX, previewY, previewWidth, previewHeight);
    }
    const previewSX = previewWidth / frameWidth, previewSY = previewHeight / frameHeight;
    for (const slot of ['weapon', 'head', 'body', 'legs']) {
        const gear = equipment[slot];
        if (gear && gear.sheetImage && gear.sheetImage.complete && gear.sheetImage.naturalWidth) {
            const w = gear.sheetImage.naturalWidth / 2, h = gear.sheetImage.naturalHeight / 4;
            ctx.drawImage(gear.sheetImage, 0, 0, w, h,
                previewX - PAD_X * previewSX, previewY - PAD_Y * previewSY, w * previewSX, h * previewSY);
        }
    }

    let eqSlots = [
        { label: 'H', x: 820, y: 150, item: equipment.head },   
        { label: 'W', x: 820, y: 190, item: equipment.weapon }, 
        { label: 'B', x: 945, y: 150, item: equipment.body },   
        { label: 'L', x: 945, y: 190, item: equipment.legs }    
    ];

    for (let i = 0; i < eqSlots.length; i++) {
        let slot = eqSlots[i];
        ctx.fillStyle = '#16110d';
        ctx.fillRect(slot.x, slot.y, 34, 34);
        ctx.strokeStyle = '#8a6734';
        ctx.lineWidth = 1;
        ctx.strokeRect(slot.x, slot.y, 34, 34);
        
        if (!slot.item) {
            ctx.fillStyle = '#9b8262';
            ctx.font = '10px Georgia, serif';
            ctx.fillText(slot.label, slot.x + 13, slot.y + 21);
        } else {
            if (slot.item.iconImage && slot.item.iconImage.complete) {
                ctx.drawImage(slot.item.iconImage, slot.x + 2, slot.y + 2, 30, 30);
            } else if (!drawItemIcon(slot.item.name, slot.x + 2, slot.y + 2, 30)) {
                ctx.fillStyle = '#ffffff';
                ctx.font = '9px sans-serif';
                ctx.fillText(slot.item.name.substring(0, 3), slot.x + 6, slot.y + 21);
            }
        }
    }

    // PART 9: Inventory Grid & Persistent Stats Bars
    ctx.fillStyle = '#e89a3c';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText('INVENTORY', 835, 288);

    const startX = 820, startY = 295, slotSize = 36, gap = 6, cols = 4;

    for (let i = 0; i < inventory.length; i++) {
        let col = i % cols, row = Math.floor(i / cols);
        let sx = startX + col * (slotSize + gap);
        let sy = startY + row * (slotSize + gap);

        ctx.fillStyle = '#16110d';
        ctx.fillRect(sx, sy, slotSize, slotSize);
        ctx.strokeStyle = '#8a6734';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx, sy, slotSize, slotSize);
        ctx.fillStyle = 'rgba(255,190,100,.06)';
        ctx.fillRect(sx + 1, sy + 1, slotSize - 2, 2);

        let item = inventory[i];
        if (item) {
            let itemName = typeof item === 'object' && item.name ? item.name : String(item);

            if (typeof item === 'object' && item.iconImage && item.iconImage.complete) {
                ctx.drawImage(item.iconImage, sx + 4, sy + 4, slotSize - 8, slotSize - 8);
            } else if (!drawItemIcon(itemName, sx + 4, sy + 4, slotSize - 8)) {
                if (MATERIALS[itemName] || FOOD[itemName] || itemName === 'Raw Fish') {
                    ctx.fillStyle = (MATERIALS[itemName] || FOOD[itemName] || { color: '#7fb8d0' }).color;
                    ctx.beginPath(); ctx.arc(sx + 18, sy + 18, 11, 0, Math.PI * 2); ctx.fill();
                } else {
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '10px sans-serif';
                    ctx.fillText(itemName.substring(0, 3), sx + 6, sy + 22);
                }
            }

            let itemCount = (typeof item === 'object' && item.count) ? item.count : 1;
            if (itemCount > 1) {
                ctx.fillStyle = '#00ffcc';
                ctx.font = '9px sans-serif';
                ctx.fillText(itemCount, sx + 4, sy + 32);
            }
        }
    }

    drawStatusPanel();
drawHover();
if (Date.now() < levelMessageUntil) {
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(levelMessage, 250, 40);
}
// Very slow passive HP regen: ~1 HP every 5 seconds (3x with Recovery).
// Time-based so it stays equally slow on 60Hz and 120Hz screens; fish heals you much faster.
let lastHpRegenTick = 0;
const hp = window.gameStats[0];
const hpDt = Math.min(0.1, (Date.now() - (lastHpRegenTick || Date.now())) / 1000);
lastHpRegenTick = Date.now();
hp.current = Math.min(hp.max, hp.current + hpDt * (perks.regen ? 0.6 : 0.2)
    * (1 + Math.max(0, attributes.faith - 10) * 0.03));

    for (let i = 0; i < window.gameStats.length; i++) {
        let stat = window.gameStats[i];
        let barX = 855, barW = 125, barH = 14;

        ctx.fillStyle = '#e89a3c';
        ctx.font = 'bold 10px Georgia, serif';
        ctx.fillText(stat.label, 822, stat.y + 11);

        ctx.fillStyle = '#0c0907';
        ctx.fillRect(barX, stat.y, barW, barH);
        ctx.strokeStyle = '#8a6734';
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, stat.y, barW, barH);

        let fillWidth = (stat.current / stat.max) * (barW - 2);
        const barColors = [['#8e231b', '#d84c38'], ['#256e34', '#57c262'], ['#244f8f', '#5b9ce0']];
        const [dark, bright] = barColors[i] || ['#5c4033', '#cd9b1d'];
        ctx.fillStyle = dark;
        ctx.fillRect(barX + 1, stat.y + 1, fillWidth, barH - 2);
        ctx.fillStyle = bright;
        ctx.fillRect(barX + 1, stat.y + 1, fillWidth, 3);

        ctx.fillStyle = '#f2e5c8';
        ctx.font = '9px sans-serif';
        ctx.fillText(`${Math.max(0, Math.floor(stat.current))}/${stat.max}`, barX + 38, stat.y + 11);
    }

    // PART 10: Slime AI, Contact Damage, and Loop Completion
    activeSlimes = getActiveSlimes();
    
    for (let i = 0; i < activeSlimes.length; i++) {
        let slime = activeSlimes[i];
        const shared = slime.id && worldMobs[slime.id];
        // Another player is closer, so their client drives this enemy's movement.
        if (shared && shared.owner && shared.owner !== myPlayerId) {
            if (slime.targetWorldX !== undefined) {
                slime.x += (slime.targetWorldX - slime.x) * 0.25;
                slime.y += (slime.targetWorldY - slime.y) * 0.25;
            }
            continue;
        }

        if (slime.hp <= 0) {
            if (slime.dungeonMonster || sendWorldMobs) continue;   // server handles respawns; dungeon skeletons wait for re-entry
            slime.respawnTimer = (slime.respawnTimer || 600) - 1;
            if (slime.respawnTimer <= 0) {
                slime.x = slime.home.x;
                slime.y = slime.home.y;
                slime.hp = slime.maxHp;
                slime.deadAt = 0;
                slime.rewarded = false;   // every respawn is a fresh kill for quests and loot
                slime.lastHitByMe = false;
                slime.lastX = undefined;
                slime.respawnTimer = 0;
            }
            continue;
        }

        let distToPlayer = Math.sqrt((playerX - slime.x)**2 + (playerY - slime.y)**2);

        if (distToPlayer < (slime.hard ? 280 : 250)) {
        let angle = Math.atan2(playerY - slime.y, playerX - slime.x);
        const step = slime.hard ? (slime.boss ? 1.7 : 1.55) : 1.2;
        if (distToPlayer > 40) {
            const stepX = slime.x + Math.cos(angle) * step;
            const stepY = slime.y + Math.sin(angle) * step;
            if (!builtDungeon || !isWater(stepX, stepY)) { slime.x = stepX; slime.y = stepY; }
        }
        slime.cooldown = Math.max(0, (slime.cooldown || 0) - 1);
        if (distToPlayer < 60 && slime.cooldown === 0) {
            slime.cooldown = slime.hard ? (slime.boss ? 48 : 54) : 70; // dungeon skeletons strike more often
            slime.attackAt = Date.now();
            const raw = slime.damage || MONSTERS[slime.kind].damage;
window.gameStats[0].current -= Math.max(1, raw - Math.floor((armorDefence() + defenceBonus() + levelOf('defence')) / 4)
    - Math.floor((attributes.faith - 10) / 2) - (perks.thickskin ? 2 : 0));
wearArmor();
gainXp('defence', 5);
            if (window.gameStats[0].current <= 0) die('You were defeated!');
        }
} else {
            slime.moveTimer++;
            if (slime.moveTimer > 150) {
                const rest = Math.random() < 0.4;
                slime.targetOffsetX = rest ? 0 : (Math.random() - 0.5) * 100;
                slime.targetOffsetY = rest ? 0 : (Math.random() - 0.5) * 100;
                slime.moveTimer = 0;
            }
            slime.x += slime.targetOffsetX * 0.01;
            slime.y += slime.targetOffsetY * 0.01;
        }
    }

    // Share the enemies around you ~10 times a second so everyone fights the same ones.
    if (++worldMobTimer >= 6) {
        worldMobTimer = 0;
        if (sendWorldMobs) sendWorldMobs(activeSlimes.filter(s => s.id).map(s => ({
            id: s.id, x: Math.round(s.x), y: Math.round(s.y),
            maxHp: s.maxHp, homeX: s.home && Math.round(s.home.x),
            homeY: s.home && Math.round(s.home.y), cave: !!s.dungeonMonster,
            attackAt: s.attackAt || 0, row: s.row || 0
        })), playerX, playerY);
    }

    updateMusic();
    requestAnimationFrame(gameLoop);
}
// ---------- Skills and saving ----------
let skills = { woodcutting: 0, attack: 0, mining: 0, smithing: 0, fishing: 0, cooking: 0, defence: 0, magic: 0 };   // experience points
let levelMessage = '', levelMessageUntil = 0;
let progressLoaded = false;

function levelOf(skill) {
    return Math.min(99, 1 + Math.floor(Math.sqrt(skills[skill] / 25)));
}

function gainXp(skill, amount) {
    const before = levelOf(skill);
    if (perks.scholar) amount = Math.round(amount * 1.2);
    if (boosted('xp')) amount = Math.round(amount * 1.5);
    skills[skill] += amount;
    xpDrops.push({ text: `+${amount} ${skill}`, born: Date.now() });
    if (levelOf(skill) > before) {
        levelMessage = `Level up! ${skill} is now ${levelOf(skill)}`;
        levelMessageUntil = Date.now() + 3000;
    }
}

let deadForever = false;
let savedInventory = null;     // kept while a Save Stone is carried in the inventory
let checkpoint = null;         // last dungeon bank used for respawn
let playerEnding = null;
// Offline permanent death; net.js replaces this with the server-backed version online.
window.finalDeath = function () {
    const db = getUsersFromStorage();
    if (db[activeUsername]) {
        db[activeUsername].dead = true;
        saveUsersToStorage(db);
    }
};

const reviveItem = (key, value) => {
    if (!value || !value.picture) return value;
    const img = new Image();
    img.src = value.picture;
    return img;
};
const storeItem = (key, value) => value instanceof HTMLImageElement ? { picture: value.src } : value;

const hasSaveStone = () => inventory.some(x => x && x.name === 'Save Stone');
function updateSavedInventory() {
    if (!hasSaveStone()) { savedInventory = null; return; }
    savedInventory = JSON.stringify(inventory, storeItem);
}

function saveProgress() {
    if (deadForever) return;
    updateSavedInventory();
    const db = getUsersFromStorage();
    if (!db[activeUsername]) return;
    // pictures are stored as their data text
    const location = {
        x: playerX, y: playerY,
        dungeon: builtDungeon ? {
            id: builtDungeon.baseId || builtDungeon.id,
            level: dungeonLevel,
            returnPos: Object.assign({}, dungeonReturn)
        } : null,
        cave: builtCave ? {
            map: builtCave,
            returnPos: Object.assign({}, caveReturn),
            lastFloor: lastFloor ? Object.assign({}, lastFloor) : null
        } : null
    };
    const [hp, sp, mp] = window.gameStats;
    db[activeUsername].progress = JSON.stringify({
        skills, inventory, equipment, coins, bank, bankCoins, quest, perks, economy: 2,
        ending: playerEnding, attributes, savedInventory, checkpoint, location,
        stats: { hp: hp.current, sp: sp.current, mp: mp.current }
    }, storeItem);
    saveUsersToStorage(db);
}

// Restore where the character was when the page closed, so refreshing cannot escape danger.
function restoreLocation(loc) {
    if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y)) return;
    builtDungeon = null;
    builtCave = null;
    dungeonLevel = 1;
    if (loc.cave && loc.cave.map) {
        builtCave = loc.cave.map;
        caveReturn = loc.cave.returnPos || caveReturn;
        lastFloor = loc.cave.lastFloor || { x: builtCave.start.x, y: builtCave.start.y - 30 };
        teleport(loc.x, loc.y);
    } else if (loc.dungeon && loc.dungeon.id) {
        const base = getDungeons().find(d => d.id === loc.dungeon.id);
        if (!base) return teleport(12000, 12000);
        dungeonReturn = loc.dungeon.returnPos || { x: base.x, y: base.y + 70 };
        dungeonLevel = Math.max(1, Math.min(MAX_DUNGEON_LEVEL, loc.dungeon.level || 1));
        builtDungeon = buildDungeon(base, dungeonLevel);
        teleport(loc.x, loc.y);
    } else {
        teleport(loc.x, loc.y);
    }
}

function loadProgress() {
    progressLoaded = true;
    const user = getUsersFromStorage()[activeUsername];
    if (user && user.dead) { deadForever = true; return; }
    if (user && user.progress) {
        const data = JSON.parse(user.progress, reviveItem);
        Object.assign(skills, data.skills);
        inventory = data.inventory;
        equipment = data.equipment;
        // Mithril weapons forged before this update also cast magic balls now.
        if (equipment && equipment.weapon && equipment.weapon.name === 'Mithril Weapon')
            equipment.weapon.magic = true;
        coins = data.coins || 0;
        perks = data.perks || {};
        if (data.economy !== 2) { perks = {}; coins = 0; }   // fresh start for the new prices
        if (data.attributes) Object.assign(attributes, data.attributes);
        applyPerks();
        const [hp, sp, mp] = window.gameStats;
        if (data.stats) {
            if (Number.isFinite(data.stats.hp)) hp.current = Math.max(0, Math.min(data.stats.hp, hp.max));
            if (Number.isFinite(data.stats.sp)) sp.current = Math.max(0, Math.min(data.stats.sp, sp.max));
            if (Number.isFinite(data.stats.mp)) mp.current = Math.max(0, Math.min(data.stats.mp, mp.max));
        } else {
            // Older saves didn't store HP/SP/MP; start them at their full upgraded max.
            hp.current = hp.max;
            sp.current = sp.max;
            mp.current = mp.max;
        }
        bank = data.bank || [];
        bankCoins = data.bankCoins || 0;
        if (data.quest) {
            const old = data.quest;
            quest = {
                list: 6,
                completed: old.completed !== undefined ? old.completed : (old.number || 0),
                active: false, current: null, offers: [], dungeonOffers: [],
                doneIds: Array.isArray(old.doneIds) ? old.doneIds : [],
                kills: old.kills || 0, deepest: old.deepest || 0, events: old.events || {}
            };
            if ((old.list || 3) < 6) {
                // Carry veterans over to the selectable quest boards: keep completed count,
                // dungeon depth, items and whatever quest they were working on.
                quest.offers = generateQuestOffers();
                quest.dungeonOffers = generateQuestOffers(true);
                if ((old.list || 3) < 5 && old.active) quest.current = legacyQuestOffer(old.number || 0);
                quest.active = !!quest.current;
                if (!quest.current || !quest.current.kill) quest.kills = 0;
                if (!quest.current || !quest.current.event) quest.events = {};
            } else {
                quest.active = !!old.active && !!old.current;
                quest.current = old.current || null;
                quest.offers = Array.isArray(old.offers) && old.offers.length === 3 ? old.offers : generateQuestOffers();
                quest.dungeonOffers = Array.isArray(old.dungeonOffers) && old.dungeonOffers.length
                    ? old.dungeonOffers : generateQuestOffers(true);
            }
        } else {
            quest.offers = generateQuestOffers();
            quest.dungeonOffers = generateQuestOffers(true);
        }
        playerEnding = data.ending || null;
        savedInventory = data.savedInventory || null;
        checkpoint = data.checkpoint || null;
        restoreLocation(data.location);
    } else {
        applyPerks();
    }
    setInterval(saveProgress, 2000);
}
window.addEventListener('beforeunload', () => { if (progressLoaded) saveProgress(); });

// ---------- Materials, mining, combat and inventory ----------
const MATERIALS = {
    'Logs':        { color: '#a0522d', power: 8,  level: 1,  weapon: 'Wooden Weapon', xp: 0 },
    'Copper Ore':  { color: '#d9824a', power: 16, level: 1,  weapon: 'Copper Weapon', xp: 15, mine: 1 },
    'Iron Ore':    { color: '#b8bec6', power: 26, level: 5,  weapon: 'Iron Weapon',   xp: 30, mine: 5 },
    'Mithril Ore': { color: '#5a78e0', power: 40, level: 10, weapon: 'Mithril Weapon', xp: 60, mine: 10 }
};
let targetSlime = null, targetRock = null;
let attackTimer = 0, mineTimer = 0;
let mouse = { x: 0, y: 0 };
let splat = null;   // last damage number

function showMessage(text) {
    levelMessage = text;
    levelMessageUntil = Date.now() + 3000;
}

let targetDungeon = null;

function getActiveRocks() {
    if (builtCave) return builtCave.spots.filter(spot => !spot.gone);
    return builtDungeon ? builtDungeon.spots.filter(spot => !spot.gone) : [];
}

function mousePos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function slotAt(p) {
    for (let i = 0; i < inventory.length; i++) {
        const sx = 820 + (i % 4) * 42, sy = 295 + Math.floor(i / 4) * 42;
        if (p.x >= sx && p.x <= sx + 36 && p.y >= sy && p.y <= sy + 36) return i;
    }
    return -1;
}

const onWeaponSlot = (p) => p.x >= 820 && p.x <= 854 && p.y >= 190 && p.y <= 224;

function handleClick(event) {
    const p = mousePos(event);
    if (p.x >= GAME_VIEW_WIDTH) return clickPanel(p);
    const cameraX = playerX - GAME_VIEW_WIDTH / 2;
    const cameraY = playerY - GAME_VIEW_HEIGHT / 2;
    const x = p.x + cameraX, y = p.y + cameraY;

    targetTree = targetRock = targetSlime = targetStation = targetDungeon = null;
    treeChainActive = false;
    fishingSpot = false;
closeMenu();
    mineTimer = 0;
    if (!builtDungeon && !builtCave) {
        const door = caveDoors().find(c => Math.abs(x - c.x) <= 70 && Math.abs(y - c.y) <= 40);
        if (door) {
            targetRock = door;
            targetX = door.x;
            targetY = door.y + 30;
            return;
        }
        const dungeon = getDungeons().find(d => Math.abs(x - d.x) <= 128 && y >= d.y - 194 && y <= d.y + 45);
        if (dungeon) {
            targetDungeon = dungeon;
            targetX = dungeon.x;
            targetY = dungeon.y + 40;
            return;
        }
    }
    const station = STATIONS.find(st => Math.abs(x - st.x) <= 70 && y >= st.y - 130 && y <= st.y + 30); // anywhere on the building
if (station) {
    targetStation = station;
    targetX = station.x;
    targetY = station.y + 40;
    return;
}
targetSlime = getActiveSlimes().find(s => s.hp > 0 && Math.hypot(x - s.x, y - (s.y - (s.boss ? 70 : 16))) <= (s.boss ? 90 : 45)) || null;
    if (targetSlime) return;

    const rock = getActiveRocks().find(r => !r.respawn
        && (!r.descend || descendUnlocked(r)) && Math.hypot(x - r.x, y - r.y) <= 45);
    if (rock) {
        const need = (rock.exit || rock.descend || rock.bank) ? 0 : MATERIALS[rock.ore].mine;
        if (rock.inside && !rock.exit && !rock.descend && !rock.bank && levelOf('mining') < need)
            return showMessage(`You need Mining level ${need} for ${rock.ore}`);
        targetRock = rock;
        targetX = rock.x;
        targetY = rock.y + 30;
        return;
    }
    if (getTerrainTypeFromBlueprint(x, y) === 'water') {      // walk to the shore and fish
        fishingSpot = true;
        targetX = x;
        targetY = y;
        return;
    }
    targetTree = getActiveTrees().find(t => !t.isChopped && Math.hypot(x - getTrunkPosition(t).x, y - getTrunkPosition(t).y) <= 40) || null;
    targetX = targetTree ? getTrunkPosition(targetTree).x : x;
    targetY = targetTree ? getTrunkPosition(targetTree).y + 36 : y;
}

// Runs every frame: keeps attacking or mining until you click somewhere else
function updateActions() {
    for (const r of getActiveRocks()) if (r.respawn > 0) r.respawn--;
    if (attackTimer > 0) attackTimer--;
    updateFishing();
    updateCooking();
    keepSlimesAshore();
    updateStation();
    updateBolts();

    const s = targetSlime;
    if (s) {
        if (s.hp <= 0) { targetSlime = null; return; }
        const dx = s.x - playerX, dy = s.y - playerY;
        const wand = equipment.weapon && equipment.weapon.magic;
        if (Math.hypot(dx, dy) > (wand ? WAND_RANGE : 55)) { targetX = s.x; targetY = s.y; return; }
        targetX = playerX;
        targetY = playerY;
        currentDirection = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 1) : (dy > 0 ? 0 : 3);
        if (attackTimer > 0) return;
        const stat = window.gameStats[wand ? 2 : 1];   // MP for wands, SP otherwise
        const cost = wand ? (perks.thrift ? 6 : MP_PER_CAST) : SP_PER_HIT;
        if (stat.current < cost) return showMessage(wand ? 'Not enough MP' : 'Too tired to attack');
        stat.current -= cost;
        attackTimer = Math.round((wand ? 60 : 36) * (perks.frenzy ? 0.75 : 1)
            * (1 - Math.min(0.4, (attributes.dexterity - 10) * 0.008)));
        if (wand) {
            bolts.push({ x: playerX, y: playerY - 24, target: s, damage: equipment.weapon.power + levelOf('magic') + magicBonus(), angle: 0 });
        } else {
            const damage = (equipment.weapon ? equipment.weapon.power || 12 : 4) + levelOf('attack') + meleeBonus();
            if (equipment.weapon) currentSlash = { frame: 0, timer: 0, direction: currentDirection, maxFrames: 9 };
            hitMonster(s, damage, 'attack');
        }
        wearTool(true);
    }

    checkLava();
    if (targetRock && targetRock.entrance && Math.hypot(playerX - targetRock.x, playerY - targetRock.y) <= 45) enterCave(targetRock);
    if (targetDungeon && Math.hypot(playerX - targetDungeon.x, playerY - (targetDungeon.y + 40)) <= 14) {
        enterDungeon(targetDungeon);
    }
    if (targetRock && targetRock.exit && Math.hypot(playerX - targetRock.x, playerY - targetRock.y) <= 45) {
        if (builtCave) leaveCave(); else leaveDungeon();
    }
    if (targetRock && targetRock.bank && Math.hypot(playerX - targetRock.x, playerY - targetRock.y) <= 45) {
        targetRock = null;
        useDungeonBank();
    }
    if (targetRock && targetRock.descend && descendUnlocked(targetRock)
        && Math.hypot(playerX - targetRock.x, playerY - targetRock.y) <= 45) {
        descendDungeon();
    }
    if (targetRock && !targetRock.exit && !targetRock.entrance && !targetRock.descend && !targetRock.bank
        && Math.hypot(playerX - targetRock.x, playerY - targetRock.y) <= 45) {
        currentDirection = 3;
        if (++mineTimer < Math.max(40, 90 - levelOf('mining')) * (perks.miner ? 0.7 : 1)) return;
        mineTimer = 0;
        if (!hasStamina()) return;
        if (addItemToInventory(targetRock.ore, 1)) {
            wearTool();
            gainXp('mining', MATERIALS[targetRock.ore].xp);
            showMessage(`You mined ${targetRock.ore}`);
            if (perks.vein && Math.random() < 0.3) addItemToInventory(targetRock.ore, 1);
            // dungeon ore veins run out and leave plain floor behind
            if (targetRock.inside) {
                targetRock.mined++;
                if (targetRock.mined >= targetRock.holds) {
                    targetRock.gone = true;
                    showMessage('That ore is used up');
                }
                broadcastNodePatch(targetRock.id, { mined: targetRock.mined, gone: !!targetRock.gone });
                if (targetRock.gone) targetRock = null;
            }
            } else {
            showMessage('Your inventory is full');
            targetRock = null;
        }
    }
}

// Dungeon art assembled from the SBS Isometric Wall Pack, Town Roofing and Interior Floor Tiles.
const dungeonBuildingsImg = new Image(); dungeonBuildingsImg.src = 'dungeon_buildings.png';
const dungeonFloorImg = new Image();    dungeonFloorImg.src = 'dungeon_floor.png';
const dungeonWallImg = new Image();     dungeonWallImg.src = 'dungeon_wall.png';

function drawDungeonFloorTile(d, gx, gy, screenX, screenY) {
    if (dungeonFloorImg.complete && dungeonFloorImg.naturalWidth) {
        const col = (d.floorMat % 3) * 2 + ((gx + gy) & 1);
        ctx.drawImage(dungeonFloorImg, col * 256, 0, 256, 128, screenX, screenY, TILE_W, TILE_H);
    } else {
        ctx.fillStyle = '#5a5346';
        ctx.fillRect(screenX, screenY, TILE_W, TILE_H);
    }
}

function drawDungeonBuilding(d, cameraX, cameraY) {
    const x = d.x - cameraX, y = d.y - cameraY;
    if (dungeonBuildingsImg.complete && dungeonBuildingsImg.naturalWidth) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(dungeonBuildingsImg, (d.variant % 6) * 256, 0, 256, 224, x - 128, y + 30 - 224, 256, 224);
    }
    ctx.font = 'bold 12px sans-serif';
    const label = d.name;
    const left = x - ctx.measureText(label).width / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(label, left + 1, y - 200);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(label, left, y - 201);
}

function drawDungeonExit(spot, cameraX, cameraY) {
    // The door sits flush in the isometric back-wall cell, reaching down to the floor edge
    const wx = (spot.wallX ?? spot.x - 64) - cameraX;
    const wy = (spot.wallY ?? spot.y - 96) - cameraY;
    const col = spot.wallCol ?? 0;
    const pt = (t, v) => [wx + (col === 0 ? 128 * (1 - t) : 128 * t), wy + 64 * t + v];
    const poly = (t0, t1, v0, v1, color) => {
        const q = [pt(t0, v0), pt(t1, v0), pt(t1, v1), pt(t0, v1)];
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(q[0][0], q[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
        ctx.closePath();
        ctx.fill();
    };
    poly(0.24, 0.76, 6, 64, '#5a3a20');        // wooden frame in the wall
    poly(0.28, 0.72, 10, 64, '#21140c');       // dark doorway
    poly(0.30, 0.315, 12, 62, '#3d2616');      // door planks
    poly(0.685, 0.70, 12, 62, '#3d2616');
    poly(0.60, 0.64, 38, 43, '#f5c96b');       // brass knob
    const [lx, ly] = pt(0.5, 6);
    const label = builtDungeon && builtDungeon.level > 1 ? 'Up' : 'Exit';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = '#000';
    ctx.fillText(label, lx - ctx.measureText(label).width / 2 + 1, ly - 9);
    ctx.fillStyle = '#ffeeb0';
    ctx.fillText(label, lx - ctx.measureText(label).width / 2, ly - 10);
}

// The Cave.png stairway that takes you one dungeon level deeper.
function drawDungeonDescend(spot, cameraX, cameraY) {
    const x = spot.x - cameraX, y = spot.y - cameraY;
    if (typeof caveArt !== 'undefined' && caveArt.door && caveArt.door.complete && caveArt.door.naturalWidth) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(caveArt.door, x - 64, y - 32, 128, 64);
    } else {
        ctx.fillStyle = '#1a1410';
        ctx.beginPath();
        ctx.ellipse(x, y, 44, 22, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    const label = 'Down ↓';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = '#000';
    ctx.fillText(label, x - ctx.measureText(label).width / 2 + 1, y - 38);
    ctx.fillStyle = '#ffcc66';
    ctx.fillText(label, x - ctx.measureText(label).width / 2, y - 39);
}

// Dungeon bank: uses the exact same building sprite as the bank in the safe town.
function drawDungeonBank(spot, cameraX, cameraY) {
    const x = spot.x - cameraX, y = spot.y - cameraY;
    if (x < -200 || x > GAME_VIEW_WIDTH + 200 || y < -240 || y > GAME_VIEW_HEIGHT + 200) return;
    // Soft gold glow so the bank stands out in dark dungeons
    const glow = ctx.createRadialGradient(x, y - 40, 8, x, y - 40, 90);
    glow.addColorStop(0, 'rgba(255,205,90,.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 40, 90, 0, Math.PI * 2); ctx.fill();
    if (typeof drawBuilding === 'function' && drawBuilding(ctx, { type: 'bank', name: 'Bank (store)' }, x, y)) return;
    // Fallback chest if the town building atlas isn't loaded
    ctx.fillStyle = '#2b241c';
    ctx.beginPath(); ctx.ellipse(x, y, 32, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3b2a';
    ctx.fillRect(x - 26, y - 30, 52, 30);
    ctx.fillStyle = '#6e4a24';
    ctx.fillRect(x - 22, y - 38, 44, 24);
    ctx.fillStyle = '#8a6734';
    ctx.fillRect(x - 22, y - 38, 44, 6);
    ctx.fillStyle = '#c9a34a';
    ctx.fillRect(x - 22, y - 24, 44, 3);
    ctx.fillRect(x - 4, y - 38, 8, 24);
    ctx.fillStyle = '#ffd36b';
    ctx.fillRect(x - 3, y - 22, 6, 6);
    const label = 'Bank (store)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = '#000';
    ctx.fillText(label, x - ctx.measureText(label).width / 2 + 1, y + 24);
    ctx.fillStyle = '#ffd36b';
    ctx.fillText(label, x - ctx.measureText(label).width / 2, y + 23);
}

// Actual skill levels, attributes and gear/save status shown below the inventory.
function drawStatusPanel() {
    ctx.fillStyle = '#14100c';
    ctx.fillRect(808, 421, 186, 76);
    ctx.strokeStyle = '#6a4e28';
    ctx.lineWidth = 1;
    ctx.strokeRect(808, 421, 186, 76);
    ctx.fillStyle = 'rgba(190,85,20,.07)';
    ctx.fillRect(809, 422, 184, 15);

    ctx.font = 'bold 9px Georgia, serif';
    ctx.fillStyle = '#e89a3c';
    ctx.fillText('LEVELS & STATS', 813, 432);
    ctx.fillStyle = '#ffdd77';
    const coinText = `Coins ${coins}`;
    ctx.fillText(coinText, 989 - ctx.measureText(coinText).width, 432);

    ctx.font = '9px sans-serif';
    const rows = [
        [`Woodcut ${levelOf('woodcutting')}`, `Attack ${levelOf('attack')}`],
        [`Mining ${levelOf('mining')}`, `Smithing ${levelOf('smithing')}`],
        [`Fishing ${levelOf('fishing')}`, `Cooking ${levelOf('cooking')}`],
        [`Defence ${levelOf('defence')}`, `Magic ${levelOf('magic')}`]
    ];
    rows.forEach(([left, right], i) => {
        const y = 442 + i * 10;
        ctx.fillStyle = '#e6d6b8';
        ctx.fillText(left, 813, y);
        ctx.fillStyle = '#c8b48e';
        ctx.fillText(right, 906, y);
    });
    ctx.strokeStyle = '#43331f';
    ctx.beginPath(); ctx.moveTo(812, 478); ctx.lineTo(990, 478); ctx.stroke();
    ctx.fillStyle = '#ffcf76';
    ctx.fillText(`Lv ${playerLevel()}  STR ${attributes.strength}  VIT ${attributes.vitality}  END ${attributes.endurance}`, 813, 486);
    const weaponPower = equipment.weapon ? (equipment.weapon.power || 0) : 0;
    ctx.fillStyle = '#9fd38a';
    ctx.fillText(`WPN ${weaponPower}  Save ${hasSaveStone() ? 'ON' : 'OFF'}${checkpoint ? '  Bank L' + checkpoint.level : ''}`, 813, 495);
}

// Back walls of each room, drawn in y-order so players and skeletons pass in front of them.
function visibleDungeonWalls(cameraX, cameraY) {
    const walls = [];
    const d = builtDungeon;
    for (const key of d.floor) {
        const [gx, gy] = key.split(',').map(Number);
        const c = dungeonTileCenter(d, gx, gy);
        if (c.x < cameraX - 260 || c.x > cameraX + GAME_VIEW_WIDTH + 260
            || c.y < cameraY - 260 || c.y > cameraY + GAME_VIEW_HEIGHT + 260) continue;
        if (!d.floor.has((gx - 1) + ',' + gy)) {
            walls.push({ x: c.x - 128, y: c.y - 128, ySort: c.y - 65, col: 0, row: d.wallMat % 3 });
        }
        if (!d.floor.has(gx + ',' + (gy - 1))) {
            walls.push({ x: c.x, y: c.y - 128, ySort: c.y - 65, col: 1, row: d.wallMat % 3 });
        }
        if (!d.floor.has((gx + 1) + ',' + gy)) walls.push({ x: c.x, y: c.y - 64, ySort: c.y + 30, col: 3, row: d.wallMat % 3 });
        if (!d.floor.has(gx + ',' + (gy + 1))) walls.push({ x: c.x - 128, y: c.y - 64, ySort: c.y + 30, col: 2, row: d.wallMat % 3 });
    }
    walls.sort((a, b) => a.ySort - b.ySort);
    return walls;
}

// Ore veins sit flat on the dungeon floor, drawn with real item icons.
function drawOreFloorTile(rock, sx, sy) {
    const cx = sx + TILE_W / 2, cy = sy + TILE_H / 2;
    const icon = itemIcons[rock.ore.toLowerCase()];
    ctx.fillStyle = (MATERIALS[rock.ore] && MATERIALS[rock.ore].color) || '#d9824a';
    ctx.fillStyle = 'rgba(28,22,18,0.55)';
    for (const [ox, oy] of [[-46, -4], [46, 6], [-20, 24], [24, -22]]) {
        ctx.beginPath(); ctx.ellipse(cx + ox, cy + oy, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = (MATERIALS[rock.ore] && MATERIALS[rock.ore].color) || '#d9824a';
    for (const [ox, oy] of [[-46, -4], [46, 6], [-20, 24], [24, -22]]) {
        if (icon && itemSheet.complete && itemSheet.naturalWidth) {
            ctx.save();
            ctx.translate(cx + ox, cy + oy);
            ctx.scale(1, 0.5); // flatten the ore onto the floor
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(itemSheet, icon.x * 16, icon.y * 16, 16, 16, -10, -10, 20, 20);
            ctx.restore();
        } else {
            ctx.beginPath(); ctx.ellipse(cx + ox, cy + oy, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        }
    }
}

function drawRockLabel(rock, cameraX, cameraY) {
    if (rock.descend) return;
    const x = rock.x - cameraX, y = rock.y - cameraY;
    if (rock.exit || Math.hypot(mouse.x - x, mouse.y - y) <= 45) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        const text = rock.exit ? 'Exit' : rock.ore;
        ctx.fillText(text, x - ctx.measureText(text).width / 2, y - 52);
    }
}

function clickPanel(p) {
    const free = inventory.findIndex(item => !item);
    if (onWeaponSlot(p)) {   // click the W slot to take your weapon off
        if (!equipment.weapon) return;
        if (free === -1) return showMessage('Your inventory is full');
        inventory[free] = equipment.weapon;
        equipment.weapon = null;
        return;
    }
    for (const [slot, x, y] of [['head', 820, 150], ['body', 945, 150], ['legs', 945, 190]]) {
        if (p.x < x || p.x > x + 34 || p.y < y || p.y > y + 34 || !equipment[slot]) continue;
        if (free === -1) return showMessage('Your inventory is full');
        inventory[free] = equipment[slot];
        equipment[slot] = null;
        return;
    }
    const i = slotAt(p), item = inventory[i];
    if (!item) return;
    if (item.type === 'armor') {
        inventory[i] = equipment[item.slot];
        equipment[item.slot] = item;
    } else if (item.type === 'weapon') {
        inventory[i] = equipment.weapon;
        equipment.weapon = item;
    } else if (item.name === 'Logs') {
        toggleCraftingPanel();
    } else if (USABLES[item.name]) {
        useItem(i);
    } else if (FOOD[item.name]) {
        const hp = window.gameStats[0];
        const gained = Math.min(hp.max - hp.current,
            (FOOD[item.name].heals + (item.name === 'Cooked Fish' ? levelOf('cooking') : 0)) * (perks.chef ? 1.5 : 1));
        if (gained <= 0) return showMessage('You are already at full health');
        hp.current = Math.min(hp.max, hp.current + gained);
        showMessage(`Ate ${item.name}: +${Math.round(gained)} HP`);
        if (--item.count <= 0) inventory[i] = null;
    } else if (MATERIALS[item.name]) {
        showMessage('Take your ore to the forge in town');
    }
}

function dropItem(event) {
    event.preventDefault();
    const i = slotAt(mousePos(event));
    if (i === -1 || !inventory[i]) return;
    if (confirm(`Drop ${inventory[i].name}? It will be gone for good.`)) inventory[i] = null;
}

// damage numbers, and the name of whatever the mouse is over in the side panel
function drawHover() {
    drawQuestTracker();
    drawDurability();
    if (splat && Date.now() < splat.until) {
        const camX = playerX - 400;
        const camY = playerY - 300;
        ctx.font = 'bold 18px sans-serif';
        ctx.fillStyle = '#ffee00';
        ctx.fillText(splat.damage, splat.slime.x - camX - 8, splat.slime.y - camY - 58);
    }
    let item = onWeaponSlot(mouse) ? equipment.weapon : null;
    if (!item) for (const [slot, x, y] of [['head', 820, 150], ['body', 945, 150], ['legs', 945, 190]]) {
        if (mouse.x >= x && mouse.x <= x + 34 && mouse.y >= y && mouse.y <= y + 34) {
            item = equipment[slot];
            break;
        }
    }
    if (!item) item = inventory[slotAt(mouse)];
    if (item) {
        const text = item.type === 'weapon'
            ? `${item.name} (damage ${item.power || 12}, durability ${durabilityOf(item)}/${maxDurability(item)})`
            : item.type === 'armor'
                ? `${item.name} (defence ${item.defence || 0}, durability ${armorDurabilityOf(item)}/${armorMaxDurability(item)})`
                : `${item.name} x${item.count || 1}`;
        ctx.font = '12px sans-serif';
        const w = ctx.measureText(text).width + 12;
        ctx.fillStyle = '#000';
        ctx.fillRect(795 - w, mouse.y - 10, w, 20);
        ctx.fillStyle = '#fff';
        ctx.fillText(text, 801 - w, mouse.y + 4);
    }
    ctx.fillStyle = '#cd9b1d';
}

// ---------- Town: forge, bank, shop, fishing and cooking ----------
let coins = 0, bank = [], bankCoins = 0;
let targetStation = null, fishTimer = 0;
let cookJob = null; // { remaining, total, timeLeft } - cooking takes time at the Chef's House
const STATIONS = [
    { type: 'forge', name: 'Forge', x: 11780, y: 11880, color: '#d2501e' },
    { type: 'bank',  name: 'Bank',  x: 12220, y: 11880, color: '#8a6d2f' },
    { type: 'shop',  name: 'Shop',  x: 11780, y: 12160, color: '#3f7a4a' },
    { type: 'fire',  name: "Chef's House", x: 12220, y: 12160, color: '#e88a1a' },
    { type: 'quest', name: 'Village Elder (quests)', x: 12000, y: 12250, color: '#7a4fa0' }
];
// Eating fish (and bread) restores HP directly; there is no hunger meter.
const FOOD = {
    'Raw Fish':    { heals: 8,  color: '#b95b4a' },
    'Cooked Fish': { heals: 30, color: '#c98a4b' },
    'Bread':       { heals: 15, color: '#e3c27a' }
};
const PRICES = { 'Logs': 0.5, 'Copper Ore': 1, 'Iron Ore': 3, 'Mithril Ore': 6, 'Raw Fish': 1, 'Cooked Fish': 2 };

function inTown(p) { return Math.hypot(p.x - 12000, p.y - 12000) < 900; }

// Solid footprint for each station prop; the front spot (st.y + 40) stays open so menus work.
function getStationSolid(st) {
    const prop = STATION_PROPS[st.type];
    if (!prop || !PROP_SHEETS[prop.sheet]) return null;
    const box = PROP_BOXES[prop.sheet][(prop.row || 0) + ',' + (prop.col || 0)]
        || [0, 0, PROP_SHEETS[prop.sheet].colW, PROP_SHEETS[prop.sheet].rowH];
    const h = prop.height || box[3];
    const w = h * box[2] / box[3];
    return { x: st.x, top: st.y - h * 0.82, bottom: st.y + 22, halfW: Math.max(18, w * 0.40) };
}

function insideStationDepth(px, py, s) {
    if (py < s.top || py > s.bottom || Math.abs(px - s.x) >= s.halfW) return 0;
    return Math.min(s.halfW - Math.abs(px - s.x), py - s.top, s.bottom - py);
}

function stationBlockedAt(px, py, fromX, fromY) {
    for (const st of STATIONS) {
        const s = getStationSolid(st);
        if (s && insideStationDepth(px, py, s) > insideStationDepth(fromX, fromY, s)) return true;
    }
    return false;
}

function treeBlockedAt(px, py, fromX, fromY, trees) {
    for (const t of trees) {
        if (t.isChopped) continue;
        const trunk = getTrunkPosition(t);
        const nextDist = Math.hypot(px - trunk.x, py - trunk.y);
        if (nextDist <= treeTemplate.trunkRadius && nextDist < Math.hypot(fromX - trunk.x, fromY - trunk.y)) return true;
    }
    return false;
}

// Bucket village buildings and tree trunks into 128px cells so the pathfinder can
// quickly test whether a line of walking crosses a solid object.
function buildOverworldObstacleGrid(trees) {
    const grid = new Map();
    const add = (o, pad) => {
        const rx = (o.halfW !== undefined ? o.halfW : o.r) + pad;
        const top = o.r !== undefined ? o.y - o.r : o.top;
        const bottom = o.r !== undefined ? o.y + o.r : o.bottom;
        for (let gx = Math.floor((o.x - rx) / 128); gx <= Math.floor((o.x + rx) / 128); gx++)
            for (let gy = Math.floor((top - pad) / 128); gy <= Math.floor((bottom + pad) / 128); gy++) {
                const key = `${gx},${gy}`;
                if (!grid.has(key)) grid.set(key, []);
                grid.get(key).push(o);
            }
    };
    for (const st of STATIONS) {
        const s = getStationSolid(st);
        if (s) add({ x: s.x, top: s.top, bottom: s.bottom, halfW: s.halfW }, 24);
    }
    for (const t of trees) if (!t.isChopped) {
        const trunk = getTrunkPosition(t);
        add({ x: trunk.x, y: trunk.y, r: treeTemplate.trunkRadius }, 24);
    }
    overworldObstacleGrid = grid;
}

function drawStation(st, cameraX, cameraY) {
    const x = st.x - cameraX, y = st.y - cameraY;
    if (typeof drawBuilding === 'function' && drawBuilding(ctx, st, x, y)) return;
    const prop = STATION_PROPS[st.type];
    const sheetKey = prop && (PROP_SHEETS[prop.sheet] ? prop.sheet : String(prop.sheet || '').match(/(\d)x(\d)/)?.slice(1).join('x'));
    const sheet = sheetKey && PROP_SHEETS[sheetKey];
    let labelY = y - 48;

    if (sheet && sheet.image.complete && sheet.image.naturalWidth) {
        const key = Object.keys(PROP_SHEETS).find(k => PROP_SHEETS[k] === sheet);
        const col = Math.max(0, prop.col || 0), row = Math.max(0, prop.row || 0);
        const box = (PROP_BOXES[key] && PROP_BOXES[key][row + ',' + col]) || [0, 0, sheet.colW, sheet.rowH];
        const drawH = prop.height || box[3];
        const drawW = drawH * box[2] / box[3];
        const sx = col * sheet.colW + box[0], sy = row * sheet.rowH + box[1];
        const px = x - drawW / 2 + (prop.offsetX || 0);
        const py = y + 18 - drawH + (prop.offsetY || 0);

        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(x + (prop.offsetX || 0), y + 16, Math.max(14, drawW * 0.34), Math.min(16, drawW * 0.14), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sheet.image, sx, sy, box[2], box[3], px, py, drawW, drawH);
        labelY = py - 8;
    } else {
        ctx.fillStyle = st.color;
        if (st.type === 'pond') {
            if (waterTile.complete && waterTile.naturalWidth) ctx.drawImage(waterTile, x - 80, y - 40, 160, 80);
            else { ctx.beginPath(); ctx.ellipse(x, y, 60, 32, 0, 0, Math.PI * 2); ctx.fill(); }
        } else if (st.type === 'fire') {
            ctx.beginPath(); ctx.moveTo(x - 18, y + 10); ctx.lineTo(x, y - 30); ctx.lineTo(x + 18, y + 10); ctx.fill();
        } else {
            ctx.fillRect(x - 32, y - 30, 64, 45);
            ctx.fillStyle = '#3a281a';
            ctx.fillRect(x - 38, y - 42, 76, 14);
        }
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(st.name, x - ctx.measureText(st.name).width / 2, labelY);
}

// Cooking runs on a timer in the background; you don't need to stay at the Chef's House.
function cookTimeMs() {
    return Math.max(45, 180 - levelOf('cooking') * 4); // higher Cooking level = faster, min ~0.75s
}

function updateCooking() {
    if (!cookJob) return;
    cookJob.timer++;
    if (cookJob.timer < cookTimeMs()) return;
    cookJob.timer = 0;
    const i = inventory.findIndex(x => x && x.name === 'Raw Fish');
    if (i === -1) { cookJob = null; return showMessage('No more raw fish to cook.'); }
    inventory[i].count = (inventory[i].count || 1) - 1;
    if (inventory[i].count <= 0) inventory[i] = null;
    if (!addItemToInventory('Cooked Fish', 1)) {
        addItemToInventory('Raw Fish', 1); // put it back
        cookJob = null;
        return showMessage('Cooking stopped: inventory is full.');
    }
    gainXp('cooking', 20);
    recordQuestEvent('cook');
    cookJob.remaining--;
    if (cookJob.remaining <= 0 || !inventory.some(x => x && x.name === 'Raw Fish')) {
        cookJob = null;
        showMessage('Finished cooking fish.');
    } else {
        showMessage(`Cooking fish... (${cookJob.remaining} left)`);
    }
    const menu = document.getElementById('townMenu');
    if (menu && menu.dataset.live === '1' && menu.querySelector('h3')?.textContent === "Chef's House")
        openStation('fire');   // keep raw-fish count and job status current
}

// Opens a station's menu on arrival; fishing repeats until you walk away
function updateStation() {
    const st = targetStation;
    if (!st || Math.hypot(playerX - st.x, playerY - (st.y + 40)) > 8) return;
    if (st.type === 'pond') {
        if (++fishTimer < 120) return;
        fishTimer = 0;
        if (!addItemToInventory('Raw Fish', 1)) { targetStation = null; return showMessage('Your inventory is full'); }
        gainXp('fishing', 20);
        return showMessage('You caught a fish');
    }
    targetStation = null;
    openStation(st.type);
}

function closeMenu() {
    const menu = document.getElementById('townMenu');
    if (menu) menu.remove();
}

function openMenu(title, options) {
    const wasLive = document.getElementById('townMenu')?.dataset.live === '1';
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    if (wasLive) menu.dataset.live = '1';
    menu.style.cssText = 'position:absolute;left:230px;top:80px;width:340px;max-height:440px;overflow:auto;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:10px;z-index:9999;';
    const heading = document.createElement('h3');
    heading.textContent = title;
    heading.style.cssText = 'color:#e89a3c;margin:0 0 8px;border-bottom:1px solid #6a4e28;padding-bottom:6px;font-size:15px;';
    menu.appendChild(heading);
    for (const [label, action] of [...options, ['Close', closeMenu]]) {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'display:block;width:100%;margin:0 0 6px;text-align:left;font-size:11px;';
        b.onclick = action;
        menu.appendChild(b);
    }
    document.getElementById('gameScreen').appendChild(menu);
    return menu;
}

// Quantity picker for banking items, moving coins, and selling stacks at the shop.
function openAmountPicker(title, max, onConfirm) {
    const wasLive = document.getElementById('townMenu')?.dataset.live === '1';
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    if (wasLive) menu.dataset.live = '1';
    menu.style.cssText = 'position:absolute;left:280px;top:150px;width:270px;overflow:auto;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:12px;z-index:9999;';
    const add = (tag, text, css, action) => {
        const el = document.createElement(tag);
        el.textContent = text;
        el.style.cssText = css;
        if (action) el.onclick = action;
        menu.appendChild(el);
        return el;
    };
    add('h3', title, 'color:#e89a3c;margin:0 0 8px;border-bottom:1px solid #6a4e28;padding-bottom:6px;font-size:13px;');
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:8px;font-size:11px;';
    const label = document.createElement('span');
    label.textContent = `Amount (1–${max}):`;
    row.appendChild(label);
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = String(max);
    input.value = String(max);
    input.style.cssText = 'width:70px;padding:3px;background:#100d0b;color:#ffe2a0;border:1px solid #8a6734;font-size:12px;';
    row.appendChild(input);
    menu.appendChild(row);

    const quick = document.createElement('div');
    quick.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;';
    menu.appendChild(quick);
    const quickBtn = 'flex:1;margin:0;padding:4px;font-size:10px;';
    for (const [name, value] of [['1', 1], ['Half', Math.max(1, Math.floor(max / 2))], ['Max', max]]) {
        const b = document.createElement('button');
        b.textContent = name;
        b.style.cssText = quickBtn;
        b.onclick = () => { input.value = String(value); };
        quick.appendChild(b);
    }
    const btn = 'display:block;width:100%;margin:4px 0;padding:6px;font-size:11px;';
    add('button', 'Confirm', btn, () => {
        const qty = Math.max(1, Math.min(max, parseInt(input.value, 10) || 1));
        closeMenu();
        onConfirm(qty);
    });
    add('button', 'Cancel', btn, closeMenu);
    document.getElementById('gameScreen').appendChild(menu);
    if (typeof input.focus === 'function') input.focus();
}

function itemSellPrice(item, qty = item.count || 1) {
    const unit = item.type === 'weapon' ? (item.power || 12) / 5
        : item.type === 'armor' ? (item.defence || 0) / 2
        : (PRICES[item.name] || 1);
    return Math.floor(unit * qty * (perks.merchant ? 1.5 : 1));
}

function depositBankItem(i, qty) {
    const item = inventory[i];
    if (!item) return;
    const have = item.count || 1;
    qty = Math.max(1, Math.min(have, qty));
    const stack = !item.type && bank.find(b => b && !b.type && b.name === item.name);
    if (stack) stack.count = (stack.count || 1) + qty;
    else bank.push(qty === have ? item : Object.assign({}, item, { count: qty }));
    if (qty === have) inventory[i] = null;
    else item.count = have - qty;
    recordQuestEvent('bank', qty);
    saveProgress();
}

function withdrawBankItem(n, qty) {
    const item = bank[n];
    if (!item) return;
    const have = item.count || 1;
    qty = Math.max(1, Math.min(have, qty));
    const stack = !item.type && inventory.find(x => x && !x.type && x.name === item.name);
    if (stack) stack.count = (stack.count || 1) + qty;
    else {
        const free = inventory.findIndex(x => !x);
        if (free === -1) return showMessage('Your inventory is full');
        inventory[free] = qty === have ? item : Object.assign({}, item, { count: qty });
    }
    if (qty === have) bank.splice(n, 1);
    else item.count = have - qty;
    saveProgress();
}

function sellInventoryItem(i, qty) {
    const item = inventory[i];
    if (!item) return;
    const have = item.count || 1;
    qty = Math.max(1, Math.min(have, qty));
    const price = itemSellPrice(item, qty);
    coins += price;
    if (qty === have) inventory[i] = null;
    else item.count = have - qty;
    saveProgress();
    showMessage(`Sold ${item.name} x${qty} for ${price} coins`);
    openStation('shop');
}

function openStation(type) {
    const items = inventory.map((item, i) => ({ item, i })).filter(e => e.item);
    if (type === 'forge') {
        // No menu: open the drawing studio right away and let the painted materials decide the result.
        closeMenu();
const fee = perks.haggler ? 10 : FORGE_FEE;
        if (coins < fee) return showMessage(`The forge costs ${fee} coins`);
forgeFee = perks.haggler ? 10 : FORGE_FEE;
openWeaponStudio();
return;
    } else if (type === 'bank') {
        const coinOptions = [
            ...(coins > 0 ? [[`Deposit coins (carrying ${coins})`, () => openAmountPicker('Deposit coins', coins, qty => {
                coins -= qty;
                bankCoins += qty;
                recordQuestEvent('bank', qty);
                saveProgress();
                openStation('bank');
            })]] : []),
            ...(bankCoins > 0 ? [[`Withdraw coins (bank has ${bankCoins})`, () => openAmountPicker('Withdraw coins', bankCoins, qty => {
                bankCoins -= qty;
                coins += qty;
                saveProgress();
                openStation('bank');
            })]] : [])
        ];
        const deposit = items.map(({ item, i }) => [`Deposit ${item.name} x${item.count || 1}`, () =>
            openAmountPicker(`Deposit ${item.name}`, item.count || 1, qty => {
                depositBankItem(i, qty);
                openStation('bank');
            })]);
        const withdraw = bank.map((item, n) => [`Withdraw ${item.name} x${item.count || 1}`, () =>
            openAmountPicker(`Withdraw ${item.name}`, item.count || 1, qty => {
                withdrawBankItem(n, qty);
                openStation('bank');
            })]);
        const boardOption = builtDungeon ? [[
            `Hard dungeon quests (${questBoardOffers(true).length} posted)`, () => openQuest(true)
        ]] : [];
        openMenu(`Bank: ${bankCoins} coins stored · You carry ${coins}`,
            [...boardOption, ...coinOptions, ...deposit, ...withdraw]).dataset.live = '1';
    } else if (type === 'shop') {
        const sell = items.map(({ item, i }) => {
            const price = itemSellPrice(item);
            return [`Sell ${item.name} x${item.count || 1} for ${price} coins`, () =>
                openAmountPicker(`Sell ${item.name}`, item.count || 1, qty => sellInventoryItem(i, qty))];
        });
        openMenu(`Shop: you have ${coins} coins`, [
            ['Buy Bread (10 coins)', () => {
                if (coins < 10) return showMessage('Not enough coins');
                if (!addItemToInventory('Bread', 1)) return showMessage('Your inventory is full');
                coins -= 10;
                recordQuestEvent('shop');
                openStation('shop');
            }],
            [`Buy Save Stone: saves all your inventory while in your inventory (${USABLES['Save Stone'].price} coins)`, () => {
                const price = USABLES['Save Stone'].price;
                if (coins < price) return showMessage('Not enough coins');
                if (!addItemToInventory('Save Stone', 1)) return showMessage('Your inventory is full');
                coins -= price;
                recordQuestEvent('shop');
                updateSavedInventory();
                openStation('shop');
            }],
            ...potionOffers(), ...sell]).dataset.live = '1';
    } else if (type === 'quest') {
        openQuest();
    } else if (type === 'fire') {
        const raw = countItem('Raw Fish');
        const secs = (cookTimeMs() / 60).toFixed(1);
        const status = cookJob ? `Cooking in progress... (${cookJob.remaining} left)` : 'No cooking in progress.';
        openMenu("Chef's House", [
            [`${status} (${secs}s per fish at Cooking ${levelOf('cooking')})`, () => openStation('fire')],
            [`Cook 1 raw fish (${raw} available)`, () => {
                if (countItem('Raw Fish') < 1) return showMessage('Catch some fish first');
                cookJob = { remaining: 1, timer: 0 };
                closeMenu();
                showMessage('Cooking 1 fish... it will be ready soon.');
            }],
            [`Cook all raw fish (${raw} available)`, () => {
                const n = countItem('Raw Fish');
                if (n < 1) return showMessage('Catch some fish first');
                cookJob = { remaining: n, timer: 0 };
                closeMenu();
                showMessage(`Cooking ${n} fish... they will cook over time.`);
            }]
        ]).dataset.live = '1';
    }
}

// ---------- Monsters, armor and quests ----------
const MONSTERS = {
    Slime:    { damage: 4,  coins: 1,  drop: 'Logs' },
    Orc:      { damage: 9,  coins: 4, drop: 'Iron Ore' },
    Skeleton: { damage: 16, coins: 8, drop: 'Mithril Ore' }
};
const ARMOR = [
    { slot: 'head', name: 'Helmet', ore: 3, share: 1 },
    { slot: 'body', name: 'Chestplate', ore: 6, share: 2 },
    { slot: 'legs', name: 'Leggings', ore: 4, share: 1.5 }
];
// Quest boards: the Village Elder posts starter and field quests; dungeon Banks post the
// hard dungeon quests (Skeletons, Mithril, Skeleton King / depth). Boards show up to 3
// quests unlocked by your level, attributes and dungeon depth, and you pick one.
const QUEST_TEMPLATES = [
    // Guided starter quests: teach each system one at a time (retire as you level up)
    { id: 't_logs', group: 'gather', tutorial: true, minLevel: 1, maxLevel: 5, item: 'Logs', base: 5, pay: 20,
      text: n => `Chop trees and bring me ${n} Logs (click trees in the woods)` },
    { id: 't_copper', group: 'gather', tutorial: true, minLevel: 1, maxLevel: 5, item: 'Copper Ore', base: 3, pay: 35,
      text: n => `Mine ${n} Copper Ore in the Copper Halls near town` },
    { id: 't_fish', group: 'gather', tutorial: true, minLevel: 1, maxLevel: 5, item: 'Raw Fish', base: 3, pay: 45,
      text: n => `Catch ${n} Raw Fish at the coast (click the water)` },
    { id: 't_cook', group: 'skill', tutorial: true, minLevel: 1, maxLevel: 5, item: 'Cooked Fish', base: 2, pay: 60,
      text: n => `Cook ${n} fish at the Chef's House and bring me ${n} Cooked Fish` },
    { id: 't_craft', group: 'skill', tutorial: true, minLevel: 1, maxLevel: 5, event: 'craft', base: 1, fixed: true, pay: 80,
      text: () => 'Craft your own weapon at the Forge (draw and classify it)' },
    { id: 't_bank', group: 'skill', tutorial: true, minLevel: 1, maxLevel: 5, event: 'bank', base: 20, pay: 60,
      text: n => `Deposit ${n} coins in the Bank (your coins are safe there)` },
    { id: 't_slimes', group: 'combat', tutorial: true, minLevel: 1, maxLevel: 5, kill: 'Slime', base: 5, pay: 25,
      text: n => `Defeat ${n} Slimes around town (click a slime to attack)` },
    { id: 't_shop', group: 'skill', tutorial: true, minLevel: 1, maxLevel: 5, event: 'shop', base: 1, fixed: true, pay: 40,
      text: () => 'Buy something at the Shop (bread, potions or a Save Stone)' },
    { id: 't_dbank', group: 'skill', tutorial: true, dungeon: true, minLevel: 1, maxLevel: 5,
      event: 'dungeonBank', base: 1, fixed: true, pay: 150,
      text: () => 'Use a Bank inside a dungeon (sets your respawn)' },

    // Open-ended quests, unlocked by player level and attributes; starter ones retire at higher levels
    { id: 'logs', group: 'gather', minLevel: 1, maxLevel: 5, item: 'Logs', base: 10, max: 30, pay: 35,
      text: n => `Bring me ${n} Logs` },
    { id: 'copper', group: 'gather', minLevel: 1, maxLevel: 5, item: 'Copper Ore', base: 5, max: 20, pay: 50,
      text: n => `Bring me ${n} Copper Ore (mine in the Copper Halls near town)` },
    { id: 'fish', group: 'gather', minLevel: 1, maxLevel: 5, item: 'Raw Fish', base: 4, max: 15, pay: 45,
      text: n => `Catch ${n} Raw Fish at the coast` },
    { id: 'cook', group: 'skill', minLevel: 1, maxLevel: 5, event: 'cook', base: 3, max: 12, pay: 55,
      text: n => `Cook ${n} fish at the Chef's House` },
    { id: 'bank', group: 'skill', minLevel: 1, maxLevel: 5, event: 'bank', base: 30, max: 300, pay: 45,
      text: n => `Deposit ${n} coins in the Bank` },
    { id: 'craft', group: 'skill', minLevel: 2, maxLevel: 5, event: 'craft', base: 1, fixed: true, pay: 70,
      text: () => 'Craft a piece of gear at the Forge' },
    { id: 'slimes', group: 'combat', minLevel: 1, maxLevel: 5, kill: 'Slime', base: 6, max: 20, pay: 35,
      text: n => `Defeat ${n} Slimes around town` },
    { id: 'dbank', group: 'skill', dungeon: true, minLevel: 1, maxLevel: 10,
      event: 'dungeonBank', base: 1, fixed: true, pay: 120,
      text: () => 'Use a Bank inside a dungeon to set a checkpoint' },
    { id: 'copper_haul', group: 'gather', minLevel: 5, maxLevel: 12, item: 'Copper Ore', base: 8, max: 25, pay: 90,
      text: n => `Bring me ${n} Copper Ore from the Copper Halls` },
    { id: 'slime_hunt', group: 'combat', minLevel: 5, maxLevel: 12, kill: 'Slime', base: 10, max: 25, pay: 85,
      text: n => `Clear out ${n} Slimes near town` },
    { id: 'iron', group: 'gather', minLevel: 5, maxLevel: 14, item: 'Iron Ore', base: 4, max: 18, pay: 110,
      text: n => `Bring me ${n} Iron Ore (mine in the Iron Keeps further out)` },
    { id: 'cook_feast', group: 'skill', minLevel: 5, maxLevel: 12, event: 'cook', base: 6, max: 20, pay: 95,
      text: n => `Cook ${n} fish at the Chef's House for the town feast` },
    { id: 'bank_strongbox', group: 'skill', minLevel: 6, maxLevel: 14, event: 'bank', base: 80, max: 400, pay: 110,
      text: n => `Deposit ${n} coins in the Bank strongbox` },
    { id: 'orcs', group: 'combat', minLevel: 7, maxLevel: 14, minStat: { vitality: 12, strength: 12 },
      kill: 'Orc', base: 4, max: 14, pay: 140,
      text: n => `Defeat ${n} Orcs, far out in the wilds` },
    { id: 'fish_haul', group: 'gather', minLevel: 8, maxLevel: 16, item: 'Raw Fish', base: 8, max: 25, pay: 130,
      text: n => `Catch ${n} Raw Fish along the coast` },
    // Higher-level field quests so the Village Elder's board keeps scaling with you
    { id: 'wood_haul', group: 'gather', minLevel: 9, item: 'Logs', base: 20, max: 50, pay: 180,
      text: n => `Bring me ${n} Logs for the town lumberyard` },
    { id: 'iron_haul', group: 'gather', minLevel: 10, minStat: { strength: 14 },
      item: 'Iron Ore', base: 10, max: 30, pay: 220,
      text: n => `Supply ${n} Iron Ore from the Iron Keeps` },
    { id: 'orc_war', group: 'combat', minLevel: 12, minStat: { vitality: 15, strength: 15 },
      kill: 'Orc', base: 8, max: 24, pay: 300,
      text: n => `Clear out ${n} Orcs in the wilds` },
    { id: 'iron_forge', group: 'gather', minLevel: 14, minStat: { strength: 16 },
      item: 'Iron Ore', base: 14, max: 35, pay: 280,
      text: n => `Deliver ${n} Iron Ore to the Forge` },
    { id: 'bank_vault', group: 'skill', minLevel: 15, event: 'bank', base: 300, max: 1200, pay: 320,
      text: n => `Deposit ${n} coins in the Bank vault` },
    { id: 'orc_slayer', group: 'combat', minLevel: 18, minStat: { vitality: 20, strength: 20 },
      kill: 'Orc', base: 12, max: 30, pay: 450,
      text: n => `Defeat ${n} Orc raiders` },
    { id: 'iron_tithe', group: 'gather', minLevel: 25, minStat: { strength: 24 },
      item: 'Iron Ore', base: 20, max: 50, pay: 700,
      text: n => `Deliver ${n} Iron Ore to the town smithy` },
    // Hard quests live in the dungeon, where the danger is
    { id: 'd_skel_hunt', group: 'combat', dungeon: true, minLevel: 6,
      minStat: { vitality: 12, strength: 12 }, kill: 'Skeleton', base: 3, max: 10, pay: 130,
      text: n => `Defeat ${n} Skeletons in a dungeon` },
    { id: 'skeletons', group: 'combat', dungeon: true, minLevel: 10,
      minStat: { vitality: 14, strength: 14 }, kill: 'Skeleton', base: 6, max: 16, pay: 220,
      text: n => `Defeat ${n} Skeletons in a dungeon` },
    { id: 'mithril', group: 'gather', dungeon: true, minLevel: 12,
      minStat: { vitality: 14 }, item: 'Mithril Ore', base: 3, max: 12, pay: 240,
      text: n => `Bring me ${n} Mithril Ore (skeletons drop it in deeper levels)` },
    { id: 'skeletons_elite', group: 'combat', dungeon: true, minLevel: 16,
      minStat: { vitality: 18, strength: 18 }, kill: 'Skeleton', base: 10, max: 25, pay: 380,
      text: n => `Defeat ${n} Skeletons in the deeper dungeon levels` },
    { id: 'depth3', group: 'depth', dungeon: true, minLevel: 9, minStat: { vitality: 13 },
      depth: 3, fixed: true, pay: 200, text: n => `Descend to Level ${n} of any dungeon` },
    { id: 'depth5', group: 'depth', dungeon: true, minLevel: 18,
      minStat: { vitality: 18, strength: 18 }, depth: 5, fixed: true, pay: 420,
      text: n => `Beat a Skeleton King and descend to Level ${n} (Cave hole in his room)` },
    { id: 'depth10', group: 'depth', dungeon: true, minLevel: 30,
      minStat: { vitality: 26, strength: 24 }, depth: 10, fixed: true, pay: 850,
      text: n => `Descend to Level ${n} of any dungeon` },
    { id: 'depth20', group: 'depth', dungeon: true, minLevel: 50,
      minStat: { vitality: 36, strength: 34 }, depth: 20, fixed: true, pay: 1800,
      text: n => `Descend to Level ${n} of any dungeon` }
];
const TUTORIAL_COUNT = QUEST_TEMPLATES.filter(t => t.tutorial).length;
// Old linear quest chain, used only to carry an in-progress quest across save migration
const LEGACY_QUESTS = [
    ['item', 'Logs', 5], ['item', 'Copper Ore', 3], ['item', 'Raw Fish', 3], ['item', 'Cooked Fish', 2],
    ['event', 'craft', 1], ['event', 'bank', 20], ['kill', 'Slime', 5], ['event', 'shop', 1], ['event', 'dungeonBank', 1],
    ['kill', 'Slime', 5], ['item', 'Logs', 10], ['item', 'Copper Ore', 5], ['item', 'Cooked Fish', 3],
    ['kill', 'Orc', 5], ['item', 'Iron Ore', 5], ['kill', 'Skeleton', 8], ['depth', null, 5],
    ['item', 'Mithril Ore', 5], ['depth', null, 15]
];
let quest = { list: 6, completed: 0, active: false, current: null, offers: [], dungeonOffers: [],
    doneIds: [], kills: 0, deepest: 0, events: {} };

function legacyQuestOffer(number) {
    const spec = LEGACY_QUESTS[number];
    if (!spec) return null;
    const [type, target, need] = spec;
    const t = type === 'depth' ? null : QUEST_TEMPLATES.find(x => x[type] === target);
    const offer = {
        id: t ? t.id : `legacy_${number}`,
        text: t ? t.text(need) : (type === 'depth' ? `Descend to Level ${need} of any dungeon` : `Legacy quest ${number + 1}`),
        need, reward: t ? t.pay : 300, reqText: t ? questReqText(t) : ''
    };
    if (type === 'item') offer.item = target;
    if (type === 'kill') offer.kill = target;
    if (type === 'event') offer.event = target;
    if (type === 'depth') offer.depth = need;
    return offer;
}

function questAvailable(t, inDungeon = false) {
    if (!!t.dungeon !== inDungeon) return false;  // village posts field quests, dungeon banks post the hard ones
    if ((quest.doneIds || []).includes(t.id)) return false;  // never post a quest you already completed
    if (playerLevel() < (t.minLevel || 1)) return false;
    if (t.maxLevel && playerLevel() > t.maxLevel) return false;  // starter quests retire as you level
    for (const [stat, req] of Object.entries(t.minStat || {}))
        if ((attributes[stat] || 10) < req) return false;
    const doneIds = quest.doneIds || [];
    const tutorialsActive = quest.completed < TUTORIAL_COUNT && playerLevel() <= 5 &&
        QUEST_TEMPLATES.some(x => x.tutorial && !!x.dungeon === inDungeon && !doneIds.includes(x.id));
    if (!!t.tutorial !== tutorialsActive) return false;
    if (t.depth && (quest.deepest || 0) < t.depth - 2) return false;  // never offer a depth you can't reach yet
    return true;
}

function questReqText(t) {
    const reqs = [t.maxLevel ? `Lv ${t.minLevel || 1}-${t.maxLevel}` : `Lv ${t.minLevel || 1}+`];
    for (const [stat, need] of Object.entries(t.minStat || {}))
        reqs.push(`${stat.slice(0, 3).toUpperCase()} ${need}+`);
    return reqs.join(' · ');
}

function refreshQuestBoards() {
    quest.offers = generateQuestOffers();
    quest.dungeonOffers = generateQuestOffers(true);
}

function makeQuestOffer(t) {
    const tier = Math.min(20, Math.floor((playerLevel() - 1) / 2) + Math.floor(quest.completed / 3));
    const need = t.fixed ? t.base : Math.min(t.max || 40, Math.round(t.base * (1 + tier * 0.1)));
    const reward = Math.round((t.pay + tier * 10) * (1 + quest.completed * 0.02));
    const offer = { id: t.id, text: t.text(need), need, reward, reqText: questReqText(t) };
    if (t.item) offer.item = t.item;
    if (t.kill) offer.kill = t.kill;
    if (t.event) offer.event = t.event;
    if (t.depth) offer.depth = need;
    return offer;
}

function generateQuestOffers(inDungeon = false) {
    const pool = QUEST_TEMPLATES.filter(t => questAvailable(t, inDungeon));
    // Safety net: never leave a board empty, even for unusual attribute builds.
    if (!pool.length) {
        const level = playerLevel();
        const need = Math.min(40, 4 + Math.floor(level * 1.5));
        const reward = 40 + level * 20;
        const unique = `${level}_${quest.completed || 0}`;
        if (inDungeon) return [{
            id: `d_generic_${unique}`, kill: 'Skeleton', need, reward, reqText: `Lv ${level}+`,
            text: n => `Defeat ${n} Skeletons in a dungeon`
        }];
        return [{
            id: `generic_${unique}`, item: 'Logs', need, reward, reqText: `Lv ${level}+`,
            text: n => `Bring me ${n} Logs`
        }];
    }
    // Prefer the tougher quests unlocked near your current level, so boards scale up as you level
    const recent = pool.filter(t => (t.minLevel || 1) >= Math.max(1, playerLevel() - 6));
    const source = recent.length >= 3 ? recent : pool;
    const chosen = [];
    // Offer one from each broad category when possible so the board always has variety
    for (const group of inDungeon ? ['combat', 'depth', 'skill'] : ['gather', 'combat', 'skill', 'depth']) {
        const options = source.filter(t => t.group === group && !chosen.includes(t));
        if (options.length) chosen.push(options[Math.floor(Math.random() * options.length)]);
        if (chosen.length === 3) break;
    }
    const rest = source.filter(t => !chosen.includes(t));
    while (chosen.length < 3 && rest.length)
        chosen.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    return chosen.map(makeQuestOffer);
}

function questProgress(q) {
    if (!q) return 0;
    if (q.item) {
        const i = inventory.findIndex(x => x && x.name === q.item);
        return i === -1 ? 0 : inventory[i].count;
    }
    if (q.depth) return quest.deepest || 0;
    if (q.event) return (quest.events && quest.events[q.event]) || 0;
    return quest.kills;
}
function recordQuestEvent(name, amount = 1) {
    if (!quest.events) quest.events = {};
    quest.events[name] = (quest.events[name] || 0) + amount;
    const q = quest.active && quest.current;
    if (q && q.event === name && quest.events[name] < q.need)
        showMessage(`Quest: ${quest.events[name]}/${q.need} ${name === 'bank' ? 'coins deposited' : name}`);
}
function recordDungeonDepth(level) {
    if (level > (quest.deepest || 0)) quest.deepest = level;
    const q = quest.active && quest.current;
    if (q && q.depth && quest.deepest < q.need)
        showMessage(`Quest: reached dungeon Level ${quest.deepest}/${q.need}`);
}

function armorDefence() {
    return ['head', 'body', 'legs'].reduce((sum, slot) => sum + (equipment[slot] ? equipment[slot].defence : 0), 0);
}

function onKill(monster) {
    const info = MONSTERS[monster.kind];
    coins += Math.ceil((monster.coins || info.coins) * (perks.fortune ? 1.5 : 1));
    const dropName = monster.drop || info.drop;
    const dropCount = monster.dropCount || 1;
    addItemToInventory(dropName, dropCount);
    if (monster.boss) {
        const bonusName = monster.bonusDrop, bonusCount = monster.bonusDropCount || 1;
        if (bonusName) addItemToInventory(bonusName, bonusCount);
        coins += 100;
        showMessage(`You defeated the Skeleton King! +${dropCount} ${dropName}` +
            (bonusName ? ` and +${bonusCount} ${bonusName}` : '') + ', +100 coins' +
            (monster.finalBoss ? '. You beat the Final Boss — you win the game!' :
                '. A Cave hole opened in his room — click it to go deeper!'));
        if (monster.finalBoss) showEndingChoice();
    } else if (monster.hard) {
        showMessage(`+${dropCount} ${dropName} from the skeleton`);
    }
    const q = quest.active && quest.current;
    if (q && q.kill === monster.kind && quest.kills < q.need) {
        quest.kills++;
        showMessage(`Quest: ${quest.kills}/${q.need} ${monster.kind}`);
    }
}

// LPC sheets: 64x64 frames; each action has rows for up, left, down, right
const monsterSheets = { Orc: new Image(), Skeleton: new Image() };
monsterSheets.Orc.src = 'maleorcfullsheet.png';
monsterSheets.Skeleton.src = 'skeleton.png';

// Average movement over several frames so animations do not flicker
function trackMotion(s) {
    const jumpX = s.lastX === undefined ? 0 : s.x - s.lastX, jumpY = s.lastY === undefined ? 0 : s.y - s.lastY;
    s.lastX = s.x;
    s.lastY = s.y;
    s.vx = (s.vx || 0) * 0.85 + jumpX * 0.15;
    s.vy = (s.vy || 0) * 0.85 + jumpY * 0.15;
    const speed = Math.hypot(s.vx, s.vy);
    s.moving = s.moving ? speed > 0.04 : speed > 0.12;          // separate start and stop points
    s.running = s.running ? speed > 0.75 : speed > 0.95;
    return { dx: s.vx, dy: s.vy, moving: s.moving, running: s.moving && s.running };
}

// Only turn when the new direction is clearly stronger, so diagonals do not flip back and forth
function isSideways(s, dx, dy, sideRows) {
    const wasSideways = sideRows.includes(s.row);
    return Math.abs(dx) > Math.abs(dy) * (wasSideways ? 0.8 : 1.25);
}

function drawMonster(s, x, y) {
    const now = Date.now();
    const { dx, dy, moving } = trackMotion(s);

    const fighting = now - s.attackAt < 600;
    const fx = fighting ? playerX - s.x : dx, fy = fighting ? playerY - s.y : dy;
    if (!(fighting && s.syncedRow) && (fighting || moving))
        s.row = isSideways(s, fx, fy, [1, 3]) ? (fx > 0 ? 3 : 1) : (fy > 0 ? 2 : 0);
    const facing = s.row === undefined ? 2 : s.row;

    let row = 8 + facing, frame = 0;                       // standing
    if (s.hp <= 0) { row = 20; frame = Math.min(5, Math.floor((now - s.deadAt) / 130)); }
    else if (fighting) { row = 12 + facing; frame = Math.min(5, Math.floor((now - s.attackAt) / 100)); }
    else if (moving) frame = 1 + Math.floor(now / 100) % 8;   // walking

    const sheet = monsterSheets[s.kind];
    if (sheet.complete && sheet.naturalWidth) {
        const size = s.boss ? 208 : 96;
        ctx.drawImage(sheet, frame * 64, row * 64, 64, 64, x - size / 2, y - size * 0.875, size, size);
    } else {
        ctx.fillStyle = s.kind === 'Orc' ? '#3a8f3a' : '#e6e1cf';
        ctx.fillRect(x - 12, y - 50, 24, 56);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '11px sans-serif';
    ctx.fillText(s.boss ? 'Skeleton King' : s.kind, x - (s.boss ? 36 : 22), y - (s.boss ? 172 : 80));
}

function questMenu(title, options) {
    const menu = openMenu(title, options);
    delete menu.dataset.live;   // reading quests or the guide pauses the world
    return menu;
}

function questBoardOffers(inDungeon) {
    const key = inDungeon ? 'dungeonOffers' : 'offers';
    const list = quest[key];
    const valid = Array.isArray(list) && list.length && list.every(o => {
        if (!o || (quest.doneIds || []).includes(o.id)) return false;
        if (/^(d_)?generic_/.test(o.id)) return true;
        const t = QUEST_TEMPLATES.find(x => x.id === o.id);
        return t && questAvailable(t, inDungeon);
    });
    if (!valid) quest[key] = generateQuestOffers(inDungeon);
    return quest[key];
}

function claimQuest(q, inDungeon = false) {
    if (q.item) {
        const i = inventory.findIndex(x => x && x.name === q.item);
        if (i !== -1) {
            inventory[i].count -= q.need;
            if (inventory[i].count <= 0) inventory[i] = null;
        }
    }
    coins += q.reward;
    quest.completed = (quest.completed || 0) + 1;
    if (q.id && !quest.doneIds.includes(q.id)) quest.doneIds.push(q.id);
    // Reset the quest state and refresh both boards, without posting another board right away.
    quest.active = false;
    quest.current = null;
    quest.kills = 0;
    quest.events = {};
    refreshQuestBoards();
    closeMenu();
    showMessage(`Quest complete! +${q.reward} coins · boards refreshed`);
    saveProgress();
}

function openQuest(inDungeon = false) {
    const offers = questBoardOffers(inDungeon);
    const board = inDungeon ? 'Dungeon Bank' : 'Village Elder';
    const q = quest.active && quest.current;
    if (q) {
        const have = questProgress(q);
        const options = [];
        if (have >= q.need) options.push([`Claim reward (+${q.reward} coins)`, () => claimQuest(q, inDungeon)]);
        options.push(['Abandon this quest', () => {
            quest.active = false;
            quest.current = null;
            quest.kills = 0;
            quest.events = {};
            showMessage('Quest abandoned. Pick another from the board.');
            openQuest(inDungeon);
        }]);
        options.push(['Quest Guide / How to play', openQuestGuide]);
        return questMenu(`${board}: ${q.text}. Progress ${Math.min(have, q.need)}/${q.need}`, options);
    }
    const options = offers.map(offer => [
        `Accept: ${offer.text} (+${offer.reward} coins${offer.reqText ? ' · ' + offer.reqText : ''})`,
        () => {
            quest.active = true;
            quest.current = offer;
            quest.kills = 0;
            quest.events = {};
            closeMenu();
            showMessage(`Quest accepted: ${offer.text}`);
        }
    ]);
    options.push(['Quest Guide / How to play', openQuestGuide]);
    questMenu(`${board}: pick 1 of ${offers.length} quest${offers.length === 1 ? '' : 's'} ` +
        `(Lv ${playerLevel()} · harder quests unlock with level & stats)`, options);
}

// Persistent how-to-play handbook: everything a new or returning player needs in one place.
function openQuestGuide() {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    menu.style.cssText = 'position:absolute;left:180px;top:60px;width:400px;max-height:500px;overflow:auto;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:12px;z-index:9999;font-size:12px;line-height:1.45;';
    menu.innerHTML =
        `<h3 style="color:#e89a3c;margin:0 0 4px;font-size:15px;">Emberhold Quest Guide</h3>` +
        `<div style="color:#9d896c;border-bottom:1px solid #6a4e28;padding-bottom:6px;margin-bottom:8px;">` +
        `Lv ${playerLevel()} · ${quest.completed || 0} quests done · deepest dungeon L${quest.deepest || 0}</div>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">First quest:</b> Go to the Village Elder ` +
        `(purple tent just south of the town square) and pick 1 of 3 quests. Bring back what it asks for, ` +
        `then claim your coins. Completed quests never appear again — finishing one or leveling up ` +
        `resets the quest and posts a fresh, harder board.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Two quest boards:</b> The Village Elder posts starter ` +
        `and field quests. The Bank inside a dungeon posts the <b>hard dungeon quests</b> (Skeletons, Mithril Ore, ` +
        `Skeleton King / depth) — they unlock with your level, attributes and dungeon depth. You can abandon a ` +
        `quest at any time to pick another.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Gathering:</b> Click trees in the woods for Logs — ` +
        `after each tree, you automatically walk to the next adjacent tree and chop it too, one at a time. ` +
        `Click ore rocks in the Copper Halls near town (Copper Ore), the Iron Keeps further out (Iron Ore), ` +
        `and deeper dungeons (Mithril Ore). Click the water along the coast to catch Raw Fish.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Cooking &amp; food:</b> At the Chef's House, cook ` +
        `Raw Fish — it finishes over time and gets faster as your Cooking level rises. Eat Cooked Fish or Bread ` +
        `to restore HP.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Forge &amp; gear:</b> At the Forge, draw and classify ` +
        `your own weapon or armor. Paint a weapon with 3+ Mithril Ore (or craft a Wand) to cast ranged magic balls ` +
        `using MP. Weapons wear down with use; armor only wears when an enemy hits you. A Repair Kit fixes both.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Bank &amp; safety:</b> The town Bank stores items ` +
        `and coins. Buy a Save Stone at the Shop to protect your whole inventory if you die. Dungeon Banks also ` +
        `store your gear and set your respawn checkpoint inside the dungeon.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Shop &amp; leveling:</b> The Shop sells Bread, ` +
        `potions (including a Defence Potion for +10 defence), and Save Stones, and buys your loot. ` +
        `Use the <b>Level Up</b> button to spend coins on attributes ` +
        `(Vitality, Endurance, Strength, Dexterity, Intelligence, Faith); <b>Perks</b> unlocks skill-tree bonuses.</p>` +
        `<p style="margin:6px 0;"><b style="color:#ffcf76;">Dungeons (hard content):</b> Enter the dungeon ` +
        `buildings out in the wilds. Fight through the maze and beat its Skeleton King to unlock the Cave hole ` +
        `in the boss room, then click it to descend. There are 500 levels; deeper floors hit harder and drop ` +
        `richer loot. Hard quests are waiting on the Bank inside the dungeon.</p>`;
    const btn = (label, action) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'display:block;width:100%;margin:6px 0 0;text-align:left;font-size:11px;';
        b.onclick = action;
        menu.appendChild(b);
    };
    btn('Back to quests', () => openQuest(!!builtDungeon));
    btn('Close', closeMenu);
    document.getElementById('gameScreen').appendChild(menu);
}

// Settings: mute music, adjust music volume, and jump to the quest guide.
function openSettings() {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    menu.style.cssText = 'position:absolute;left:290px;top:80px;width:300px;max-height:400px;overflow:auto;box-sizing:border-box;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:10px;z-index:9999;font-size:11px;line-height:1.45;';
    const heading = document.createElement('h3');
    heading.textContent = 'Settings';
    heading.style.cssText = 'color:#e89a3c;margin:0 0 8px;border-bottom:1px solid #6a4e28;padding-bottom:6px;font-size:15px;';
    menu.appendChild(heading);

    const btn = (label, action) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'display:block;width:100%;margin:6px 0 0;text-align:left;font-size:11px;';
        b.onclick = action;
        menu.appendChild(b);
        return b;
    };
    const muteBtn = btn(`Music: ${(musicMuted || musicVolume <= 0) ? 'Muted' : 'On'}`, () => {
        toggleMusic();
        openSettings();
    });

    const volRow = document.createElement('div');
    volRow.style.cssText = 'margin:10px 0 4px;';
    const volLabel = document.createElement('label');
    volLabel.textContent = `Music volume: ${Math.round(musicVolume * 100)}%`;
    volLabel.style.cssText = 'display:block;margin-bottom:5px;color:#ffcf76;';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.value = String(Math.round(musicVolume * 100));
    slider.style.cssText = 'display:block;box-sizing:border-box;width:100%;height:16px;padding:0;margin:0;accent-color:#e89a3c;cursor:pointer;';
    slider.oninput = () => {
        const v = Number(slider.value) / 100;
        if (v > 0 && musicMuted) {
            musicMuted = false;
            try { localStorage.setItem('mmo_music_muted', '0'); } catch (e) {}
        }
        setMusicVolume(v);
        volLabel.textContent = `Music volume: ${slider.value}%`;
        muteBtn.textContent = `Music: ${(musicMuted || musicVolume <= 0) ? 'Muted' : 'On'}`;
    };
    volRow.appendChild(volLabel);
    volRow.appendChild(slider);
    menu.appendChild(volRow);

    btn('Quest Guide / How to play', openQuestGuide);
    btn('Close', closeMenu);
    document.getElementById('gameScreen').appendChild(menu);
}

// ---------- Slime animations (64x64 frames; sheet rows: down, up, left, right) ----------
const SLIME_ANIMS = { Idle: 6, Walk: 8, Run: 8, Attack: 10, Hurt: 5, Death: 10 };
const slimeSheets = {};
for (const name in SLIME_ANIMS) {
    slimeSheets[name] = new Image();
    slimeSheets[name].src = `Slime1_${name}_full.png`;
}

function drawSlime(s, x, y) {
    const now = Date.now();
    const { dx, dy, moving, running } = trackMotion(s);

    // face the way it is moving, or face you while fighting
    const fighting = now - s.attackAt < 700;
    const fx = fighting ? playerX - s.x : dx, fy = fighting ? playerY - s.y : dy;
    if (!(fighting && s.syncedRow) && (fighting || moving))
        s.row = isSideways(s, fx, fy, [2, 3]) ? (fx > 0 ? 3 : 2) : (fy > 0 ? 0 : 1);

    let name = running ? 'Run' : moving ? 'Walk' : 'Idle';
    let start = 0, length = SLIME_ANIMS[name] * 100;
    if (s.hp <= 0) { name = 'Death'; start = s.deadAt; length = 900; }
    else if (fighting) { name = 'Attack'; start = s.attackAt; length = 700; }
    else if (now - s.hurtAt < 300) { name = 'Hurt'; start = s.hurtAt; length = 300; }

    const sheet = slimeSheets[name], count = SLIME_ANIMS[name];
    if (!sheet.complete || !sheet.naturalWidth) {   // picture missing: plain circle
        ctx.fillStyle = '#22cc44';
        ctx.beginPath(); ctx.arc(x, y - 16, 18, 0, Math.PI * 2); ctx.fill();
        return;
    }
    let frame = Math.floor((now - start) / (length / count));
    frame = s.hp <= 0 ? Math.min(frame, count - 1) : frame % count;
    ctx.drawImage(sheet, frame * 64, (s.row || 0) * 64, 64, 64, x - 64, y - 80, 128, 128);
}


// ---------- The sea ----------
let fishingSpot = false;

function updateFishing() {
    // still walking, or not fishing
    if (!fishingSpot || Math.hypot(targetX - playerX, targetY - playerY) > moveSpeed) return;
    const sides = [[0, 1, 0], [-1, 0, 1], [1, 0, 2], [0, -1, 3]];   // x, y, facing
    const water = sides.find(([x, y]) => isWater(playerX + x * 80, playerY + y * 80));
    if (!water) { fishingSpot = false; return; }
    currentDirection = water[2];
    showMessage('Fishing...');
    if (++fishTimer < Math.max(50, 150 - levelOf('fishing') * 2) * (perks.angler ? 0.7 : 1)) return;
    fishTimer = 0;
    if (!addItemToInventory('Raw Fish', 1)) {
        fishingSpot = false;
        return showMessage('Your inventory is full');
    }
    gainXp('fishing', 20);
    showMessage('You caught a fish');
}

function keepSlimesAshore() {
    for (const s of getActiveSlimes()) {
        if (!isWater(s.x, s.y)) { s.safeX = s.x; s.safeY = s.y; }
        else if (s.safeX !== undefined) {
            s.x = s.safeX;
            s.y = s.safeY;
            s.targetOffsetX = -(s.targetOffsetX || 0);
            s.targetOffsetY = -(s.targetOffsetY || 0);
        }
    }
}

// ---------- Day and night, glow, XP drops, click marker and running ----------
const DAY_LENGTH = 8 * 60 * 1000;   // one full day and night, in milliseconds
const WALK_SPEED = 3.5, RUN_SPEED = 6;
const xpDrops = [];
const nightCanvas = document.createElement('canvas');
nightCanvas.width = 800;
nightCanvas.height = 600;
let running = false, clickMark = null, view = { x: 0, y: 0 }, runButton = null;

// 0 in daylight, up to 0.7 at midnight. Uses the clock, so all players match.
function darkness() {
    const wave = -Math.cos((Date.now() % DAY_LENGTH) / DAY_LENGTH * Math.PI * 2);
    return Math.max(0, Math.min(1, wave * 1.2 + 0.2)) * 0.7;
}

function light(context, x, y, radius, inner, outer) {
    const g = context.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    context.fillStyle = g;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function drawNight(cameraX, cameraY) {
    const dark = builtDungeon || builtCave ? 0.75 : darkness();
    if (dark <= 0) return;
    const night = nightCanvas.getContext('2d');
    night.globalCompositeOperation = 'source-over';
    night.clearRect(0, 0, 800, 600);
    night.fillStyle = `rgba(8, 12, 45, ${dark})`;
    night.fillRect(0, 0, 800, 600);
    // cut holes in the shadow around players and the Chef's House
    night.globalCompositeOperation = 'destination-out';
    const lamps = [{ x: playerX, y: playerY - 24, r: 170 }];
    if (typeof others !== 'undefined') for (const p of others.values()) lamps.push({ x: p.x, y: p.y - 24, r: 130 });
    for (const st of STATIONS) if (st.type === 'fire') lamps.push({ x: st.x, y: st.y - 20, r: 230 });
    if (builtDungeon && typeof dungeonTorches === 'function') lamps.push(...dungeonTorches(cameraX, cameraY));
    for (const l of lamps) light(night, l.x - cameraX, l.y - cameraY, l.r, 'rgba(0,0,0,0.95)', 'rgba(0,0,0,0)');
    ctx.drawImage(nightCanvas, 0, 0);
    // soft golden glow on your character
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    light(ctx, playerX - cameraX, playerY - 24 - cameraY, 60, `rgba(255, 210, 120, ${dark * 0.4})`, 'rgba(255, 210, 120, 0)');
    ctx.restore();
}

function drawWorldEffects(cameraX, cameraY) {
    if (!runButton) addControls();
    view = { x: cameraX, y: cameraY };
    updateRunning();
    drawNight(cameraX, cameraY);
    drawBolts(cameraX, cameraY);

    // yellow X where you clicked
    if (clickMark && Date.now() - clickMark.born < 600) {
        const x = clickMark.x - cameraX, y = clickMark.y - cameraY;
        ctx.strokeStyle = '#ffee00';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
        ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
        ctx.stroke();
    }

    // XP floats up and fades
    while (xpDrops.length && Date.now() - xpDrops[0].born > 1500) xpDrops.shift();
    ctx.font = 'bold 14px sans-serif';
    for (const drop of xpDrops) {
        const age = (Date.now() - drop.born) / 1500;
        ctx.fillStyle = `rgba(255, 255, 140, ${1 - age})`;
        ctx.fillText(drop.text, 660, 130 - age * 60);
    }
}

function updateRunning() {
    const moving = Math.hypot(targetX - playerX, targetY - playerY) > moveSpeed;
    const sp = window.gameStats[1], mp = window.gameStats[2];
    if (running && moving) sp.current = Math.max(0, sp.current - (perks.marathon ? 0.07 : 0.15));
    else sp.current = Math.min(sp.max, sp.current + (perks.tireless ? 0.16 : 0.08));
    mp.current = Math.min(mp.max, mp.current + (perks.flow ? 0.1 : 0.05));
    if (sp.current < 1) running = false;
    moveSpeed = (running ? RUN_SPEED : WALK_SPEED) * (perks.swift ? 1.15 : 1)
        * (1 + Math.min(0.3, (attributes.dexterity - 10) * 0.005)) * (boosted('speed') ? 1.25 : 1);
    runButton.textContent = `Run: ${running ? 'On' : 'Off'}`;
}

function addControls() {
    addSkillButtons();
    runButton = document.createElement('button');
    runButton.style.cssText = 'position:absolute;left:8px;top:8px;margin:0;padding:8px 12px;';
    runButton.onclick = () => { running = !running && window.gameStats[1].current > 5; };
    document.getElementById('gameScreen').appendChild(runButton);
    canvas.addEventListener('click', (e) => {
        const p = mousePos(e);
        if (p.x < 800) clickMark = { x: p.x + view.x, y: p.y + view.y, born: Date.now() };
    });
}

// ---------- Melee hits and wand magic ----------
const SP_PER_HIT = 6, MP_PER_CAST = 10, WAND_RANGE = 220;
const bolts = [];   // magic projectiles are drawn procedurally in drawBolts()

function hitMonster(s, damage, skill) {
    s.hp -= damage;
    s.hurtAt = Date.now();
    s.lastHitByMe = true;
    s.lastHitAt = Date.now();
    splat = { slime: s, damage, until: Date.now() + 500 };
    gainXp(skill, 10);
    if (s.hp <= 0) {
        s.deadAt = Date.now();
        if (!s.rewarded) { s.rewarded = true; onKill(s); }
        if (targetSlime === s) targetSlime = null;
    }
    if (sendWorldHit && s.id) sendWorldHit(s.id, damage);
}

function updateBolts() {
    for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i], t = b.target;
        const dx = t.x - b.x, dy = t.y - 16 - b.y, dist = Math.hypot(dx, dy);
        if (t.hp <= 0 || dist <= 12) {
            bolts.splice(i, 1);
            if (t.hp > 0) hitMonster(t, b.damage, 'magic');
            continue;
        }
        b.angle = Math.atan2(dy, dx);
        b.x += dx / dist * 9;
        b.y += dy / dist * 9;
    }
}

// Glowing animated magic ball with a motion trail and sparks (no external sprite needed).
function drawBolts(cameraX, cameraY) {
    const now = Date.now();
    for (const b of bolts) {
        const x = b.x - cameraX, y = b.y - cameraY;
        const r = 10 + Math.sin(now / 90) * 1.6;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.angle + Math.PI);   // +X points behind the ball
        const trail = ctx.createLinearGradient(0, 0, 48, 0);
        trail.addColorStop(0, 'rgba(90,240,255,.55)');
        trail.addColorStop(0.5, 'rgba(60,160,255,.22)');
        trail.addColorStop(1, 'rgba(40,100,255,0)');
        ctx.fillStyle = trail;
        ctx.beginPath();
        ctx.moveTo(-4, -r * 0.75);
        ctx.quadraticCurveTo(24, -r * 0.45, 48, 0);
        ctx.quadraticCurveTo(24, r * 0.45, -4, r * 0.75);
        ctx.closePath();
        ctx.fill();
        for (let i = 0; i < 3; i++) {
            const t = (now / 180 + i / 3) % 1;
            const sx = 8 + t * 40, sy = Math.sin(now / 70 + i * 2) * (3 + t * 7);
            ctx.fillStyle = `rgba(180,250,255,${(1 - t) * 0.8})`;
            ctx.beginPath(); ctx.arc(sx, sy, 1.6 + (1 - t) * 1.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();

        const halo = ctx.createRadialGradient(x, y, 2, x, y, r * 2.4);
        halo.addColorStop(0, 'rgba(160,255,255,.75)');
        halo.addColorStop(0.35, 'rgba(60,200,255,.32)');
        halo.addColorStop(1, 'rgba(30,110,255,0)');
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#5ee8ff';
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#dffcff';
        ctx.beginPath(); ctx.arc(x - 2, y - 2, r * 0.55, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(180,245,255,.75)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, y, r * 1.4, r * 0.5, now / 140, 0, Math.PI * 2); ctx.stroke();
    }
}

// ---------- Buildings spread over the world, each a settled dungeon you can walk into ----------
const DUNGEON_STEP = 2200;
const DUNGEON_ORIGIN_X = 200192, DUNGEON_ORIGIN_Y = 2048;   // multiples of 128 so tiles line up
const MAX_DUNGEON_LEVEL = 500;
let dungeonsCache = { seed: null, list: [] };
let builtDungeon = null;
let dungeonLevel = 1;
let dungeonReturn = { x: 12000, y: 12000 };

function getDungeons() {
    if (!mapData) return [];
    if (dungeonsCache.seed === worldSeed && dungeonsCache.list.length) return dungeonsCache.list;
    const list = [];
    for (let gx = 0; gx <= 12; gx++) for (let gy = 0; gy <= 12; gy++) {
        const id = `b:${gx},${gy}`;
        const next = makeRand(hashString('building:' + id + ':' + worldSeed));
        const x = 1600 + gx * DUNGEON_STEP + (next() - 0.5) * 700;
        const y = 1600 + gy * DUNGEON_STEP + (next() - 0.5) * 700;
        if (Math.hypot(x - 12000, y - 12000) < 2400) continue;
        if (getTerrainTypeFromBlueprint(x, y) !== 'grass' || getTerrainTypeFromBlueprint(x, y + 70) !== 'grass') continue;
        if (STATIONS.some(st => Math.hypot(x - st.x, y - st.y) < 900)) continue;
        if (list.some(d => Math.hypot(x - d.x, y - d.y) < 1500)) continue;
        const dist = Math.hypot(x - 12000, y - 12000);
        const ore = dist < 5500 ? 'Copper Ore' : dist < 11000 ? 'Iron Ore' : 'Mithril Ore';
        const variant = Math.floor(next() * 6);
        list.push({
            id, x, y, ore, variant, wallMat: variant % 3, floorMat: variant % 3,
            name: 'Dungeon ' + (list.length + 1)
        });
    }
    dungeonsCache = { seed: worldSeed, list };
    return list;
}

function nearDungeonEntrance(x, y) {
    return getDungeons().some(d => Math.hypot(x - d.x, y - d.y) < 240);
}

// Isometric floor grid: cell (gx, gy) has centre origin + ((gx - gy) * 128, (gx + gy) * 64)
function dungeonTileCenter(d, gx, gy) {
    return { x: d.origin.x + (gx - gy) * 128, y: d.origin.y + (gx + gy) * 64 };
}
function dungeonCellAt(d, worldX, worldY, strict) {
    const u = (worldX - d.origin.x) / 128, v = (worldY - d.origin.y) / 64;
    const fgx = (u + v) / 2, fgy = (v - u) / 2;
    const gx = Math.round(fgx), gy = Math.round(fgy);
    if (strict && (Math.abs(fgx - gx) > 0.02 || Math.abs(fgy - gy) > 0.02)) return null;
    return { gx, gy };
}
function dungeonContains(d, x, y) {
    return Math.abs(x - d.origin.x) < 4600 && y > d.origin.y - 2600 && y < d.origin.y + 4600;
}
function dungeonGround(d, x, y) {
    const cell = dungeonCellAt(d, x, y, false);
    return cell && d.floor.has(cell.gx + ',' + cell.gy) ? 'dungeonfloor' : 'void';
}

// Rooms and corridors are generated from the world seed, so everyone who enters the same
// building walks through the same rooms, ore veins and skeletons.
function buildDungeon(d, level = 1) {
    level = Math.max(1, Math.min(MAX_DUNGEON_LEVEL, level));
    const next = makeRand(hashString('dungeon:' + d.id + ':L' + level + ':' + worldSeed));
    const rand = (a, b) => a + next() * (b - a);
    const ri = (a, b) => Math.floor(rand(a, b + 1));
    const floor = new Set();
    const rooms = [];
    const addCell = (gx, gy) => floor.add(gx + ',' + gy);
    const carveRect = (x0, y0, w, h) => {
        for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + h; y++) addCell(x, y);
    };
    const carveLine = (a, b) => {
        let x = a.x, y = a.y;
        addCell(x, y);
        while (x !== b.x || y !== b.y) {
            if (x !== b.x && (y === b.y || next() < 0.5)) x += Math.sign(b.x - x);
            else y += Math.sign(b.y - y);
            addCell(x, y);
        }
    };

    // ---- a big maze on a grid: passages between every other tile, start hall at one end ----
    const R = 16;                       // tiles run from -R to R
    const spawnCell = { gx: -R + 2, gy: -R + 2 };
    const bossCell = { gx: R - 1, gy: R - 1 };
    const stack = [[spawnCell.gx, spawnCell.gy]], visited = new Set([spawnCell.gx + ',' + spawnCell.gy]);
    addCell(spawnCell.gx, spawnCell.gy);
    while (stack.length) {
        const [x, y] = stack[stack.length - 1];
        const open = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => [x + a, y + b])
            .filter(([a, b]) => Math.abs(a) <= R && Math.abs(b) <= R && !visited.has(a + ',' + b));
        if (!open.length) { stack.pop(); continue; }
        const [a, b] = open[Math.floor(next() * open.length)];
        visited.add(a + ',' + b);
        addCell((x + a) / 2, (y + b) / 2);
        addCell(a, b);
        stack.push([a, b]);
    }
    // knock through a few walls so there is more than one way round
    for (let x = -R + 1; x < R; x++) for (let y = -R + 1; y < R; y++) if (((x + y) & 1) && next() < 0.06) addCell(x, y);
    const hall = (x0, y0, start) => {
        carveRect(x0, y0, 3, 3);
        rooms.push({ x0, y0, w: 3, h: 3, cx: x0 + 1, cy: y0 + 1, start });
    };
    hall(-R + 1, -R + 1, true);
    for (const [x0, y0] of [[-R, -2], [-2, -R], [R - 2, -R], [-R, R - 2],
                            [-8, -8], [8, -8], [-8, 8], [8, 8], [R - 2, R - 2]]) hall(x0, y0, false);

    // Every building and every level gets its own far-away grid.
    const dIndex = getDungeons().findIndex(x => x.id === d.id);
    const slot = dIndex < 0 ? hashString(d.id) % 100 : dIndex;
    const origin = {
        x: DUNGEON_ORIGIN_X + (slot % 10) * 8192,
        y: DUNGEON_ORIGIN_Y + (level - 1) * 16384 + Math.floor(slot / 10) * 8192
    };
    const worldOf = (gx, gy) => dungeonTileCenter({ origin }, gx, gy);
    const spots = [], monsters = [];
    // every passage tile away from the entrance and the boss's lair, in a random order
    const far = [...floor].map(k => k.split(',').map(Number))
        .filter(([x, y]) => Math.abs(x - spawnCell.gx) + Math.abs(y - spawnCell.gy) >= 5
            && Math.abs(x - bossCell.gx) + Math.abs(y - bossCell.gy) >= 4)
        .map(cell => [next(), cell]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
    const taken = [];
    const pick = (count, apart) => far.filter(([x, y]) => {
        if (count <= 0 || taken.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < apart)) return false;
        taken.push([x, y]);
        count--;
        return true;
    });
    // The deeper you go, the tougher and richer the skeletons get.
    const depth = (level - 1) / (MAX_DUNGEON_LEVEL - 1);
    const reach = Math.min(1, Math.max(0, (Math.hypot(d.x - 12000, d.y - 12000) - 2400) / 18000));
    const skelHp = Math.round(220 + depth * 22000 + reach * 180);
    const skelDamage = Math.round(18 + depth * 400 + reach * 8);
    const skelOre = 2 + Math.round(depth * 35 + reach * 2);
    const skelCoins = Math.round(8 + depth * 200);
    const bossHp = Math.round(1100 + depth * 85000 + reach * 900);
    const bossDamage = Math.round(32 + depth * 650 + reach * 12);
    const suffix = `L${level}:`;
    pick(Math.min(60, 24 + Math.floor(level / 10) * 2), 3).forEach(([gx, gy], i) => {
        const p = worldOf(gx, gy);
        monsters.push({
            id: `dm3:${suffix}${d.id}:${i}`, dungeonMonster: true, caveMonster: true, hard: true,
            level, kind: 'Skeleton', x: p.x, y: p.y, home: { x: p.x, y: p.y },
            hp: skelHp, maxHp: skelHp, damage: skelDamage, coins: skelCoins,
            drop: d.ore, dropCount: skelOre,
            moveTimer: 0, targetOffsetX: 0, targetOffsetY: 0
        });
    });
    const lair = worldOf(bossCell.gx, bossCell.gy);
    monsters.push({
        id: `king:${suffix}${d.id}`, dungeonMonster: true, caveMonster: true, hard: true, boss: true,
        finalBoss: level === MAX_DUNGEON_LEVEL,
        level, kind: 'Skeleton', x: lair.x, y: lair.y, home: { x: lair.x, y: lair.y },
        hp: bossHp, maxHp: bossHp, damage: bossDamage, coins: skelCoins * 8,
        drop: 'Mithril Ore', dropCount: 6 + Math.round(depth * 60 + reach * 2),
        bonusDrop: d.ore, bonusDropCount: 12 + Math.round(depth * 100 + reach * 4),
        moveTimer: 0, targetOffsetX: 0, targetOffsetY: 0
    });
    // Every level has an exit door in a real back wall. On the first level it sits right
    // where you came in; deeper down it is hidden farther into the maze.
    const spawn = worldOf(spawnCell.gx, spawnCell.gy);
    const wallCandidates = [];
    for (const key of floor) {
        const [gx, gy] = key.split(',').map(Number);
        for (const col of [0, 1]) {
            const nx = gx - (col === 0 ? 1 : 0), ny = gy - (col === 1 ? 1 : 0);
            if (!floor.has(nx + ',' + ny)) {
                const c = worldOf(gx, gy);
                const wx = (col === 0 ? c.x - 128 : c.x) + 64, wy = c.y - 32;
                wallCandidates.push({ gx, gy, col, sx: wx, sy: wy,
                    dist: Math.abs(gx - spawnCell.gx) + Math.abs(gy - spawnCell.gy),
                    near: Math.hypot(wx - spawn.x, wy - spawn.y) });
            }
        }
    }
    wallCandidates.sort((a, b) => a.dist - b.dist || a.col - b.col || a.gx - b.gx || a.gy - b.gy);
    let exitWall;
    if (level === 1) {
        exitWall = wallCandidates.slice().sort((a, b) => a.near - b.near)[0]
            || { gx: spawnCell.gx, gy: spawnCell.gy, col: 0 };
    } else {
        const deep = Math.min(1, 0.12 + (level - 1) * 0.009);
        const farWalls = wallCandidates.filter(w => w.dist >= 8);
        const pool = farWalls.length ? farWalls : wallCandidates;
        const lo = Math.floor(pool.length * Math.max(0, deep - 0.18));
        const hi = Math.max(lo + 1, Math.floor(pool.length * deep));
        exitWall = pool[lo + Math.floor(next() * (hi - lo))] || pool[pool.length - 1];
    }
    const c = worldOf(exitWall.gx, exitWall.gy);
    const wallX = exitWall.col === 0 ? c.x - 128 : c.x;
    const wallY = c.y - 128;
    // Bank kiosk in the start hall: store items/coins and set your death respawn point.
    const vault = worldOf(spawnCell.gx, spawnCell.gy - 1);
    spots.push({
        id: `ds:${suffix}${d.id}:bank`, x: vault.x, y: vault.y,
        ore: d.ore, respawn: 0, inside: true, bank: true
    });
    // No mineable ore veins in dungeons: skeletons drop the ore instead.
    spots.push({
        id: `ds:${suffix}${d.id}:exit`, x: wallX + 64, y: wallY + 96,
        wallX, wallY, wallCol: exitWall.col,
        ore: d.ore, respawn: 0, inside: true, exit: true
    });
    // The Cave.png hole opens in the boss's room once the Skeleton King is defeated.
    if (level < MAX_DUNGEON_LEVEL) {
        spots.push({
            id: `ds:${suffix}${d.id}:down`, x: lair.x, y: lair.y,
            ore: d.ore, respawn: 0, inside: true, descend: true,
            bossId: `king:${suffix}${d.id}`, level: level + 1
        });
    }

    restoreSharedState(spots, monsters);
    builtDungeon = Object.assign({}, d, { id: d.id + ':L' + level, baseId: d.id, level, origin, spawn,
        floor, rooms, spots, monsters });
    return builtDungeon;
}

// The hole to the next level only exists while the level's Skeleton King is dead.
function descendUnlocked(spot) {
    if (!builtDungeon || !spot || !spot.descend) return false;
    const boss = builtDungeon.monsters.find(m => m.boss && m.id === spot.bossId);
    return !!boss && boss.hp <= 0;
}

function teleport(x, y) {
    if (builtDungeon && !dungeonContains(builtDungeon, x, y)) builtDungeon = null;
    if (builtCave && !inCaveArea(x, y)) builtCave = null;
    route.key = '';
    playerX = targetX = x;
    playerY = targetY = y;
    targetRock = targetSlime = targetTree = targetStation = targetDungeon = null;
    treeChainActive = false;
}

// Clicking a building walks you to its door and takes you inside level 1 of its dungeon.
function enterDungeon(d) {
    dungeonLevel = 1;
    const inside = buildDungeon(d, dungeonLevel);
    dungeonReturn = { x: d.x, y: d.y + 70 };
    teleport(inside.spawn.x, inside.spawn.y);
    showMessage(`You entered the ${d.name}. The Exit is near where you came in; defeat the Skeleton King to open the Cave hole down!`);
    recordDungeonDepth(dungeonLevel);
}

function currentDungeonBase() {
    if (!builtDungeon) return null;
    if (builtDungeon.baseId) {
        return { id: builtDungeon.baseId, x: dungeonReturn.x, y: dungeonReturn.y - 70,
            ore: builtDungeon.ore, name: builtDungeon.name, variant: builtDungeon.variant,
            floorMat: builtDungeon.floorMat, wallMat: builtDungeon.wallMat };
    }
    return builtDungeon;
}

function descendDungeon() {
    const hole = builtDungeon && builtDungeon.spots.find(s => s.descend);
    if (!hole || !descendUnlocked(hole) || dungeonLevel >= MAX_DUNGEON_LEVEL) return;
    const base = currentDungeonBase();
    dungeonLevel++;
    const inside = buildDungeon(base, dungeonLevel);
    teleport(inside.spawn.x, inside.spawn.y);
    showMessage(`You descend deeper into the ${builtDungeon.name}. The skeletons grow stronger, and the Exit is harder to find!`);
    recordDungeonDepth(dungeonLevel);
}

function leaveDungeon() {
    if (dungeonLevel > 1) {
        dungeonLevel--;
        const inside = buildDungeon(currentDungeonBase(), dungeonLevel);
        teleport(inside.spawn.x, inside.spawn.y);
        showMessage('You climb back up a level');
        return;
    }
    teleport(dungeonReturn.x, dungeonReturn.y);
    builtDungeon = null;
    showMessage('You left the dungeon');
}

// ---------- Weapon wear and bare hands ----------
const SP_PER_WORK = 8;          // chopping a tree or mining one ore
const SAFE_HAND_USES = 5;       // bare-handed actions before your hands start to hurt
const HAND_DAMAGE = 3, HAND_REST = 10000;   // HP lost per action; milliseconds of rest to recover
let handUses = 0, lastHandUse = 0;

// Weapon HP if it were painted entirely with one material
const MATERIAL_DURABILITY = { 'Logs': 20, 'Copper Ore': 80, 'Iron Ore': 140, 'Mithril Ore': 220 };

// A mix gets the average, by how many squares of each you painted
function durabilityFromMaterials(byMaterial) {
    let squares = 0, total = 0;
    for (const [material, count] of Object.entries(byMaterial)) {
        squares += count;
        total += count * (MATERIAL_DURABILITY[material] || MATERIAL_DURABILITY.Logs);
    }
    const bonus = (1 + levelOf('smithing') * 0.01) * (perks.smith ? 1.5 : 1);
    return Math.round((squares ? total / squares : MATERIAL_DURABILITY.Logs) * bonus);
}

// Weapons made before this update go by the metal in their name
const maxDurability = (weapon) => weapon.maxDurability || MATERIAL_DURABILITY[
    ['Copper', 'Iron', 'Mithril'].map(m => `${m} Ore`).find(m => weapon.name.startsWith(m.split(' ')[0])) || 'Logs'];
const durabilityOf = (weapon) => Math.min(maxDurability(weapon), weapon.durability ?? Infinity);

// Armor only weakens when you are attacked, never from chopping, mining, fishing or crafting.
const armorMaxDurability = (piece) => piece.maxDurability ||
    maxDurability({ name: piece.name });
const armorDurabilityOf = (piece) => Math.min(armorMaxDurability(piece), piece.durability ?? Infinity);

function wearArmor() {
    for (const slot of ['head', 'body', 'legs']) {
        const piece = equipment[slot];
        if (!piece) continue;
        piece.durability = armorDurabilityOf(piece) - 1;
        if (piece.durability <= 0) {
            equipment[slot] = null;
            showMessage(`Your ${piece.name} broke!`);
        }
    }
}

function hasStamina() {
    const sp = window.gameStats[1];
    if (sp.current < SP_PER_WORK) {
        showMessage('Too tired. Rest to get your stamina back.');
        return false;
    }
    return true;
}

// Called once for every chop, ore mined or attack
function wearTool(alreadyPaid) {
    const weapon = equipment.weapon;
    // attacks already paid their own SP or MP
    if (!alreadyPaid) window.gameStats[1].current -= SP_PER_WORK;
    if (perks.careful && Math.random() < 0.5) return;
    if (weapon) {
        weapon.durability = durabilityOf(weapon) - 1;
        if (weapon.durability <= 0) {
            equipment.weapon = null;
            showMessage(`Your ${weapon.name} broke!`);
        }
        return;
    }
    if (Date.now() - lastHandUse > HAND_REST) handUses = 0;
    lastHandUse = Date.now();
    if (++handUses <= SAFE_HAND_USES * (perks.ironhands ? 2 : 1)) return;
    const hp = window.gameStats[0];
    hp.current = Math.max(1, hp.current - HAND_DAMAGE);
    showMessage('Your hands are getting hurt! Get a weapon or rest.');
}

function drawDurability() {
    const bars = [
        [equipment.weapon, 820, 226, durabilityOf, maxDurability],
        [equipment.head, 820, 185, armorDurabilityOf, armorMaxDurability],
        [equipment.body, 945, 185, armorDurabilityOf, armorMaxDurability],
        [equipment.legs, 945, 226, armorDurabilityOf, armorMaxDurability]
    ];
    for (const [gear, x, y, getDur, getMax] of bars) {
        if (!gear) continue;
        const part = Math.max(0, Math.min(1, getDur(gear) / getMax(gear)));
        ctx.fillStyle = '#400';
        ctx.fillRect(x, y, 34, 3);
        ctx.fillStyle = part > 0.3 ? '#3c3' : '#e33';
        ctx.fillRect(x, y, 34 * part, 3);
    }
}


// Dying loses your backpack and coins, unless a Save Stone kept your inventory.
// Worn armor, your weapon, the bank and attributes are safe; a dungeon bank
// sets your respawn point inside the dungeon instead of in town.
function die(reason) {
    const [hp, sp, mp] = window.gameStats;
    const cp = checkpoint;
    const backup = hasSaveStone() ? savedInventory : null;
    hp.current = hp.max;
    sp.current = sp.max;
    mp.current = mp.max;
    inventory.fill(null);
    coins = perks.laststand ? Math.floor(coins / 2) : 0;
    bolts.length = 0;
    fishingSpot = false;
    dungeonLevel = cp ? cp.level : 1;
    closeMenu();
    let wokeAtBank = false;
    if (cp) {
        const base = getDungeons().find(d => d.id === cp.baseId);
        if (base) {
            dungeonReturn = Object.assign({}, cp.returnPos || { x: base.x, y: base.y + 70 });
            const inside = buildDungeon(base, cp.level);
            teleport(inside.spawn.x, inside.spawn.y);
            wokeAtBank = true;
        }
    }
    if (!wokeAtBank) teleport(12000, 12000);
    if (backup) {
        try { inventory = JSON.parse(backup, reviveItem); } catch (e) { console.error(e); }
    }
    saveProgress();
    showMessage(`${reason} ${wokeAtBank ? 'You awoke at the dungeon bank.' : 'You returned to the safe town.'}` +
        (backup ? ' Your Save Stone kept all your items!' : ' You lost your backpack and coins.'));
}

function useDungeonBank() {
    if (!builtDungeon) return;
    checkpoint = {
        baseId: builtDungeon.baseId || builtDungeon.id,
        level: dungeonLevel,
        returnPos: Object.assign({}, dungeonReturn)
    };
    updateSavedInventory();
    recordQuestEvent('dungeonBank');
    saveProgress();
    showMessage('Dungeon bank opened. Progress saved — you will wake here if you die.');
    openStation('bank');
}

// Beating the Final Boss wins the game: return to the safe town, or die forever.
function showEndingChoice() {
    if (endingOpen || deadForever) return;
    endingOpen = true;
    closeMenu();
    const overlay = document.createElement('div');
    overlay.id = 'endingOverlay';
    overlay.style.cssText = 'position:absolute;inset:0;z-index:10000;background:rgba(8,6,12,.9);' +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f4e6c8;' +
        'font-family:serif;text-align:center;padding:24px;';
    overlay.innerHTML =
        '<h1 style="font-size:30px;margin:0 0 8px;color:#ffd36b;">You win the game!</h1>' +
        '<p style="max-width:440px;margin:0 0 22px;line-height:1.5;">You defeated the Final Boss at the bottom of the dungeon. Choose your fate:</p>' +
        '<button id="endingReturn" style="display:block;width:300px;margin:8px;padding:12px;">Return to the safe space</button>' +
        '<button id="endingDie" style="display:block;width:300px;margin:8px;background:#8b2222;color:#fff;border-color:#4a1010;">Die and never play again</button>';
    document.getElementById('gameScreen').appendChild(overlay);
    document.getElementById('endingReturn').onclick = () => {
        overlay.remove();
        endingOpen = false;
        playerEnding = 'returned';
        checkpoint = null;
        dungeonLevel = 1;
        builtDungeon = null;
        teleport(12000, 12000);
        saveProgress();
        showMessage('You returned to the safe space, victorious.');
    };
    document.getElementById('endingDie').onclick = () => {
        deadForever = true;
        if (typeof window.finalDeath === 'function') window.finalDeath();
        overlay.innerHTML =
            '<h1 style="font-size:32px;margin:0 0 10px;color:#e44;">You died.</h1>' +
            '<p style="max-width:440px;line-height:1.5;">Your character is gone forever. You can never play again.</p>';
    };
}
let endingOpen = false;

// ---------- Dark Souls style attributes (bought with coins, kept when you die) ----------
const ATTRIBUTE_LIST = [
    { id: 'vitality',     name: 'Vitality',     desc: '+20 max HP' },
    { id: 'endurance',    name: 'Endurance',    desc: '+15 max SP' },
    { id: 'strength',     name: 'Strength',     desc: '+2 melee damage' },
    { id: 'dexterity',    name: 'Dexterity',    desc: 'faster attacks and movement' },
    { id: 'intelligence', name: 'Intelligence', desc: '+2 magic damage, +10 MP' },
    { id: 'faith',        name: 'Faith',        desc: 'less damage taken, faster regen' }
];
function playerLevel() {
    return 1 + Object.values(attributes).reduce((sum, v) => sum + (v - 10), 0);
}
function attributeCost(id) {
    return Math.round(60 * Math.pow(1.16, attributes[id] - 10) + playerLevel() * 4);
}
function levelAttribute(id) {
    const cost = attributeCost(id);
    if (coins < cost) return showMessage(`You need ${cost} coins`);
    coins -= cost;
    attributes[id]++;
    refreshQuestBoards();   // leveling up posts tougher quests right away
    applyPerks(true);
    saveProgress();
    showMessage(`${ATTRIBUTE_LIST.find(a => a.id === id).name} raised to ${attributes[id]}! ` +
        `Lv ${playerLevel()} · quest boards refreshed`);
    openLevelUp();
}

// ---------- Skill tree (bought with coins, kept when you die) ----------
let perks = {};
const PERK_COSTS = [100, 300, 800, 2000, 5000];
const PERK_LEVELS = [1, 5, 10, 20, 30];     // level needed in the branch's skill, per tier
// each branch is bought from top to bottom
const SKILL_TREE = [
    { branch: 'Warrior', skill: 'attack', perks: [['strength', 'Strength', '+6 melee'], ['vitality', 'Vitality', '+40 HP'],
        ['frenzy', 'Frenzy', 'Attack 25% faster'], ['brute', 'Brute', '+10 melee'], ['titan', 'Titan', '+60 HP']] },
    { branch: 'Mage', skill: 'magic', perks: [['focus', 'Focus', '+50 MP'], ['spark', 'Spark', '+8 magic'],
        ['flow', 'Flow', 'MP refills 2x'], ['thrift', 'Thrift', 'Casts cost 6 MP'], ['archmage', 'Archmage', '+15 magic']] },
    { branch: 'Guardian', skill: 'defence', perks: [['thickskin', 'Thick Skin', '-2 damage taken'], ['chef', 'Gourmet', 'Food heals 50% more'],
        ['regen', 'Recovery', 'HP refills 3x'], ['ironhands', 'Iron Hands', '2x safe hand uses'], ['laststand', 'Last Stand', 'Keep half coins on death']] },
    { branch: 'Explorer', skill: 'fishing', perks: [['endurance', 'Endurance', '+50 SP'], ['swift', 'Swift Feet', 'Move 15% faster'],
        ['home', 'Home Spell', 'Teleport (30 MP)'], ['marathon', 'Marathon', 'Running costs half'], ['tireless', 'Tireless', 'SP refills 2x']] },
    { branch: 'Gatherer', skill: 'mining', perks: [['vein', 'Rich Harvest', '30% extra ore/log'], ['miner', 'Quick Pick', 'Mine 30% faster'],
        ['angler', 'Angler', 'Fish 30% faster'], ['scholar', 'Scholar', '+20% XP'], ['fortune', 'Fortune', '+50% monster coins']] },
    { branch: 'Craftsman', skill: 'smithing', perks: [['careful', 'Careful Hands', 'Half weapon wear'], ['merchant', 'Merchant', 'Sell for 50% more'],
        ['haggler', 'Haggler', 'Forge costs 10'], ['smith', 'Master Smith', 'New weapons +50% HP'], ['woodsman', 'Woodsman', '+1 log per tree']] }
];
let homeButton = null;
const masteryCost = () => 3000 * ((perks.mastery || 0) + 1);
const boosts = {};
const boosted = (name) => Date.now() < (boosts[name] || 0);
const meleeBonus = () => (boosted('strength') ? 10 : 0) + (attributes.strength - 10) * 2
    + (perks.strength ? 6 : 0) + (perks.brute ? 10 : 0) + (perks.mastery || 0);
const defenceBonus = () => boosted('defence') ? 10 : 0;
const magicBonus = () => (attributes.intelligence - 10) * 2
    + (perks.spark ? 8 : 0) + (perks.archmage ? 15 : 0) + (perks.mastery || 0);

function applyPerks(fillNew) {
    const [hp, sp, mp] = window.gameStats;
    const old = [hp.max, sp.max, mp.max];
    hp.max = 100 + (attributes.vitality - 10) * 20
        + (perks.vitality ? 40 : 0) + (perks.titan ? 60 : 0) + (perks.mastery || 0) * 5;
    sp.max = 100 + (attributes.endurance - 10) * 15 + (perks.endurance ? 50 : 0);
    mp.max = 100 + (attributes.intelligence - 10) * 10 + (perks.focus ? 50 : 0);
    [hp, sp, mp].forEach((stat, i) => {
        const gained = stat.max - old[i];
        if (fillNew && gained > 0) stat.current += gained;   // leveling up gives the extra HP/SP/MP
        stat.current = Math.max(0, Math.min(stat.current, stat.max));
    });
    if (homeButton) homeButton.style.display = perks.home ? '' : 'none';
}

function buyPerk(branch, tier) {
    const [id, name] = branch.perks[tier];
    if (perks[id]) return;
    if (tier > 0 && !perks[branch.perks[tier - 1][0]]) return showMessage('Learn the skill above it first');
    if (levelOf(branch.skill) < PERK_LEVELS[tier]) return showMessage(`You need ${branch.skill} level ${PERK_LEVELS[tier]}`);
    if (coins < PERK_COSTS[tier]) return showMessage(`You need ${PERK_COSTS[tier]} coins`);
    coins -= PERK_COSTS[tier];
    perks[id] = true;
    finishPurchase(name);
}

// Mastery can be bought again and again, so there is always something to save for
function buyMastery() {
    if (coins < masteryCost()) return showMessage(`You need ${masteryCost()} coins`);
    coins -= masteryCost();
    perks.mastery = (perks.mastery || 0) + 1;
    finishPurchase(`Mastery ${perks.mastery}`);
}

function finishPurchase(name) {
    applyPerks(true);
    saveProgress();
    showMessage(`You learned ${name}!`);
    openSkillTree();
}

// Dark Souls style level-up panel docked on the right side of the screen.
function openLevelUp() {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    menu.style.cssText = 'position:absolute;right:4px;top:44px;width:194px;max-height:550px;overflow:auto;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95), inset 0 0 30px rgba(150,70,15,.14);' +
        'color:#d8c7a3;font-family:Georgia,serif;padding:8px;z-index:9999;';
    const add = (parent, tag, html, css, action) => {
        const el = document.createElement(tag);
        el.innerHTML = html;
        el.style.cssText = css;
        if (action) el.onclick = action;
        parent.appendChild(el);
        return el;
    };
    add(menu, 'div', '✦ LEVEL UP ✦', 'text-align:center;font-size:15px;letter-spacing:2px;color:#e89a3c;text-shadow:0 0 10px #8c3b0c;border-bottom:1px solid #6a4e28;padding-bottom:6px;');
    add(menu, 'div', `LEVEL ${playerLevel()} &nbsp;·&nbsp; COINS ${coins}`,
        'text-align:center;font-size:10px;color:#c9b48a;margin:6px 0 8px;');
    for (const attr of ATTRIBUTE_LIST) {
        const cost = attributeCost(attr.id), value = attributes[attr.id];
        const row = add(menu, 'div', '', 'display:flex;align-items:center;justify-content:space-between;border-top:1px solid #43331f;padding:5px 0;');
        const info = add(row, 'div',
            `<div style="font-size:12px;color:#efe0be;">${attr.name} <b style="color:#ffcf76;">${value}</b></div>` +
            `<div style="font-size:9px;color:#9d896c;">${attr.desc}</div>` +
            `<div style="font-size:10px;color:${coins >= cost ? '#d9a45c' : '#9b4b44'};">${cost} coins</div>`, '');
        const btn = add(row, 'button', '+',
            'width:30px;height:30px;margin:0;padding:0;font-size:18px;line-height:1;background:' +
            (coins >= cost ? 'linear-gradient(#9c6b28,#5e3d13)' : '#2b211a') +
            ';color:' + (coins >= cost ? '#ffe2a0' : '#6d5a48') + ';border:1px solid #8a6734;border-radius:3px;' +
            'box-shadow:0 0 8px rgba(230,140,40,.2);', () => levelAttribute(attr.id));
        btn.title = `Raise ${attr.name} for ${cost} coins`;
    }
    const footer = add(menu, 'div', '', 'border-top:1px solid #6a4e28;margin-top:8px;padding-top:6px;text-align:center;');
    const btnCss = 'display:block;width:100%;margin:4px 0;padding:5px;font-size:11px;background:#241b15;color:#d8c7a3;border:1px solid #7a5c2e;';
    add(footer, 'button', 'Perks / Mastery', btnCss, openSkillTree);
    add(footer, 'button', 'Rest / Save', btnCss, restAndSave);
    add(footer, 'button', 'Close', btnCss, closeMenu);
    document.getElementById('gameScreen').appendChild(menu);
}

function restAndSave() {
    const [hp, sp, mp] = window.gameStats;
    hp.current = hp.max;
    sp.current = sp.max;
    mp.current = mp.max;
    if (!builtDungeon) checkpoint = null;
    updateSavedInventory();
    saveProgress();
    showMessage(builtDungeon ? 'Progress saved here.' : 'Rested and saved at the safe town.');
}

function openSkillTree() {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    menu.style.cssText = 'position:absolute;right:4px;top:44px;width:194px;max-height:550px;overflow:auto;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:8px;z-index:9999;';
    const add = (parent, tag, text, css, action) => {
        const el = document.createElement(tag);
        el.textContent = text;
        el.style.cssText = css;
        if (action) el.onclick = action;
        parent.appendChild(el);
        return el;
    };
    add(menu, 'div', `✦ PERKS (${coins} coins)`, 'text-align:center;font-size:13px;color:#e89a3c;letter-spacing:1px;border-bottom:1px solid #6a4e28;padding-bottom:6px;margin-bottom:6px;');
    const small = 'display:block;width:100%;margin:3px 0;padding:4px;font-size:10px;text-align:left;' +
        'background:#211812;color:#d8c7a3;border:1px solid #594427;';
    for (const branch of SKILL_TREE) {
        add(menu, 'b', `${branch.branch} (${branch.skill} ${levelOf(branch.skill)})`, 'font-size:11px;color:#c9b48a;display:block;margin-top:7px;');
        branch.perks.forEach(([id, name, effect], tier) => {
            const locked = !perks[id] && (levelOf(branch.skill) < PERK_LEVELS[tier] || (tier > 0 && !perks[branch.perks[tier - 1][0]]));
            const price = perks[id] ? 'learned' : `${PERK_COSTS[tier]} coins, lv ${PERK_LEVELS[tier]}`;
            add(menu, 'button', `${name}: ${effect} (${price})`,
                `${small}opacity:${locked ? 0.45 : 1};${perks[id] ? 'background:#2c4026;color:#9fd38a;' : ''}`, () => buyPerk(branch, tier));
        });
    }
    add(menu, 'button', `Mastery ${perks.mastery || 0}: +1 damage, +5 HP (${masteryCost()} coins)`, small, buyMastery);
    add(menu, 'button', 'Attributes', 'display:block;width:100%;margin:8px 0 3px;padding:5px;font-size:11px;background:#241b15;color:#d8c7a3;border:1px solid #7a5c2e;', openLevelUp);
    add(menu, 'button', 'Close', 'display:block;width:100%;margin:3px 0;padding:5px;font-size:11px;background:#241b15;color:#d8c7a3;border:1px solid #7a5c2e;', closeMenu);
    document.getElementById('gameScreen').appendChild(menu);
}

function goHome() {
    const mp = window.gameStats[2];
    if (mp.current < 30) return showMessage('You need 30 MP');
    mp.current -= 30;
    teleport(12000, 12000);
    showMessage('You teleported home');
}

function addSkillButtons() {
    const button = (label, left, action) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = `position:absolute;left:${left}px;top:8px;margin:0;padding:8px 12px;`;
        b.onclick = action;
        document.getElementById('gameScreen').appendChild(b);
        return b;
    };
    button('Level Up', 120, openLevelUp);
    homeButton = button('Home', 232, goHome);
    button('Perks', 324, openSkillTree);
    applyPerks();
}

// ---------- Current quest, shown at the top left ----------
function drawQuestTracker() {
    const q = quest.active && quest.current;
    let title = 'Quest Board', text = 'Quests posted at the Village Elder and dungeon Banks', status = 'Talk to the Elder to choose one';
    if (!q && !(quest.completed || 0)) {
        const dx = 12000 - playerX, dy = 12250 - playerY;
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
        title = 'First Quest';
        text = 'Go to the Village Elder in town and pick a quest';
        status = `Elder ${Math.round(Math.hypot(dx, dy))}px ${dir} · purple tent south of the square`;
    }
    if (q) {
        const have = questProgress(q);
        title = 'Quest';
        text = q.text;
        status = have >= q.need ? 'Done! Return to the Village Elder.' : `Progress: ${have} / ${q.need}`;
    }
    ctx.font = '12px sans-serif';
    // wrap long quest text to fit the box
    const lines = [''];
    for (const word of text.split(' ')) {
        const longer = `${lines[lines.length - 1]} ${word}`.trim();
        if (ctx.measureText(longer).width > 244 && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = longer;
    }
    if (status) lines.push(status);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(8, 52, 260, 26 + lines.length * 15);
    ctx.fillStyle = '#ffcc33';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(title, 16, 69);
    ctx.font = '12px sans-serif';
    lines.forEach((line, n) => {
        ctx.fillStyle = status && n === lines.length - 1 ? '#8f8' : '#fff';
        ctx.fillText(line, 16, 86 + n * 15);
    });
}
// ---------- Potions and the town map, sold at the shop ----------
const USABLES = {
    'Health Potion':  { price: 25, about: '+60 HP',  stat: 0, amount: 60 },
    'Stamina Potion': { price: 15, about: 'full SP', stat: 1, amount: Infinity },
    'Mana Potion':    { price: 15, about: 'full MP', stat: 2, amount: Infinity },
    'Town Map':       { price: 10, about: 'shows the safe spot, one use' },
    'Mushroom Stew':   { price: 18, about: '+30 HP', use() {
        const hp = window.gameStats[0];
        if (hp.current >= hp.max) return false;
        hp.current = Math.min(hp.max, hp.current + 30);
        return true;
    } },
    'Repair Kit':      { price: 60, about: 'fully repairs your weapon and armor', use() {
        let repaired = false;
        if (equipment.weapon && durabilityOf(equipment.weapon) < maxDurability(equipment.weapon)) {
            equipment.weapon.durability = maxDurability(equipment.weapon);
            repaired = true;
        }
        for (const slot of ['head', 'body', 'legs']) {
            const piece = equipment[slot];
            if (piece && armorDurabilityOf(piece) < armorMaxDurability(piece)) {
                piece.durability = armorMaxDurability(piece);
                repaired = true;
            }
        }
        if (!repaired) return false;
    } },
    'Strength Potion': { price: 30, about: '+10 damage for 1 minute', use() { boosts.strength = Date.now() + 60000; } },
    'Defence Potion':  { price: 30, about: '+10 defence for 1 minute, one use', use() { boosts.defence = Date.now() + 60000; } },
    'Speed Potion':    { price: 20, about: 'move 25% faster for 1 minute', use() { boosts.speed = Date.now() + 60000; } },
    'XP Book':         { price: 80, about: '+50% XP for 5 minutes', use() { boosts.xp = Date.now() + 300000; } },
    'Teleport Tablet': { price: 30, about: 'return to town, one use', use() {
        if (inTown({ x: playerX, y: playerY })) return false;
        teleport(12000, 12000);
    } },
    'Save Stone':      { price: 150, about: 'saves all your inventory while carried', keep: true, use() {
        updateSavedInventory();
    } }
};

function potionOffers() {
    return Object.entries(USABLES).filter(([name]) => name !== 'Save Stone')
        .map(([name, item]) => [`Buy ${name}: ${item.about} (${item.price} coins)`, () => {
            if (coins < item.price) return showMessage('Not enough coins');
            if (!addItemToInventory(name, 1)) return showMessage('Your inventory is full');
            coins -= item.price;
            recordQuestEvent('shop');
            openStation('shop');
        }]);
}

function useItem(i) {
    const item = inventory[i], use = USABLES[item.name];
    if (use.use) {
        if (use.use() === false) return showMessage('You do not need that yet');
        showMessage(use.keep ? 'Your inventory is saved — keep the Save Stone to protect it.'
            : `You used a ${item.name}`);
    } else if (use.stat === undefined) {
        openTownMap();
    } else {
        const stat = window.gameStats[use.stat];
        if (stat.current >= stat.max) return showMessage('You do not need that yet');
        stat.current = Math.min(stat.max, stat.current + use.amount);
        showMessage(`You drank a ${item.name}`);
    }
    if (!use.keep && --item.count <= 0) inventory[i] = null;
    saveProgress();
}

// The island with you (red) and the safe town (green). Closing it throws the map away.
function openTownMap() {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = 'townMenu';
    menu.style.cssText = 'position:absolute;left:220px;top:10px;width:360px;' +
        'background:linear-gradient(#100d0b,#211913 55%,#120e0b);border:2px solid #8a6734;' +
        'box-shadow:0 0 26px rgba(0,0,0,.95);color:#d8c7a3;font-family:Georgia,serif;padding:8px;z-index:9999;';
    const picture = document.createElement('canvas');
    picture.width = 320;
    picture.height = 480;
    const p = picture.getContext('2d');
    p.imageSmoothingEnabled = false;
    p.fillStyle = '#00f6ff';
    p.fillRect(0, 0, 320, 480);
    if (mapImage.complete && mapImage.naturalWidth) p.drawImage(mapImage, 0, 0, 320, 480);
    const toMap = (x, y) => [(x - ISLAND.x) / ISLAND.width * 320, (y - ISLAND.y) / ISLAND.height * 480];
    const mark = (x, y, color, label) => {
        const [mx, my] = toMap(x, y);
        p.fillStyle = color;
        p.strokeStyle = '#000';
        p.lineWidth = 2;
        p.beginPath();
        p.arc(mx, my, 7, 0, Math.PI * 2);
        p.fill();
        p.stroke();
        p.fillStyle = '#000';
        p.font = 'bold 13px sans-serif';
        p.fillText(label, mx + 10, my + 4);
    };
    mark(12000, 12000, '#22dd44', 'Safe town');
    for (const d of getDungeons()) {
        const [bx, by] = toMap(d.x, d.y);
        p.fillStyle = '#ffd24a';
        p.strokeStyle = '#000';
        p.lineWidth = 1;
        p.fillRect(bx - 3, by - 3, 6, 6);
        p.strokeRect(bx - 3, by - 3, 6, 6);
    }
    const underground = !!builtDungeon;
    if (!underground) mark(playerX, playerY, '#ff2222', 'You');

    const dx = 12000 - playerX, dy = 12000 - playerY;
    const direction = [dy < -400 ? 'north' : dy > 400 ? 'south' : '', dx > 400 ? 'east' : dx < -400 ? 'west' : ''].join(' ').trim();
    const help = document.createElement('p');
    help.textContent = underground
        ? 'You are in a dungeon. Find the Exit door, or defeat the Skeleton King to open the Cave hole down.'
        : direction ? `Walk ${direction} to reach the safe town.` : 'You are at the safe town.';
    const close = document.createElement('button');
    close.textContent = 'Close (the map is used up)';
    close.onclick = closeMenu;
    menu.append(picture, help, close);
    document.getElementById('gameScreen').appendChild(menu);
}

// Extra trees in a ring around the spawn point
let groveTrees = null;
function spawnGrove() {
    if (groveTrees) return groveTrees;
    groveTrees = [];
    for (let i = 0; i < 70; i++) {
        const angle = seededRandom(i * 7 + 3) * Math.PI * 2, distance = 420 + seededRandom(i * 11 + 5) * 1050;
        const x = 12000 + Math.cos(angle) * distance, y = 12000 + Math.sin(angle) * distance;
        // leave room between trunks so you can always walk through
        if (groveTrees.some(t => Math.hypot(t.x - x, t.y - y) < 115)) continue;
        groveTrees.push({ id: `t:grove,${i}`, x, y, isChopped: false, respawnTimer: 0 });
    }
    return groveTrees;
}

// Trees stay clear of the buildings and the spot where you appear
function nearBuildings(p) {
    return Math.hypot(p.x - 12000, p.y - 12000) < 420 ||
        STATIONS.some(st => Math.abs(p.x - st.x) < 100 && p.y > st.y - 100 && p.y < st.y + 130) ||
        nearDungeonEntrance(p.x, p.y);
}