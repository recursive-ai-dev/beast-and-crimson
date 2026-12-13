# Beast and Crimson: Tribes

A lane battler built from the design docs in this folder (`BC Main Menu`, `BC HUD`,
`BC Attack Sprites`, `BC Runic Burns`). Pick a tribe, send rune-carved
totem cubes down the lane, tap them to unleash their abilities, and raze the keeps
of the crown's tax collectors across ten biomes, ending with the Collector King.

See the [development roadmap](ROADMAP.md) for the proposed milestones toward a
polished, shareable release.

- **3 tribes**: Bloodfang (Offense, *Mixio*), Guardvaw (Defense, *Spuea*) and Goldclaw (Greed, *Pasea*), each with its own passive, active Totem Spell (*Blood Sacrifice*, *Spuea Bulwark*, *Royal Bribe*), palette and menu scene.
- **30 units**: the ones from *BC Attack Sprites*, each with a unique ability and recorded battle cries. Tap a unit when its rune circle glows, press **Q/W/E/A/S** (or **F**), or toggle auto-cast live on the HUD (**C**) as well as in Settings or Pause.
- **10 stages & boss encounters**: ten dark-fantasy biomes with stage hazards (*Crimson Canopy*, *Volcanic Fissures*, *Clinging Mire*, *Inward Tide*, *Keep Ballista* with targeting telegraph, *Black Blizzard*, *Bone-Sand Gale*), mid-boss champions (*The Drowned Warden* with *Undertow*, *Foundry Colossus* with *Tremor*), and the **Collector King** (*Royal Tithe*, 50% HP *Royal Guard*, and stun resistance). Each first clear unlocks a new warrior, up to all 10 per tribe.
- **In-battle tactics**: upgrade your **Totem** mid-battle (**T**, up to 3 levels for bonus gold/s, stronger Totem bolts, and extra max Totem health) and toggle **Rally / Advance** stance (**G**) to assemble your vanguard at a rally line before Surges or unleash a coordinated charge.
- **Endless Mode ("The Endless Levy"), Crown's Wrath, Honours & Crown's Ledger**: survive infinite scaling waves across shifting biomes to earn Runic Burns and **Crimson Ash**, enable optional **Crown's Wrath** challenge mutators (*Iron Levy*, *Commander's Oath*, *Crown's Tithe*) in any briefing for bonus Ash and rarer Burn odds, track your best wave per tribe, review **8 Honours** (achievement goals and Cosmic Brand rewards) directly from the Campaign overview, or inspect enemy stats, traits and kill tallies in the Ledger.
- **Runic Burns, Forging & Presets**: 7 tiers, from Initiate's Seal to Cosmic Brand. Each burn gives one buff and one debuff, using the percentage ranges from the doc. Combine 3 burns of the same tier into the next tier, salvage unwanted burns (single or bulk by tier/filter) into **Crimson Ash**, and spend Ash on **Keep-or-Take** rerolls or **Lock-Buff** rerolls (keep the buff stat while rerolling value and debuff). Save up to 3 **Warband Presets** per tribe (lineup + equipped burns), and include up to 1 **Cross-Tribe Mercenary** in your 5-unit lineup. Cosmic Brands never drop at random — **8 Honours** award top-tier burns: *Regicide* and *Beast and Crimson* grant Cosmic Brands; *The Great Tithe*, *Unbroken Levy*, and *Defier of the Crown* grant Legendary Relics; *Untouched Totem* and *Runesmith* grant Elder's Runes; and *Sworn in Blood* grants a Chieftain's Mark.
- **Warband**: two display scenes per tribe (fire circle or sacrificial altar, grove platform or riverside stone, gold pile or treasure chest), clickable pedestal attack & battle-cry previews (**♫ Voice**), and each unit's lore on an ancient scroll.
- **First-battle guide**: learn deployment, manual ability casts and your Totem spell as you play, then bind a Runic Burn in the Warband. Skip at any time or replay from Settings. The guide temporarily uses manual casting and restores your auto-cast preference afterward.
- **Prepare after victory**: add a newly unlocked warrior directly from its reward card, fill empty slots with unlocked warriors from your tribe, or open Manage Warband and return to the same results. New warriors are marked until inspected or added; a full lineup is never replaced automatically.
- **Atmosphere & combat spectacle**: each tribe has its own menu scene and campaign map, plus synthesized ambient sound and dynamic Web Audio peak limiting. Menu and battle soundtracks loop and crossfade as you enter and leave combat. Warriors march with stone-totem hops, melee lunges, shield wards, bespoke ability bursts/beams/slashes, dynamic biome hazard weather, champion/Collector King health banners, and crumbling stronghold destruction.
- The screens are the ones the docs describe: loading (rotating emblem, claw progress bar, tips), cut scene (cinematic bars, subtitles, skip rune), main menu (stone slabs, pulsing start shield), campaign map, unit customization, HUD, retreated/result screen and the rune-curtain transition.
- **Campaign and lineup overview**: jump to your next chapter, preview stage first-clear warrior unlocks, spoils, and your current lineup (with an **Edit Warband** shortcut) inside briefings, review conquered keeps, Honours, and your Endless record, and inspect the five deployment slots above your roster. Unit stats use full labels; the Ledger includes enemy lore directly on each card.
- **Keyboard, touch, screen reader & motion preferences**: tribe and stage cards are keyboard accessible, dialogs keep focus inside and restore it when closed, and Escape cancels a confirmation. Menus, inventory and battles support portrait phones as well as landscape, with semantic landmarks, sequential headings, non-QWERTY key-code fallbacks, and dirty-checked HUD updates. Settings include a controls reference, Fullscreen toggle (**F11**), and reduced motion that follows your device by default.
- **Battle clarity & results breakdown**: each biome's painting forms the battlefield backdrop, deployment slots show warrior names where space permits, and the HUD displays a timer, live gold/s income, clickable casting mode, hover highlights on clickable units/Totem, Keep Ballista target telegraphs, and subtle ground faction ticks. The Results screen includes a per-unit **Warband Performance** breakdown with damage, aid, kills, and an **MVP** badge. Crowded fights merge nearby damage/heal numbers and cap active floating text and particles for readability. Switching away from the tab pauses the battle and stops ambience (alt-tabbing away from the window also pauses and ducks audio); returning waits for you to resume.
- **Safer forging & burn comparison**: only unbound, unlocked burns can be forged or bulk-salvaged. Hovering, focusing, or tapping a burn previews its before-and-after stat changes (including deployment cooldown shifts from cost modifiers), highlights zero-penalty debuffs, and flags unused buff stats. Forging offers every eligible tier, consumes the three weakest unbound rolls, and names them in the confirmation; salvaging an equipped or locked burn warns before destroying it. Filter and sort preferences persist in your save.
- **Offline, installable & portable saves**: no runtime dependencies required. Hosted web builds include a web app manifest (`manifest.webmanifest`) and offline service worker (`sw.js`) with network-first HTML updates and background pre-caching of stage paintings, sprites, and soundtracks, while `file://` and Electron builds run completely offline from disk (and Electron persists window bounds/fullscreen state). Progress is saved in `localStorage`, and Settings lets you **Export save** and **Import save** as a versioned JSON file (invalid or newer-version imports leave current progress untouched). Partial saves are validated and repaired without discarding valid progress.

