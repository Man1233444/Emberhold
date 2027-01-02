# Emberhold

**Emberhold** is a free, browser-based isometric RPG. Explore a wide overworld, gather resources, build your strength, and descend into dangerous dungeons filled with skeletons, loot, and bank checkpoints.

![Emberhold gameplay](screenshot.png)

## Play

[Play Emberhold in Your Browser](https://man1233444.github.io/Emberhold/)

## About the Game

Emberhold drops you into an isometric world with your own character and save. Start in a safe town, chop trees, mine ore, fish, cook food, and craft your own weapons and armor. When you're ready, enter dungeon buildings scattered across the island and fight through maze-like dungeon levels that grow harder the deeper you go.

The game mixes cozy gathering and progression with risky dungeon crawling. Use the bank inside dungeons to store your gear and coins and set a respawn point, level up your attributes in a Dark Souls–style stat screen, and protect your hard-earned loot with a Save Stone from the shop. Your position is saved automatically, so refreshing the page won't pull you out of danger.

## Features

- **Accounts and saves** – Create an account to keep your character, gear, coins, and progress.
- **Isometric exploration** – Wander an open overworld with a town, resources, caves, and dungeon entrances. After chopping a tree, you automatically walk to the next adjacent tree and chop it, one at a time.
- **Level-gated quest boards & guide** – New players start by visiting the Village Elder in town to pick from 3 posted quests. The Elder handles starter and field quests, while the Bank inside a dungeon posts the hard quests (Skeletons, Mithril Ore, Skeleton King / depth), unlocked by your level, attributes and dungeon depth. Abandon a quest at any time; completed quests never repeat, and completing one or leveling up resets the quest and posts a tougher board matched to your level (starter quests retire as you advance). Open **Settings → Quest Guide** for a full how-to-play covering fishing, cooking, forging, the bank, Save Stones, leveling and dungeons. Existing players keep their completed progress.
- **Skills and progression** – Train Woodcutting, Attack, Mining, Smithing, Fishing, Cooking, Defence, and Magic.
- **Dark Souls–style leveling** – Spend coins to raise attributes like Vitality, Endurance, Strength, Dexterity, Intelligence, and Faith.
- **Combat and loot** – Fight slimes and dungeon skeletons, defeat Skeleton Kings, and earn coins and materials. One-use Defence Potions from the Shop grant +10 defence for 1 minute.
- **Crafting and gear** – Forge custom weapons and armor using materials from your inventory, then equip them for battle. Paint a weapon with 3+ Mithril Ore (or make a Wand) to cast ranged magic balls using MP. Weapons wear down with use while armor only weakens when you're hit by enemies; a Repair Kit restores equipped gear.
- **Shop and bank** – Buy supplies, sell items, and store coins or items in the bank (with custom deposit/withdraw/sell amounts).
- **Dungeon banks** – Use the bank inside dungeons to deposit/withdraw items and coins, save progress, and set a checkpoint respawn.
- **500 dungeon levels** – Push deeper through increasingly dangerous dungeon floors, with a final challenge at the bottom.
- **Save Stone** – Carry a Save Stone to keep your inventory protected if you die.
- **Music and atmosphere** – Overworld and dungeon music that changes based on where you are.

## Controls

- **Click** to move, interact, gather, attack, and use menus.
- **Inventory / equipment panel** is on the right side of the screen.
- **Level Up / Perks** buttons open character progression menus.
- **Settings button** (top right) opens Settings to mute music, adjust music volume, or open the **Quest Guide**.

## Running Locally

```bash
npm install ws
node server.js
```

Then open `http://localhost:3000`.

## Credits / Assets

This project uses third-party assets. Where known, sources and licenses are listed below. Please keep attribution with any redistribution as required by the original licenses.

### Art / Tiles
- **Screaming Brain Studios (itch.io) isometric packs** (CC0 / Public Domain): `SBS - Isometric Floor Tiles - Large 256x128`, `SBS - Isometric Wall Pack - Large`, `SBS - Isometric Town Pack`, `SBS - Isometric Overworld Pack - Large`, `SBS - Isometric Pathways Pack - Large`, `SBS - Isometric Object Pack`. Source: https://screamingbrainstudios.itch.io/ (license text included in the SBS packs: CC0/Public Domain).
- **Pixel Worlds – 112 Market & Town Props (Free)** by **SdavGha** (itch.io) — referenced in code as `props_1x1.png`, `props_2x2.png`, `props_4x4.png` (market/town prop tilesets). Source: https://sdavgha.itch.io/pixel-worlds-market-town-props. License (per itch.io page): free for commercial/non-commercial use, editing allowed, no attribution required, do not resell/redistribute the files themselves.
- **Admurin's Fishing Items** (`itemsfishinga.png`) by **Admurin** (OpenGameArt.org / itch.io). Source: https://opengameart.org/content/admurins-fishing-items. License: GPL 3.0 (OGA page). Attribution requested: `https://admurin.itch.io/ - Admurin`.
- **Pixel art sword slash effect** (`pixel_art_sword_slash_sprites.png`) by **tbbk** (OpenGameArt.org). Source: https://opengameart.org/content/pixel-art-sword-slash-effect. License: CC0.
- **LPC Male Sheets** (`maleorcfullsheet.png`) by **makrohn / MadMarcel / Matthew Krohn / Stephen Challener (Sinbad/Zi Ye) et al.** (OpenGameArt.org). Source: https://opengameart.org/content/lpc-male-sheets. License: CC-BY-SA 3.0 / GPL 3.0 / OGA-BY 3.0.
- **[LPC] Skeleton** (`skeleton.png`) by **wulax** (submitted by rhimlock; spear animation additions noted on OGA page) (OpenGameArt.org). Source: https://opengameart.org/content/lpc-skeleton. License: CC-BY-SA 3.0 / GPL 3.0.
- **Top-Down RPG Slime Creatures Pixel Art** (`Slime1_*` sprites) by **CraftPix.net 2D Game Assets** (OpenGameArt.org). Source: https://opengameart.org/content/top-down-rpg-slime-creatures-pixel-art. License: OGA-BY 3.0.
- **Roguelike/RPG Items** (`roguelikeitems.png`) by **Joe Williamson (@JoeCreates)** (OpenGameArt.org) — same filename/asset family as the OGA pack, but the local file size differs from the OGA version (possibly modified/packed). Source: https://opengameart.org/content/roguelikerpg-items. License: CC-BY-SA 3.0.
- **Isometric Trees** (`trees_01.png`) by **rubberduck** (OpenGameArt.org) — same filename/asset family as the OGA pack, but the local file size differs from the OGA source (possibly resized/derived). Source: https://opengameart.org/content/isometric-trees-1. License: CC0.
- **PVGames Infernus Free Assets** (`PVGames_Infernus_Free.zip`, present in repo; dungeon decor code references Infernus) by **PVGames / Pioneer Valley Games**. Source: PVGames (pack README included in zip). License/terms (per included readme): usable in commercial/non-commercial projects; do not resell or distribute the resources freely, either as-is or edited.
- **Dungeon/building images** (`dungeon_floor.png`, `dungeon_wall.png`, `dungeon_buildings.png`, `dungeon_gothic_overlay.png`): dungeon interior assets used by the game (dungeon decor code notes Infernus/PVGames floor/furniture usage; confirm exact provenance before reuse).
- **Unconfirmed/custom**: `Map.png`, `Cave.png`, `player.png` — no embedded source/license metadata found in the files; provenance not confirmed in repo history.

### Music
- **"Sylvan Waltz (Standard looped version)"** (`Otto Halmén - Sylvan Waltz.mp3`) by **Otto Halmén** (OpenGameArt.org). Source: https://opengameart.org/content/sylvan-waltz-standard-looped-version. License: CC-BY 3.0 / OGA-BY 3.0.
- **"Nuclear Cave (Loop)"** (`nuclear_cave.mp3`) by **Hazmat Harry** (OpenGameArt.org). Source: https://opengameart.org/content/nuclear-cave-loop. License: CC0.

*If you are an asset author and want attribution/license details corrected, please open an issue or PR.*