## Play

Start a local server from the game folder (Python 3 required):

```bash
./bc-start                # opens the game in your browser
./bc-start 8080           # optional port; Ctrl+C stops the server
```

Alternatively, run `python3 -m http.server 8000 --bind 127.0.0.1` and visit
`http://127.0.0.1:8000/index.html`. Use the same port each time to keep using the
same browser save. You can also open `index.html` directly from disk (`file://`);
sprite icons are pre-bundled in `assets/sprites.inline.js`. Both phone orientations work; landscape gives the battlefield more space.

Controls: tap or click the stone buttons to deploy (keys **1–5**), tap a glowing
unit or press **Q / W / E / A / S** (or **Shift+1–5** / **F**) to cast unit abilities,
press **R** (or tap your Totem) to unleash your Tribe Totem Spell, press **T** to
upgrade your Totem, press **G** to toggle **Rally / Advance** stance, press **C** (or
click the HUD badge) to toggle **Auto-cast**, press **X** to cycle **1× / 2× / 3×**
battle speed, press **F11** for fullscreen, and press **Space** or **Esc** to pause.
**Tab** navigates controls; **Enter** or **Space** activates the focused button. Escape
resumes a paused battle or closes the topmost dialog. Auto-cast includes unit abilities
and Totem spells (disabled while *Commander's Oath* mutator is active).

Each portrait deploys a warrior; its separate **Cast** button uses a ready ability
from that unit type. The buttons show deployment and ability cooldowns, ready-unit
counts, and the Totem spell cooldown. An enemy-surge warning appears five seconds
before reinforcements arrive. An ability marked Ready may still need a target in range.

Unavailable actions remain inspectable with keyboard focus or touch. Their details
show the gold shortfall or cooldown, and attempting an unavailable action explains
what is needed. A cast without a target stays ready. Manual casting tries the ready
warriors of that type until one can use its ability. Blood Sacrifice requires a
deployed warrior and at least 35% Totem health.

The biome hazard stays visible during battle; select its name for the effect.
Champion and Collector King arrivals appear separately from action feedback, so
inspecting or casting does not replace the arrival warning.

Audio starts after your first click, tap, or key press. Settings and Pause include
saved **Master volume**, **Music**, **Sound effects**, **Unit voices**, and **Ambience**
sliders; **Sound enabled** mutes everything, including narration. Set Music to 0 to keep
effects without music. The default mix is 80% master, 55% music, 80% effects, 85% unit
voices, and 40% ambience. Unit voices are lazy-cached and routed through a dedicated
peak-limited Web Audio bus. Narration (intro beats and tribe introductions) ships as
bundled MP3 clips in `assets/voice/narrator-*.mp3`, pre-rendered with Piper TTS
(`tools/build_narration.py`), registered in `BC.NARRATION_CLIPS` with automatic
`speechSynthesis` fallback for any line without a clip. Music stays at normal
speed during 2× and 3× battles.

The menu track continues through Campaign, Ledger, Warband, and results. Entering
or leaving a battle crossfades the tracks over 1.4 seconds; a new battle starts
its track from the beginning. Pause lowers music and ambience to 30% of their
normal levels, and narration lowers them to 35% while speaking. Volume changes
fade over 180 milliseconds. Hiding the tab silences audio immediately and pauses
playback; returning restores the mix and leaves the battle paused until Resume.
The bundled tracks are `assets/music/bc_menu_music.mp3` and
`assets/music/bc_battle_music.mp3`; they stream locally and need no online service.

## Art

Every sprite is generated by **Shed Dev Sprites** (`~/Projects/shed-dev-sprites`) and
is deterministic, so the same seed always gives the same pixels:

| Asset | Generator |
|---|---|
| 30 units + 3 tribe Totems | `totem_cube`: a carved stone cube with face stencils (eyes, tattoos, horns, halo…). Idle (4), attack (5: aura forms → peak burst → fade) and impact (3) frames follow the Attack Sprites doc |
| 10 enemies | `human` (collectors, levies, inquisitors, knights, the King) and `creature` (hounds, golems, carrion, drowned, debt slimes) |
| Ground | `tile` (seamless) |
| Enemy keeps | `settlement` cottages |
| Braziers | `prop` |
| Runic Burn artifacts | `item` (7 per tribe) |

Rebuild the art after changing the generator:

```bash
python3 tools/build_sprites.py            # --shed /path/to/shed-dev-sprites
```

This writes `assets/**.png` and `assets/manifest.js`.

The painted menu art is bundled in `assets/art/`. The three tribe backdrops were
generated with FLUX.1-schnell, then pixelated and palette-reduced. The transparent
title crest and ten biome cards were generated with the built-in OpenAI image
generation tool; their exact prompts are in `assets/art/prompts.json`.
Missing images fall back to plain styled cards and procedural battle scenery.
Battle backdrops load on demand and reuse the bundled biome art.

The original FLUX/BiRefNet generator remains available to create alternative art
(it does not reproduce the bundled OpenAI-generated images):

```bash
python3 tools/gen_art.py                 # fetch whatever is missing
python3 tools/gen_art.py --force stage-03  # redo one
```

Fonts are bundled, Latin-subset OFL faces in `assets/fonts/` (compressed `.woff` with `.ttf` fallbacks):
Cinzel Decorative for the title, Cinzel for headings and EB Garamond for body text.

## Code

```
index.html  style.css  manifest.webmanifest  sw.js
src/data.js         tribes, units + abilities, enemies, stages, runic burns, TUNE (balance knobs)
src/core.js         save data, export/import, pure battle rewards, burn rolls, asset loader, WebAudio synth sfx
src/audio.js        shared audio mixer, peak limiters, streamed soundtrack, unit voices, fades and lifecycle
src/battle.js       60 Hz deterministic lane simulation + pixel-art VFX & weather renderer (480×270)
src/intro.js        intro timeline & subtitle parser
src/intro-scene.js  illustrated parallax intro scene renderer
src/errors.js       global error boundary with save download
src/ui.js           shared UI helpers, dialog focus trap, screen router, tooltips
src/ui-*.js         per-screen UI modules (intro, menu, campaign, warband, battle, settings)
tools/              sim.js, balance.cjs, headless.cjs, check_battle.cjs, check_lifecycle.cjs,
                    check_intro_timeline.cjs, check_browser.cjs, check_clarity.cjs, check_audio.cjs,
                    check_flows.cjs, build_woff.cjs, optimize_art.py, build_inline_sprites.py,
                    build_narration.py,
                    build_release.sh, build_itch.sh, push_itch.sh
```

Run the unit & simulation suite with `npm run test:unit` (or `npm test` to include browser checks).
Build `.deb`, `.rpm`, and `.AppImage` packages into `dist/` with `./tools/build_release.sh`.

Run feature checks and the campaign/endless simulations with
`node tools/sim.js --runs 3`. Checks cover burns, paused actions, Royal Bribe,
tutorial progression, ability readiness, lineup limits, malformed save recovery,
storage failures, and protection of equipped burns during forging.

Run `node tools/check_lifecycle.cjs` for dependency-free regressions covering delayed
battle results, pause-safe rendering, ballista timing, ability effects, bribed
sprites, reroll IDs, delayed speech voices, and immediate ambience cleanup.

Optional browser regressions use Puppeteer or Playwright from your development environment:

```bash
node tools/check_browser.cjs
node tools/check_browser.cjs --clarity  # focused tooltip, control and battle-notice checks
```

If Puppeteer is installed outside this project, set `PUPPETEER_MODULE` to its
absolute module directory. Alternatively, set `PLAYWRIGHT_MODULE` to an installed
Playwright module directory. `BROWSER_BIN` optionally selects a Chrome executable,
and `BC_SCREENSHOTS` optionally saves screenshots to the specified directory.
The suite starts its own temporary local server and tests tutorial completion,
touch and keyboard casting, pause, reward-to-Warband navigation, save migration,
dialog focus, reduced motion, background pause, and portrait/landscape layouts
down to 320 pixels wide. It also runs `tools/check_audio.cjs`, which checks real
MP3 playback and looping, crossfades, saved mixer controls, narration ducking,
pause/resume, tab visibility, autoplay retries, and missing tracks.
Browser tooling is only needed for these tests.

`tools/check_clarity.cjs` adds mouse, emulated touch, and keyboard checks for unit
details, gold shortfalls, cooldowns, missing targets, Blood Sacrifice requirements,
Warband scrolling, and hazard/boss notices. It checks tooltip and notice placement
at 1280×720, 844×390, 568×320, 390×844, and 320×568.

Balance: enemies spawn from a *threat budget* (`TUNE.threat*`). Each foe costs its
bounty, so tougher foes come less often. Balance across early, late-roster, mercenary,
and Runic Burn scenarios is measured with `node tools/balance.cjs` and `node tools/sim.js --runs 3`:
stages 1–9 clear reliably across all three tribes, while Stage 10's Collector King rewards
assembled lineups, mercenaries, and Runic Burns without collapsing each tribe's distinct tempo.
