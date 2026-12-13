/* Core services: save data, runic burns, asset loading, synth audio. */
(function () {
  "use strict";
  const BC = window.BC;

  // ---------------------------------------------------------------- save --
  const KEY = "bc-tribes-save-v1", BACKUP_KEY = KEY + ".backup", DAMAGED_KEY = KEY + ".damaged";
  const SAVE_VERSION = 1;
  const DEFAULT = () => ({
    v: SAVE_VERSION, tribe: null, seenIntro: false, lastPlayed: 0, nextId: 1,
    progress: { offense: 0, defense: 0, greed: 0 },
    endless: { offense: 0, defense: 0, greed: 0 },
    lineup: {}, presets: { offense: [null, null, null], defense: [null, null, null], greed: [null, null, null] }, burns: [], lockedBurns: [], equipped: {}, ash: 0, bestiary: {}, newUnits: [],
    tutorial: { battle: "deploy", burn: "equip" },
    settings: { sound: true, masterVolume: 0.8, musicVolume: 0.55, effectsVolume: 0.8, voicesVolume: 0.85, ambienceVolume: 0.4, autocast: false, narration: true, ambience: true, speed: 1, motion: "system", burnFilter: "all", burnSort: "tier" },
    achievements: {},
  });
  const record = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const count = (v, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
  function normalizeSave(raw) {
    const src = record(raw), out = DEFAULT();
    out.tribe = Object.hasOwn(BC.TRIBES, src.tribe) ? src.tribe : null;
    out.seenIntro = src.seenIntro === true;
    out.lastPlayed = count(src.lastPlayed);
    for (const tribe of Object.keys(out.progress)) {
      out.progress[tribe] = count(record(src.progress)[tribe], BC.STAGES.length);
      out.endless[tribe] = count(record(src.endless)[tribe]);
      const line = record(src.lineup)[tribe];
      out.lineup[tribe] = Array.isArray(line) ? line.filter(n => typeof n === "string" && Object.hasOwn(BC.UNITS, n)) : [];
    }
    const settings = record(src.settings);
    for (const key of ["sound", "autocast", "narration", "ambience"]) if (typeof settings[key] === "boolean") out.settings[key] = settings[key];
    for (const key of ["masterVolume", "musicVolume", "effectsVolume", "voicesVolume", "ambienceVolume"]) {
      if (Number.isFinite(settings[key])) out.settings[key] = Math.max(0, Math.min(1, settings[key]));
    }
    out.settings.speed = [1, 2, 3].includes(settings.speed) ? settings.speed : 1;
    out.settings.scene = settings.scene === 1 ? 1 : 0;
    out.settings.motion = ["system", "reduced", "full"].includes(settings.motion) ? settings.motion : "system";
    out.settings.burnFilter = settings.burnFilter === "unbound" || /^tier:[0-6]$/.test(settings.burnFilter) || Object.hasOwn(BC.BURN_STATS, settings.burnFilter) ? settings.burnFilter : "all";
    out.settings.burnSort = ["tier", "buff", "quality"].includes(settings.burnSort) ? settings.burnSort : "tier";
    out.ash = count(src.ash);
    const ids = new Set();
    out.burns = (Array.isArray(src.burns) ? src.burns : []).filter(b => {
      if (!b || !Number.isSafeInteger(b.id) || b.id < 1 || ids.has(b.id) || !Number.isInteger(b.tier) || b.tier < 0 || b.tier > 6) return false;
      if (!Object.hasOwn(BC.BURN_STATS, b.buff) || !Object.hasOwn(BC.BURN_STATS, b.debuff) || b.buff === b.debuff) return false;
      if (![b.up, b.down].every(n => Number.isFinite(n) && n > 0 && n < 100)) return false;
      ids.add(b.id);
      return true;
    }).map(({ id, tier, buff, up, debuff, down }) => ({ id, tier, buff, up, debuff, down }));
    out.nextId = out.burns.reduce((max, b) => Math.max(max, b.id + 1), Math.max(1, count(src.nextId)));
    out.lockedBurns = [...new Set((Array.isArray(src.lockedBurns) ? src.lockedBurns : []).filter(id => ids.has(id)))];
    const equipped = new Set();
    for (const [name, id] of Object.entries(record(src.equipped))) if (Object.hasOwn(BC.UNITS, name) && ids.has(id) && !equipped.has(id)) {
      out.equipped[name] = id; equipped.add(id);
    }
    const rawPresets = record(src.presets);
    for (const tribe of Object.keys(out.progress)) {
      const list = Array.isArray(rawPresets[tribe]) ? rawPresets[tribe] : [];
      out.presets[tribe] = [0, 1, 2].map(i => {
        const p = record(list[i]);
        const pl = Array.isArray(p.lineup) ? p.lineup.filter(n => typeof n === "string" && Object.hasOwn(BC.UNITS, n)).slice(0, 5) : [];
        if (!pl.length) return null;
        const pe = {}, used = new Set();
        for (const [name, id] of Object.entries(record(p.equipped))) {
          if (pl.includes(name) && ids.has(id) && !used.has(id)) { pe[name] = id; used.add(id); }
        }
        return { lineup: [...new Set(pl)], equipped: pe };
      });
    }
    for (const key of Object.keys(BC.ENEMIES)) out.bestiary[key] = count(record(src.bestiary)[key]);
    for (const key of Object.keys(BC.ACHIEVEMENTS)) if (record(src.achievements)[key]) out.achievements[key] = count(src.achievements[key]) || 1;
    out.newUnits = [...new Set((Array.isArray(src.newUnits) ? src.newUnits : []).filter(n => typeof n === "string" && Object.hasOwn(BC.UNITS, n)))];
    const tutorial = record(src.tutorial);
    if (["deploy", "ability", "spell", "done", "skipped"].includes(tutorial.battle)) out.tutorial.battle = tutorial.battle;
    else if (Object.values(out.progress).some(n => n > 0) || Object.values(out.endless).some(n => n > 0)) out.tutorial.battle = "done";
    if (["equip", "done", "skipped"].includes(tutorial.burn)) out.tutorial.burn = tutorial.burn;
    else if (equipped.size) out.tutorial.burn = "done";
    return out;
  }
  let save;
  let readOnly = false;   // a save from a newer build: playable, but this build must not overwrite it
  BC.saveStatus = "ready";
  BC.saveNotice = "";     // what happened to the save at launch ("restored", "recovered", "newer"); lasts the session
  const parseSave = (text) => {
    const stored = JSON.parse(text);
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) throw new SyntaxError("Not a save");
    return stored;
  };
  const writeCopy = (key, text) => { try { localStorage.setItem(key, text); } catch (e) { /* a copy is best effort */ } };
  const removeCopy = (key) => { try { localStorage.removeItem(key); } catch (e) { /* nothing to remove */ } };
  function loadSave() {
    let text;
    try { text = localStorage.getItem(KEY); }
    catch (e) { BC.saveStatus = "unavailable"; return normalizeSave({}); }
    if (text === null) return normalizeSave({});
    try {
      const stored = parseSave(text);
      if (stored.v > SAVE_VERSION) { readOnly = true; BC.saveNotice = "newer"; }
      else writeCopy(BACKUP_KEY, text);
      return normalizeSave(stored);
    } catch (e) {
      // Whatever cannot be read is kept, and the last good launch takes its place when there is one.
      writeCopy(DAMAGED_KEY, text);
      try {
        const backup = parseSave(localStorage.getItem(BACKUP_KEY));
        BC.saveNotice = "restored";
        return normalizeSave(backup);
      } catch (e2) {
        BC.saveNotice = "recovered";
        return normalizeSave({});
      }
    }
  }
  save = loadSave();
  const persist = () => {
    if (readOnly) BC.saveStatus = "readonly";
    else {
      try { localStorage.setItem(KEY, JSON.stringify(save)); BC.saveStatus = "saved"; }
      catch (e) { BC.saveStatus = "unavailable"; }
    }
    if (typeof window.CustomEvent === "function") window.dispatchEvent(new CustomEvent("bc-save", { detail: BC.saveStatus }));
  };
  // Another tab saved. Taking its progress means this tab can never write an older copy back over
  // it. The chosen tribe stays per tab, so a battle or its rewards cannot change hands midway.
  addEventListener("storage", (e) => {
    if (e.key !== KEY || e.newValue === null) return;
    let stored;
    try { stored = parseSave(e.newValue); } catch (err) { return; }
    if (stored.v > SAVE_VERSION) { readOnly = true; BC.saveNotice = "newer"; }
    else { readOnly = false; if (BC.saveNotice === "newer") BC.saveNotice = ""; }
    const tribe = save.tribe;
    save = normalizeSave(stored);
    if (tribe) save.tribe = tribe;
    BC.save = save;
    window.dispatchEvent(new CustomEvent("bc-save-external"));
  });
  const resetSave = () => {
    readOnly = false; BC.saveNotice = "";
    removeCopy(BACKUP_KEY); removeCopy(DAMAGED_KEY);
    save = DEFAULT(); BC.save = save; persist();
  };
  const exportSave = () => JSON.stringify(Object.assign({}, save, { v: SAVE_VERSION }), null, 2);
  function importSave(text) {
    let stored;
    try { stored = parseSave(text); }
    catch (e) { return { ok: false, error: "File is not valid save JSON." }; }
    if (stored.v !== undefined && (!Number.isInteger(stored.v) || stored.v < 1)) {
      return { ok: false, error: "Unrecognized save version." };
    }
    if (stored.v > SAVE_VERSION) {
      return { ok: false, error: `Save is from a newer version (v${stored.v}).` };
    }
    const known = ["v", "tribe", "progress", "endless", "burns", "settings", "achievements"];
    if (!known.some(k => Object.hasOwn(stored, k))) {
      return { ok: false, error: "File does not contain Beast and Crimson save data." };
    }
    readOnly = false; BC.saveNotice = "";
    save = normalizeSave(stored);
    BC.save = save;
    persist();
    return { ok: true };
  }

  const tribeUnits = (tribe) => Object.keys(BC.UNITS).filter(n => BC.UNITS[n].tribe === tribe);
  const unlockedUnits = (tribe) => tribeUnits(tribe).slice(0, Math.min(10, 3 + save.progress[tribe]));
  const mercenaryUnits = (tribe) => ["offense", "defense", "greed"].filter(t => t !== tribe).flatMap(t => unlockedUnits(t));
  const lineup = (tribe) => {
    const ok = unlockedUnits(tribe), mercs = mercenaryUnits(tribe);
    let hasMerc = false;
    const seen = new Set();
    let l = (Array.isArray(save.lineup[tribe]) ? save.lineup[tribe] : []).filter(n => {
      if (seen.has(n) || seen.size >= 5) return false;
      if (!ok.includes(n) && !mercs.includes(n)) return false;
      if (mercs.includes(n) && hasMerc) return false;
      seen.add(n);
      if (ok.includes(n)) return true;
      if (!hasMerc && mercs.includes(n)) { hasMerc = true; return true; }
      return false;
    });
    if (!l.length) l = ok.slice(0, 5);
    save.lineup[tribe] = l;
    return l;
  };

  function addToLineup(tribe, name) {
    const l = lineup(tribe), own = unlockedUnits(tribe), mercs = mercenaryUnits(tribe);
    if (l.length >= 5 || l.includes(name)) return false;
    if (!own.includes(name) && (!mercs.includes(name) || l.some(n => mercs.includes(n)))) return false;
    l.push(name);
    save.newUnits = save.newUnits.filter(n => n !== name);
    persist();
    return true;
  }

  function fillLineup(tribe) {
    const added = [];
    for (const name of unlockedUnits(tribe)) if (addToLineup(tribe, name)) added.push(name);
    return added;
  }

  function savePreset(tribe, slot) {
    if (!Object.hasOwn(BC.TRIBES, tribe) || !Number.isInteger(slot) || slot < 0 || slot > 2) return false;
    const l = lineup(tribe).slice();
    const eq = {};
    for (const name of l) if (save.equipped[name]) eq[name] = save.equipped[name];
    save.presets = save.presets || { offense: [null, null, null], defense: [null, null, null], greed: [null, null, null] };
    if (!Array.isArray(save.presets[tribe])) save.presets[tribe] = [null, null, null];
    save.presets[tribe][slot] = { lineup: l, equipped: eq };
    persist();
    return true;
  }

  function loadPreset(tribe, slot) {
    const p = save.presets?.[tribe]?.[slot];
    if (!p || !Array.isArray(p.lineup) || !p.lineup.length) return false;
    save.lineup[tribe] = p.lineup.slice();
    const valid = lineup(tribe);
    const owned = new Set(save.burns.map(b => b.id));
    for (const [name, burnId] of Object.entries(p.equipped || {})) {
      if (!valid.includes(name) || !owned.has(burnId)) continue;
      for (const k of Object.keys(save.equipped)) if (save.equipped[k] === burnId) delete save.equipped[k];
      save.equipped[name] = burnId;
    }
    persist();
    return true;
  }

  function advanceTutorial(action) {
    if (action === "equip" && save.tutorial.burn === "equip") save.tutorial.burn = "done";
    else {
      const next = { deploy: "ability", ability: "spell", spell: "done" };
      if (save.tutorial.battle !== action || !next[action]) return false;
      save.tutorial.battle = next[action];
    }
    persist();
    return true;
  }
  function skipTutorial() { save.tutorial = { battle: "skipped", burn: "skipped" }; persist(); }
  function resetTutorial() { save.tutorial = DEFAULT().tutorial; persist(); }

  /** mulberry32: exact 32-bit integer arithmetic with a period of 2^32. Returns draws in [0, 1). */
  const makeRng = (seed) => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // --------------------------------------------------------- runic burns --
  function makeBurn(tier, rand, id = save.nextId++) {
    rand = rand || Math.random;
    const keys = Object.keys(BC.BURN_STATS);
    const buff = keys[Math.floor(rand() * keys.length)];
    const other = keys.filter(k => k !== buff);
    const debuff = other[Math.floor(rand() * other.length)];
    const u = BC.BURN_STATS[buff].up, d = BC.BURN_STATS[debuff].down;
    const up = (u[0] + rand() * (u[1] - u[0])) * BC.TIER_UP[tier];
    const down = (d[0] + rand() * (d[1] - d[0])) * BC.TIER_DOWN[tier];
    return { id, tier, buff, up: Math.round(up * 10) / 10, debuff, down: Math.round(down * 10) / 10 };
  }

  function rollTier(stage, rand) {
    rand = rand || Math.random;
    // higher stages shift the tier curve upward; Cosmic stays near-mythical
    const r = rand() + stage * 0.055;
    const cuts = [0.45, 0.72, 0.9, 1.02, 1.12, 1.2];
    let t = 0;
    while (t < cuts.length && r > cuts[t]) t++;
    if (t === 6) t = 5;   // Cosmic Brands come only from achievements
    return t;
  }

  function applyMod(stats, key, pct, isBuff) {
    const f = pct / 100;
    if (key === "cost") stats.cost = Math.round(stats.cost * (isBuff ? 1 - f : 1 + f));
    else if (key === "abspd") stats.abspd = stats.abspd / (isBuff ? 1 + f : 1 - f);   // a rate, stored as its cooldown
    else stats[key] = stats[key] * (isBuff ? 1 + f : 1 - f);
  }

  function unitStats(name, tribe, noBurnOrBurn) {
    const base = Object.assign({}, BC.UNITS[name].stats);
    const burn = noBurnOrBurn === true ? null
      : (noBurnOrBurn && typeof noBurnOrBurn === "object" ? noBurnOrBurn : save.burns.find(b => b.id === save.equipped[name]));
    if (burn) { applyMod(base, burn.buff, burn.up, true); applyMod(base, burn.debuff, burn.down, false); }
    base.hp *= BC.TUNE.unitHp;
    base.dmg *= BC.TUNE.unitDmg;
    const mods = BC.TRIBES[tribe].mods;
    if (mods.dmg) base.dmg *= mods.dmg;
    if (mods.hp) base.hp *= mods.hp;
    if (mods.def) base.def *= mods.def;
    return base;
  }

  function burnWastedStats(name, burn) {
    const unit = BC.UNITS[name];
    if (!unit || !burn) return [];
    const wasted = [];
    if (unit.stats[burn.buff] === 0 && BC.BURN_STATS[burn.buff]) wasted.push(BC.BURN_STATS[burn.buff].label);
    return wasted;
  }

  function burnFreeDebuff(name, burn) {
    const unit = BC.UNITS[name];
    if (!unit || !burn) return "";
    return unit.stats[burn.debuff] === 0 && BC.BURN_STATS[burn.debuff] ? BC.BURN_STATS[burn.debuff].label : "";
  }

  const burnText = (b) => {
    const s = BC.BURN_STATS;
    const upTxt = s[b.buff].inverse ? `-${b.up}% ${s[b.buff].label}` : `+${b.up}% ${s[b.buff].label}`;
    const dnTxt = s[b.debuff].inverse ? `+${b.down}% ${s[b.debuff].label}` : `-${b.down}% ${s[b.debuff].label}`;
    return { up: upTxt, down: dnTxt };
  };

  function burnQuality(b) {
    const u = BC.BURN_STATS[b.buff]?.up, d = BC.BURN_STATS[b.debuff]?.down;
    const upScale = BC.TIER_UP[b.tier] || 1, dnScale = BC.TIER_DOWN[b.tier] || 1;
    const upPct = u ? (b.up / upScale - u[0]) / Math.max(1e-6, u[1] - u[0]) : 0;
    const dnPct = d ? (b.down / dnScale - d[0]) / Math.max(1e-6, d[1] - d[0]) : 0;
    return upPct - dnPct;
  }

  function isBurnLocked(id) {
    return Array.isArray(save.lockedBurns) && save.lockedBurns.includes(id);
  }

  function toggleBurnLock(id) {
    if (!save.burns.some(b => b.id === id)) return false;
    save.lockedBurns = Array.isArray(save.lockedBurns) ? save.lockedBurns : [];
    const idx = save.lockedBurns.indexOf(id);
    if (idx >= 0) save.lockedBurns.splice(idx, 1);
    else save.lockedBurns.push(id);
    persist();
    return idx < 0;
  }

  function salvageBurn(id) {
    const idx = save.burns.findIndex(b => b.id === id);
    if (idx < 0) return 0;
    const b = save.burns[idx];
    const ash = (b.tier + 1) * 2;
    save.burns.splice(idx, 1);
    if (Array.isArray(save.lockedBurns)) save.lockedBurns = save.lockedBurns.filter(x => x !== id);
    for (const k of Object.keys(save.equipped)) if (save.equipped[k] === id) delete save.equipped[k];
    save.ash = (save.ash || 0) + ash;
    persist();
    return ash;
  }

  function salvageUnboundByTier(maxTier) {
    const eqIds = new Set(Object.values(save.equipped));
    const locked = new Set(save.lockedBurns || []);
    let ash = 0, count = 0;
    save.burns = save.burns.filter(b => {
      if (b.tier <= maxTier && !eqIds.has(b.id) && !locked.has(b.id)) {
        ash += (b.tier + 1) * 2;
        count++;
        return false;
      }
      return true;
    });
    if (!count) return { count: 0, ash: 0 };
    save.ash = (save.ash || 0) + ash;
    persist();
    return { count, ash };
  }

  function salvageBurnsByIds(idList) {
    const want = new Set(idList || []);
    const eqIds = new Set(Object.values(save.equipped));
    const locked = new Set(save.lockedBurns || []);
    let ash = 0, count = 0;
    save.burns = save.burns.filter(b => {
      if (want.has(b.id) && !eqIds.has(b.id) && !locked.has(b.id)) {
        ash += (b.tier + 1) * 2;
        count++;
        return false;
      }
      return true;
    });
    if (!count) return { count: 0, ash: 0 };
    save.ash = (save.ash || 0) + ash;
    persist();
    return { count, ash };
  }

  function fuseCandidates(tier) {
    if (!Number.isInteger(tier) || tier < 0 || tier >= 5) return [];
    const eqIds = new Set(Object.values(save.equipped));
    const locked = new Set(save.lockedBurns || []);
    const pool = save.burns.filter(b => b.tier === tier && !eqIds.has(b.id) && !locked.has(b.id));
    if (pool.length < 3) return [];
    return pool.slice().sort((a, b) => burnQuality(a) - burnQuality(b) || a.id - b.id).slice(0, 3);
  }

  function fuseBurns(tier, rand) {
    const candidates = fuseCandidates(tier);
    if (candidates.length < 3) return null;
    const drop = new Set(candidates.map(b => b.id));
    save.burns = save.burns.filter(b => !drop.has(b.id));
    if (Array.isArray(save.lockedBurns)) save.lockedBurns = save.lockedBurns.filter(id => !drop.has(id));
    for (const k of Object.keys(save.equipped)) if (drop.has(save.equipped[k])) delete save.equipped[k];
    const forged = makeBurn(tier + 1, rand);
    save.burns.push(forged);
    if (forged.tier >= 3 && !save.achievements.forgemaster) {
      save.achievements.forgemaster = Date.now();
      const bonus = makeBurn(BC.ACHIEVEMENTS.forgemaster.reward, rand);
      save.burns.push(bonus);
      forged.honourBurn = bonus;
    }
    persist();
    return forged;
  }

  function rerollBurn(id, rand) {
    const b = save.burns.find(x => x.id === id);
    if (!b) return false;
    const cost = (b.tier + 1) * 3;
    if ((save.ash || 0) < cost) return false;
    save.ash -= cost;
    const fresh = makeBurn(b.tier, rand, b.id);
    Object.assign(b, { buff: fresh.buff, up: fresh.up, debuff: fresh.debuff, down: fresh.down });
    persist();
    return true;
  }

  function rollBurnOffer(id, rand, lockBuff = false) {
    rand = rand || Math.random;
    const b = save.burns.find(x => x.id === id);
    if (!b) return null;
    const cost = (b.tier + 1) * (lockBuff ? 5 : 3);
    if ((save.ash || 0) < cost) return null;
    save.ash -= cost;
    const keys = Object.keys(BC.BURN_STATS);
    const buff = lockBuff ? b.buff : keys[Math.floor(rand() * keys.length)];
    const other = keys.filter(k => k !== buff);
    const debuff = other[Math.floor(rand() * other.length)];
    const u = BC.BURN_STATS[buff].up, d = BC.BURN_STATS[debuff].down;
    const up = Math.round((u[0] + rand() * (u[1] - u[0])) * BC.TIER_UP[b.tier] * 10) / 10;
    const down = Math.round((d[0] + rand() * (d[1] - d[0])) * BC.TIER_DOWN[b.tier] * 10) / 10;
    persist();
    return { id: b.id, tier: b.tier, buff, up, debuff, down, lockBuff: !!lockBuff, cost };
  }

  function applyBurnOffer(id, offer) {
    const b = save.burns.find(x => x.id === id);
    if (!b || !offer || !Object.hasOwn(BC.BURN_STATS, offer.buff) || !Object.hasOwn(BC.BURN_STATS, offer.debuff) || offer.buff === offer.debuff) return false;
    Object.assign(b, { buff: offer.buff, up: offer.up, debuff: offer.debuff, down: offer.down });
    persist();
    return true;
  }

  /**
   * Pure, once-only battle reward & achievement resolver.
   * Mutates `outcome` with `.resolved = true` and `.rewards` so repeated calls (e.g. a second
   * Retreat confirmation during a transition) can never grant duplicate spoils.
   */
  function resolveBattleRewards(outcome, opts = {}) {
    if (!outcome || outcome.resolved) return outcome?.rewards || [];
    outcome.resolved = true;
    const tribe = opts.tribe || save.tribe;
    const stageIdx = Number.isInteger(opts.stage) ? opts.stage : 0;
    const endless = !!(opts.endless ?? outcome.endless);
    const rand = opts.rand || Math.random;
    const mutators = Array.isArray(opts.mutators)
      ? [...new Set(opts.mutators.filter(id => Object.hasOwn(BC.MUTATORS || {}, id)))]
      : [];
    const activeLineup = Array.isArray(opts.lineup) ? opts.lineup : (tribe ? lineup(tribe) : []);
    outcome.endless = endless;
    outcome.mutators = mutators;
    outcome.rewards = [];
    const st = outcome.stats || {};
    for (const [k, cnt] of Object.entries(st.killedByType || {})) {
      if (Object.hasOwn(BC.ENEMIES, k) && cnt > 0) save.bestiary[k] = (save.bestiary[k] || 0) + cnt;
    }
    if (endless) {
      const waves = st.waves || 1;
      const active = (st.kills || 0) > 0 || (st.deployed || 0) > 0 || Object.values(st.killedByType || {}).some(v => v > 0);
      if (active) save.endless[tribe] = Math.max(save.endless[tribe] || 0, waves);
      const burnCount = active && waves >= 2 ? Math.floor(waves / 2) : 0;
      for (let i = 0; i < burnCount; i++) {
        const b = makeBurn(rollTier(Math.min(9, waves + mutators.length), rand), rand);
        save.burns.push(b);
        outcome.rewards.push({ kind: "burn", burn: b });
      }
      const ashGain = active && waves >= 2 ? (waves - 1) * 2 + Math.floor(waves * mutators.length) : 0;
      if (ashGain > 0) {
        save.ash = (save.ash || 0) + ashGain;
        outcome.rewards.push({ kind: "ash", amount: ashGain });
      }
    } else if (outcome.win) {
      const firstClear = stageIdx === save.progress[tribe];
      if (firstClear) {
        save.progress[tribe] = Math.min(BC.STAGES.length, stageIdx + 1);
        const newUnit = stageIdx + 3 < 10 ? tribeUnits(tribe)[stageIdx + 3] : null;
        if (newUnit) {
          if (!save.newUnits.includes(newUnit)) save.newUnits.push(newUnit);
          outcome.rewards.push({ kind: "unit", name: newUnit });
        }
      }
      const n = firstClear ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const b = makeBurn(rollTier(Math.min(9, stageIdx + mutators.length), rand), rand);
        save.burns.push(b);
        outcome.rewards.push({ kind: "burn", burn: b });
      }
      const mutAsh = mutators.reduce((sum, id) => sum + (BC.MUTATORS[id]?.ash || 0), 0);
      if (mutAsh > 0) {
        save.ash = (save.ash || 0) + mutAsh;
        outcome.rewards.push({ kind: "ash", amount: mutAsh });
      }
    }
    // Achievements — the only source of Cosmic Brands.
    const done = save.achievements;
    const earned = {
      flawless: outcome.win && (st.baseDmg || 0) === 0,
      regicide: !!st.bossKilled,
      tithe: (st.goldEarned || 0) >= 3000,
      tribes: ["offense", "defense", "greed"].every(k => save.progress[k] >= 10),
      endless10: endless && (st.waves || 0) >= 10,
      pact: outcome.win && activeLineup.some(n => BC.UNITS[n]?.tribe && BC.UNITS[n].tribe !== tribe),
      wrath: outcome.win && !endless && mutators.length >= 2,
    };
    for (const [id, ok] of Object.entries(earned)) {
      if (!ok || done[id]) continue;
      done[id] = Date.now();
      const b = makeBurn(BC.ACHIEVEMENTS[id].reward, rand);
      save.burns.push(b);
      outcome.rewards.push({ kind: "achievement", id, burn: b });
    }
    persist();
    return outcome.rewards;
  }

  // -------------------------------------------------------------- assets --
  const images = {};
  const assetWarnings = [];
  const ASSET_TIMEOUT_MS = 8000;
  function loadImageWithRetry(src, timeoutMs = ASSET_TIMEOUT_MS, retries = 1) {
    return new Promise(resolve => {
      const attempt = (left) => {
        const im = new Image();
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          im.onload = im.onerror = null;
          if (!ok && left > 0) return attempt(left - 1);
          resolve({ ok, im });
        };
        const timer = setTimeout(() => { im.src = ""; done(false); }, timeoutMs);
        im.onload = () => done(true);
        im.onerror = () => done(false);
        im.src = src;
      };
      attempt(retries);
    });
  }
  // Images read from disk taint a canvas, and iconURL could not export them, so file:// play
  // takes its sprites from bundled data URLs. A server never needs that file.
  const loadInlineSprites = () => new Promise(resolve => {
    if (window.location?.protocol !== "file:" || window.BC_INLINE_SPRITES) return resolve();
    const script = document.createElement("script");
    const timer = setTimeout(() => { script.onload = script.onerror = null; resolve(); }, ASSET_TIMEOUT_MS);
    script.src = "assets/sprites.inline.js";
    script.onload = script.onerror = () => { clearTimeout(timer); resolve(); };
    document.head.append(script);
  });
  const ICON_GROUPS = new Set(["units", "bases", "enemies", "artifacts"]);
  const rawSheets = {};
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const adler32 = (bytes) => {
    let a = 1, b = 0;
    for (let i = 0; i < bytes.length; i++) {
      a = (a + bytes[i]) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  };
  function bytesFromDataUrl(src) {
    const idx = src.indexOf(";base64,");
    if (idx < 0) return null;
    const bin = atob(src.slice(idx + 8));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function decodePngSheet(bytes) {
    if (!bytes || bytes.length < 24 || typeof DecompressionStream === "undefined") return null;
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 8; i++) if (bytes[i] !== sig[i]) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let off = 8, w = 0, h = 0, bpp = 0, interlace = 0;
    const idats = [];
    while (off + 12 <= bytes.length) {
      const len = view.getUint32(off);
      const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
      if (off + 12 + len > bytes.length) return null;
      const p = off + 8;
      if (type === "IHDR" && len >= 13) {
        w = view.getUint32(p);
        h = view.getUint32(p + 4);
        const depth = bytes[p + 8], ct = bytes[p + 9];
        interlace = bytes[p + 12];
        bpp = depth === 8 ? (ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : ct === 0 ? 1 : 0) : 0;
      } else if (type === "IDAT") {
        idats.push(bytes.subarray(p, p + len));
      } else if (type === "IEND") break;
      off += 12 + len;
    }
    if (!w || !h || !bpp || interlace !== 0 || !idats.length) return null;
    const total = idats.reduce((n, c) => n + c.length, 0);
    const zlib = new Uint8Array(total);
    let zOff = 0;
    for (const c of idats) { zlib.set(c, zOff); zOff += c.length; }
    const stream = new Response(zlib).body.pipeThrough(new DecompressionStream("deflate"));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    const stride = w * bpp;
    if (raw.length < h * (stride + 1)) return null;
    const px = new Uint8Array(h * stride);
    const paeth = (a, b, c) => {
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
    };
    for (let y = 0; y < h; y++) {
      const rowIn = y * (stride + 1), rowOut = y * stride, f = raw[rowIn];
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? px[rowOut + x - bpp] : 0;
        const b = y > 0 ? px[rowOut - stride + x] : 0;
        const c = (x >= bpp && y > 0) ? px[rowOut - stride + x - bpp] : 0;
        let v = raw[rowIn + 1 + x];
        if (f === 1) v = (v + a) & 255;
        else if (f === 2) v = (v + b) & 255;
        else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
        else if (f === 4) v = (v + paeth(a, b, c)) & 255;
        px[rowOut + x] = v;
      }
    }
    if (bpp === 4) return { w, h, rgba: px };
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
      const o = i * 4;
      if (bpp === 3) { rgba[o] = px[j]; rgba[o + 1] = px[j + 1]; rgba[o + 2] = px[j + 2]; rgba[o + 3] = 255; }
      else if (bpp === 2) { rgba[o] = rgba[o + 1] = rgba[o + 2] = px[j]; rgba[o + 3] = px[j + 1]; }
      else { rgba[o] = rgba[o + 1] = rgba[o + 2] = px[j]; rgba[o + 3] = 255; }
    }
    return { w, h, rgba };
  }
  async function loadRawSheet(key, src) {
    try {
      let bytes = null;
      if (src.startsWith("data:")) bytes = bytesFromDataUrl(src);
      else if (typeof fetch === "function") {
        const res = await fetch(src);
        if (res && res.ok) bytes = new Uint8Array(await res.arrayBuffer());
      }
      const sheet = await decodePngSheet(bytes);
      if (sheet) rawSheets[key] = sheet;
    } catch {}
  }
  function encodePngIcon(sheet, frame, size, cell) {
    cell = cell || sheet.h || 32;
    const raw = new Uint8Array(size * (1 + size * 4));
    const sx0 = (frame || 0) * cell;
    for (let y = 0; y < size; y++) {
      const rowOff = y * (1 + size * 4);
      const sy = Math.floor((y * cell) / size);
      if (sy >= sheet.h) continue;
      for (let x = 0; x < size; x++) {
        const sx = sx0 + Math.floor((x * cell) / size);
        if (sx < 0 || sx >= sheet.w) continue;
        const srcOff = (sy * sheet.w + sx) * 4;
        const dstOff = rowOff + 1 + x * 4;
        raw[dstOff] = sheet.rgba[srcOff];
        raw[dstOff + 1] = sheet.rgba[srcOff + 1];
        raw[dstOff + 2] = sheet.rgba[srcOff + 2];
        raw[dstOff + 3] = sheet.rgba[srcOff + 3];
      }
    }
    const maxBlock = 65535;
    const blocks = Math.max(1, Math.ceil(raw.length / maxBlock));
    const zlib = new Uint8Array(2 + blocks * 5 + raw.length + 4);
    zlib[0] = 0x78; zlib[1] = 0x01;
    let zOff = 2, rOff = 0;
    for (let b = 0; b < blocks; b++) {
      const len = Math.min(maxBlock, raw.length - rOff);
      zlib[zOff++] = (b === blocks - 1) ? 1 : 0;
      zlib[zOff++] = len & 0xff; zlib[zOff++] = (len >> 8) & 0xff;
      const nlen = (~len) & 0xffff;
      zlib[zOff++] = nlen & 0xff; zlib[zOff++] = (nlen >> 8) & 0xff;
      zlib.set(raw.subarray(rOff, rOff + len), zOff);
      zOff += len; rOff += len;
    }
    const zView = new DataView(zlib.buffer);
    zView.setUint32(zOff, adler32(raw));
    const chunk = (type, data) => {
      const out = new Uint8Array(12 + data.length);
      const v = new DataView(out.buffer);
      v.setUint32(0, data.length);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
      return out;
    };
    const ihdr = new Uint8Array(13);
    const iView = new DataView(ihdr.buffer);
    iView.setUint32(0, size); iView.setUint32(4, size);
    ihdr[8] = 8; ihdr[9] = 6;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib), chunk("IEND", new Uint8Array(0))];
    const totalLen = parts.reduce((n, p) => n + p.length, 0);
    const png = new Uint8Array(totalLen);
    let pOff = 0;
    for (const p of parts) { png.set(p, pOff); pOff += p.length; }
    let bin = "";
    for (let i = 0; i < png.length; i++) bin += String.fromCharCode(png[i]);
    return "data:image/png;base64," + btoa(bin);
  }

  async function loadAssets(onProgress) {
    const M = window.BC_ASSETS;
    if (!M) throw new Error("assets/manifest.js missing — run tools/build_sprites.py");
    assetWarnings.length = 0;
    await loadInlineSprites();
    const inline = window.BC_INLINE_SPRITES || {};
    const jobs = [];
    for (const group of ["units", "bases", "enemies", "tiles", "keeps", "props", "artifacts"]) {
      for (const [k, v] of Object.entries(M[group] || {})) jobs.push([group, group + ":" + k, inline[v.src] || "assets/" + v.src]);
    }
    let done = 0;
    return Promise.all(jobs.map(([group, key, src]) => Promise.all([
      loadImageWithRetry(src),
      ICON_GROUPS.has(group) ? loadRawSheet(key, src) : Promise.resolve(),
    ]).then(([{ ok, im }]) => {
      images[key] = im;
      if (!ok) assetWarnings.push(key);
      done++;
      onProgress && onProgress(done / jobs.length);
    })));
  }
  const stageLoads = new Map();
  function loadStageArt(index) {
    index %= BC.STAGES.length;
    if (!stageLoads.has(index)) {
      const pending = loadImageWithRetry(`assets/art/stage-${String(index + 1).padStart(2, "0")}.png`).then(({ ok, im }) => {
        if (ok) { images["stage:" + index] = im; return im; }
        stageLoads.delete(index);   // transient failure can retry on next visit
        return null;
      });
      stageLoads.set(index, pending);
    }
    return stageLoads.get(index);
  }

  /** Draw one 32px (or `cell`) frame of a strip. */
  function drawFrame(ctx, key, frame, x, y, scale, flip, cell) {
    const im = images[key];
    if (!im || !im.width) return;
    cell = cell || 32;
    scale = scale || 1;
    const w = cell * scale;
    ctx.save();
    if (flip) { ctx.translate(Math.round(x + w), Math.round(y)); ctx.scale(-1, 1); }
    else ctx.translate(Math.round(x), Math.round(y));
    ctx.drawImage(im, frame * cell, 0, cell, cell, 0, 0, w, w);
    ctx.restore();
  }

  /** A frame as a data-URL icon for DOM buttons (canvas-free when PNG bytes are decoded). */
  const iconCache = {};
  const BLANK_ICON = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  function iconURL(key, frame, size) {
    const id = key + ":" + frame + ":" + size;
    if (iconCache[id]) return iconCache[id];
    const sheet = rawSheets[key];
    if (sheet) return (iconCache[id] = encodePngIcon(sheet, frame, size, 32));
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    drawFrame(g, key, frame, 0, 0, size / 32);
    try { return (iconCache[id] = c.toDataURL()); }
    catch { return (iconCache[id] = BLANK_ICON); }   // a tainted canvas costs an icon, never the game
  }

  // --------------------------------------------------------------- audio --
  const ac = () => BC.audio?.context();
  const noisePool = new WeakMap();
  const sfxStamp = new Map();
  function allowSfx(id, gapMs) {
    if (!gapMs || typeof performance === "undefined") return true;
    const now = performance.now(), prev = sfxStamp.get(id);
    if (prev !== undefined && now > prev && now - prev < gapMs) return false;
    sfxStamp.set(id, now);
    return true;
  }
  function sharedNoise(a) {
    let buf = noisePool.get(a);
    if (!buf) {
      const len = Math.max(8, Math.floor(a.sampleRate * 2));
      buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noisePool.set(a, buf);
    }
    return buf;
  }
  function tone(freq, dur, type, vol, slide, when) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(BC.audio.output("effects"));
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, when, freq, output, type, q) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
    f.type = type || "highpass"; f.frequency.value = freq || 800;
    if (q) f.Q.value = q;
    s.buffer = sharedNoise(a);
    s.loop = dur > 1.8;
    g.gain.setValueAtTime(vol || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(output || BC.audio.output("effects"));
    s.start(t); s.stop(t + dur + 0.02);
  }
  const sfx = {
    drum: (w = 0, pitch = 88, v = 0.42) => {
      tone(pitch, 0.36, "sine", v, 0.46, w);
      tone(pitch * 1.5, 0.16, "triangle", v * 0.24, 0.55, w);
      noise(0.07, v * 0.16, w, 240);
    },
    drums: () => {
      if (!allowSfx("drums", 180)) return;
      [[0, 88, 0.38], [0.17, 78, 0.32], [0.34, 92, 0.36], [0.56, 72, 0.46]].forEach(([w, p, v]) => sfx.drum(w, p, v));
    },
    curtain: () => {
      if (!allowSfx("curtain", 180)) return;
      noise(0.36, 0.075, 0, 540, null, "bandpass", 1.2);
      sfx.drum(0, 84, 0.34);
      sfx.drum(0.16, 68, 0.38);
      tone(528, 0.32, "triangle", 0.032, 1.22, 0.05);
    },
    curtainSoft: () => {
      if (!allowSfx("curtain", 150)) return;
      tone(396, 0.22, "triangle", 0.04, 1.12);
      noise(0.09, 0.028, 0, 900, null, "bandpass", 1.4);
    },
    awaken: () => {
      if (!allowSfx("awaken", 400)) return;
      tone(55, 1.15, "sine", 0.28, 0.96);
      tone(55, 1.05, "sawtooth", 0.065, 1.02);
      tone(82.5, 1.05, "triangle", 0.11, 1.01, 0.04);
      [440, 659.25, 880].forEach((f, i) => tone(f, 0.85, "triangle", 0.055, null, 0.06 + i * 0.07));
      noise(0.5, 0.1, 0.02, 680, null, "bandpass", 0.9);
    },
    select: () => {
      if (!allowSfx("select", 90)) return;
      tone(108, 0.22, "sine", 0.2, 0.52);
      [523.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.65, "triangle", 0.065, null, i * 0.055));
    },
    chime: () => { [880, 1320, 1760].forEach((f, i) => tone(f, 0.9, "triangle", 0.075, null, i * 0.07)); },
    hit: () => {
      if (!allowSfx("hit", 45)) return;
      noise(0.055, 0.055, 0, 1450);
      tone(155, 0.085, "triangle", 0.075, 0.48);
      tone(92, 0.07, "sine", 0.08, 0.55);
    },
    arrow: () => {
      if (!allowSfx("arrow", 50)) return;
      noise(0.075, 0.048, 0, 2400, null, "bandpass", 1.6);
      tone(660, 0.075, "triangle", 0.042, 0.42);
    },
    heal: () => {
      if (!allowSfx("heal", 80)) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.42, "sine", 0.042, null, i * 0.045));
    },
    shield: () => {
      if (!allowSfx("shield", 80)) return;
      tone(293.66, 0.32, "triangle", 0.065, 1.04);
      tone(440, 0.38, "sine", 0.055, null, 0.03);
      tone(880, 0.24, "sine", 0.025, 1.1, 0.05);
    },
    coin: () => {
      if (!allowSfx("coin", 40)) return;
      tone(1480, 0.08, "triangle", 0.05);
      tone(2217, 0.14, "sine", 0.048, null, 0.055);
    },
    deploy: () => {
      if (!allowSfx("deploy", 60)) return;
      tone(196, 0.16, "triangle", 0.12, 1.48);
      sfx.drum(0, 86, 0.36);
    },
    cast: () => {
      if (!allowSfx("cast", 60)) return;
      tone(392, 0.34, "sawtooth", 0.042, 1.85);
      tone(587.33, 0.44, "triangle", 0.06, 1.45, 0.045);
      noise(0.14, 0.035, 0, 1600, null, "bandpass", 1.8);
    },
    die: () => {
      if (!allowSfx("die", 60)) return;
      tone(185, 0.28, "sawtooth", 0.042, 0.34);
      tone(98, 0.24, "sine", 0.075, 0.45);
    },
    boss: () => {
      if (!allowSfx("boss", 400)) return;
      tone(65.4, 1.15, "sawtooth", 0.085, 0.92);
      tone(98, 1.05, "triangle", 0.11, 0.96, 0.08);
      tone(43.65, 1.25, "sine", 0.22, 0.88);
      sfx.drums();
    },
    razed: () => {
      noise(0.95, 0.2, 0, 120);
      noise(0.45, 0.1, 0.08, 420, null, "lowpass", 0.9);
      tone(62, 0.95, "sine", 0.32, 0.35);
      tone(124, 0.48, "sawtooth", 0.075, 0.4);
    },
    ach: () => { [587.33, 783.99, 987.77, 1174.66].forEach((f, i) => tone(f, 0.8, "triangle", 0.08, null, i * 0.08)); },
    win: () => {
      [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(f, 0.68, "triangle", 0.115, null, i * 0.14));
      tone(196, 0.9, "sine", 0.18, null, 0.02);
      sfx.drums();
    },
    lose: () => {
      [392, 349.23, 293.66, 220].forEach((f, i) => {
        tone(f, 0.72, "triangle", 0.07, 0.96, i * 0.2);
        tone(f * 0.5, 0.75, "sine", 0.09, 0.94, i * 0.2);
      });
    },
    click: () => {
      if (!allowSfx("click", 28)) return;
      tone(195, 0.055, "triangle", 0.07, 0.52);
      tone(740, 0.028, "sine", 0.026, 0.76);
      noise(0.024, 0.022, 0, 1800);
    },
    // Intro cinematic beat cues
    march: () => {
      if (!allowSfx("march", 250)) return;
      [0, 0.42, 0.84].forEach((w, i) => {
        tone(66 - i * 3, 0.3, "sine", 0.24, 0.54, w);
        noise(0.085, 0.05, w + 0.02, 1350, null, "bandpass", 2.0);
      });
    },
    plunge: () => {
      tone(146.83, 1.35, "sine", 0.1, 0.92);
      tone(73.42, 1.55, "triangle", 0.13, 0.84, 0.05);
      noise(0.95, 0.11, 0.03, 420, null, "lowpass", 1.1);
    },
    horn: () => {
      tone(65.41, 1.4, "sawtooth", 0.075, 0.98);
      tone(98.0, 1.32, "sawtooth", 0.055, 0.99, 0.06);
      tone(32.7, 1.55, "sine", 0.22, 0.95);
    },
    chord: () => {
      [196, 293.66, 392, 587.33].forEach((f, i) => tone(f, 1.2, i === 0 ? "sine" : "triangle", i === 0 ? 0.16 : 0.07, null, i * 0.085));
      sfx.drum(0, 74, 0.34);
    },
    // The title landing: a low hammer blow with a spray of sparks.
    strike: () => { tone(78, 0.7, "sine", 0.34, 0.45); tone(156, 0.3, "triangle", 0.1, 0.5); noise(0.45, 0.14, 0, 2400); },
    thunder: () => {
      noise(0.16, 0.15, 0, 1500);
      noise(1.7, 0.22, 0.04, 85, null, "lowpass", 0.8);
      tone(52, 1.8, "sawtooth", 0.095, 0.5, 0.02);
      tone(38, 2.2, "sine", 0.3, 0.6, 0.1);
    },
  };

  // Tribe & biome ambience (BC Main Menu: "ambient sounds that match the tribe's aesthetic").
  let amb = null;
  const retiringAmbience = new Set();
  function ambience(tribe, immediate = false) {
    if (immediate) for (const cleanup of retiringAmbience) cleanup();
    if (document.hidden || !save.settings.sound || !save.settings.ambience || !save.settings.masterVolume || !save.settings.ambienceVolume) tribe = null;
    if (amb && amb.tribe === tribe) return;
    if (amb) { amb.stop(immediate); amb = null; }
    if (!tribe || !save.settings.ambience) return;
    const a = ac(); if (!a) return;
    const out = a.createGain();
    out.gain.setValueAtTime(0.0001, a.currentTime);
    out.gain.exponentialRampToValueAtTime(0.5, a.currentTime + 2);
    out.connect(BC.audio.output("ambient"));
    const nodes = [], timers = [];
    const loopNoise = (type, freq, q, vol) => {
      const len = a.sampleRate * 4, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      const src = a.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = a.createGain(); g.gain.value = vol;
      src.connect(f).connect(g).connect(out); src.start();
      nodes.push(src);
      return { f, g };
    };
    const sweep = (target, rate, depth) => {
      const lfo = a.createOscillator(), lg = a.createGain();
      lfo.frequency.value = rate; lg.gain.value = depth;
      lfo.connect(lg).connect(target); lfo.start();
      nodes.push(lfo);
    };
    const drone = (freq, vol) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = "sine"; o.frequency.value = freq; g.gain.value = vol;
      sweep(g.gain, 0.07, vol * 0.6);
      o.connect(g).connect(out); o.start();
      nodes.push(o);
    };
    const pling = (freqs, vol, every) => timers.push(setInterval(() => {
      if (Math.random() < 0.5) return;
      const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
      o.frequency.value = freqs[Math.floor(Math.random() * freqs.length)];
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      o.connect(g).connect(out); o.start(t); o.stop(t + 1.3);
    }, every));
    if (tribe === "loading") {                  // sanctuary brazier: deep hearth resonance + soft ember crackle
      loopNoise("lowpass", 240, 0.8, 0.24); drone(44, 0.045); drone(66, 0.02);
      timers.push(setInterval(() => { if (Math.random() < 0.55) noise(0.028, 0.035 + Math.random() * 0.035, 0, 2300, out); }, 190));
    } else if (tribe === "intro") {             // the river in the rain: downpour, current, a dark hum
      loopNoise("bandpass", 3200, 0.5, 0.2); loopNoise("lowpass", 260, 0.8, 0.3); drone(41, 0.05);
    } else if (tribe === "battle:canopy") {     // Bloodwood canopy: rustling crimson leaves + eerie chimes
      const breeze = loopNoise("bandpass", 760, 0.9, 0.2);
      sweep(breeze.f.frequency, 0.09, 220);
      pling([1174.7, 1396.9, 1760], 0.018, 2200);
    } else if (tribe === "battle:lava") {       // Obsidian Wastes: magma rumble + fissure sparks
      loopNoise("lowpass", 190, 0.9, 0.36); drone(46, 0.05);
      timers.push(setInterval(() => { if (Math.random() < 0.65) noise(0.035, 0.045 + Math.random() * 0.05, 0, 2200, out); }, 150));
    } else if (tribe === "battle:marsh") {      // Sanguine Marshes: low mire wind + hollow water drips
      const mire = loopNoise("bandpass", 340, 2.2, 0.16);
      sweep(mire.f.frequency, 0.08, 90);
      pling([659.3, 880, 987.8], 0.022, 1500);
    } else if (tribe === "battle:tide") {       // Abyssal Shore: rolling inward surf + deep undertow
      const surf = loopNoise("bandpass", 520, 0.8, 0.24);
      sweep(surf.f.frequency, 0.14, 240);
      sweep(surf.g.gain, 0.14, 0.1);
      drone(49, 0.04);
    } else if (tribe === "battle:fort") {       // Iron Fortress: foundry furnace roar + distant iron clinks
      loopNoise("lowpass", 230, 1.1, 0.3); drone(55, 0.048);
      pling([1480, 2217.5], 0.018, 2400);
    } else if (tribe === "battle:blizzard") {   // Shadow Peaks: howling mountain gale
      const gale = loopNoise("bandpass", 1120, 2.6, 0.2);
      sweep(gale.f.frequency, 0.18, 420);
      loopNoise("lowpass", 280, 0.7, 0.18);
    } else if (tribe === "battle:sandstorm") {  // Crimson Desert: scouring bone-sand wind
      const sand = loopNoise("bandpass", 1600, 1.4, 0.2);
      sweep(sand.f.frequency, 0.12, 380);
      loopNoise("highpass", 2600, 0.7, 0.07);
    } else if (tribe === "battle:throne") {     // Spirit Vale: spectral choir fifths + cold wind
      const spirit = loopNoise("bandpass", 620, 2.2, 0.14);
      sweep(spirit.f.frequency, 0.08, 180);
      drone(55, 0.048); drone(82.41, 0.026);
      pling([1318.5, 1568, 1975.5], 0.018, 2500);
    } else if (tribe === "offense") {           // fire pits: low roar + crackle
      loopNoise("lowpass", 300, 0.7, 0.35); drone(49, 0.05);
      timers.push(setInterval(() => { if (Math.random() < 0.6) noise(0.03, 0.05 + Math.random() * 0.05, 0, 2500, out); }, 140));
    } else if (tribe === "defense") {           // river through the forest + wind
      loopNoise("bandpass", 900, 0.6, 0.25);
      const wind = loopNoise("bandpass", 400, 3, 0.12);
      sweep(wind.f.frequency, 0.1, 250);
      pling([1760, 2093, 2349], 0.02, 1900);
    } else {                                    // treasure cave: drips + coin glints
      drone(55, 0.05); loopNoise("lowpass", 200, 1, 0.15);
      pling([1200, 1500, 1800, 2600], 0.035, 900);
    }
    amb = { tribe, stop: (immediate) => {
      let cleanupTimer;
      const cleanup = () => {
        clearTimeout(cleanupTimer);
        nodes.forEach(n => { try { n.stop(); } catch (e) { /* already */ } n.disconnect(); });
        out.disconnect();
        retiringAmbience.delete(cleanup);
      };
      timers.forEach(clearInterval);
      out.gain.cancelScheduledValues(a.currentTime);
      if (immediate || a.state !== "running") { cleanup(); return; }
      out.gain.setTargetAtTime(0.0001, a.currentTime, 0.4);
      retiringAmbience.add(cleanup);
      cleanupTimer = setTimeout(cleanup, 1500);
    } };
  }
  // Tribe & intro narration: plays pre-recorded MP3 clips from NARRATION_CLIPS when registered,
  // falling back automatically to browser speechSynthesis when unavailable or on error.
  // Bundled narrator clips (regenerate with tools/build_narration.py); lines
  // without a registered clip fall back to speechSynthesis in narrate() below.
  const NARRATION_CLIPS = {
    "intro:0": "assets/voice/narrator-intro-0.mp3",
    "intro:1": "assets/voice/narrator-intro-1.mp3",
    "intro:2": "assets/voice/narrator-intro-2.mp3",
    "intro:3": "assets/voice/narrator-intro-3.mp3",
    "intro:4": "assets/voice/narrator-intro-4.mp3",
    "intro:5": "assets/voice/narrator-intro-5.mp3",
    "tribe:offense": "assets/voice/narrator-tribe-offense.mp3",
    "tribe:defense": "assets/voice/narrator-tribe-defense.mp3",
    "tribe:greed": "assets/voice/narrator-tribe-greed.mp3",
  };
  let utterance = null, narrationAudio = null, pendingVoice = null, narrateWatchdog = null;
  function cancelNarration() {
    utterance = null;
    if (narrationAudio) {
      const a = narrationAudio;
      narrationAudio = null;
      a.pause();
      try { a.currentTime = 0; } catch {}
    }
    clearTimeout(narrateWatchdog); narrateWatchdog = null;
    if (pendingVoice) { pendingVoice(); pendingVoice = null; }
    if (window.speechSynthesis) speechSynthesis.cancel();
    BC.audio?.duckNarration(false);
  }
  /** True from the moment a line is queued until it finishes or is cancelled. */
  const narrating = () => utterance !== null || narrationAudio !== null;
  function speakTts(text) {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    utterance = u;
    u.pitch = 0.1; u.rate = 0.72; u.volume = 0.9 * save.settings.masterVolume;
    const finishUtterance = () => {
      if (utterance !== u) return;
      clearTimeout(narrateWatchdog); narrateWatchdog = null;
      utterance = null; BC.audio?.duckNarration(false);
    };
    u.onstart = () => {
      if (utterance !== u) return;
      BC.audio?.duckNarration(true);
      clearTimeout(narrateWatchdog);
      narrateWatchdog = setTimeout(finishUtterance, Math.max(4000, text.length * 160 + 2500));
    };
    u.onend = u.onerror = finishUtterance;
    const speak = () => {
      if (utterance !== u) return;
      if (pendingVoice) { pendingVoice(); pendingVoice = null; }
      const voices = speechSynthesis.getVoices();
      u.voice = voices.find(v => /male|daniel|fred|david|george/i.test(v.name) && /^en/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null;
      speechSynthesis.speak(u);
    };
    if (speechSynthesis.getVoices().length) speak();
    else {
      // Some browsers never announce voices; retain a bounded default fallback.
      const ready = () => { if (speechSynthesis.getVoices().length) speak(); };
      const timer = setTimeout(speak, 1000);
      speechSynthesis.addEventListener("voiceschanged", ready);
      pendingVoice = () => { clearTimeout(timer); speechSynthesis.removeEventListener("voiceschanged", ready); };
    }
  }
  function narrate(text, clipKey) {
    if (document.hidden || !save.settings.sound || !save.settings.masterVolume || !save.settings.narration) return;
    cancelNarration();
    const clip = (clipKey && NARRATION_CLIPS[clipKey]) || NARRATION_CLIPS[text];
    if (clip && typeof Audio === "function") {
      const el = new Audio(clip);
      narrationAudio = el;
      el.volume = Math.min(1, 0.9 * save.settings.masterVolume);
      const finishAudio = () => {
        if (narrationAudio !== el) return;
        clearTimeout(narrateWatchdog); narrateWatchdog = null;
        narrationAudio = null;
        try { el.pause(); } catch {}
        BC.audio?.duckNarration(false);
      };
      const fallback = () => {
        if (narrationAudio !== el) return;
        finishAudio();
        speakTts(text);
      };
      el.addEventListener("ended", finishAudio, { once: true });
      el.addEventListener("error", fallback, { once: true });
      BC.audio?.duckNarration(true);
      narrateWatchdog = setTimeout(finishAudio, Math.max(5000, text.length * 160 + 3000));
      el.play().catch(fallback);
      return;
    }
    speakTts(text);
  }

  function validateData() {
    const errs = [];
    for (const [id, t] of Object.entries(BC.TRIBES)) {
      if (!t.name || !t.spell || typeof t.spell.run !== "function") errs.push(`Tribe ${id} missing spell`);
    }
    for (const [name, u] of Object.entries(BC.UNITS)) {
      if (!Object.hasOwn(BC.TRIBES, u.tribe)) errs.push(`Unit ${name} has unknown tribe ${u.tribe}`);
      if (!BC.LORE[name]) errs.push(`Unit ${name} missing lore`);
      if (!u.ability || typeof u.ability.run !== "function") errs.push(`Unit ${name} missing ability`);
      if (u.ability?.autoReady && typeof u.ability.autoReady !== "function") errs.push(`Unit ${name} invalid autoReady`);
      for (const k of Object.keys(BC.BURN_STATS)) if (!Number.isFinite(u.stats[k])) errs.push(`Unit ${name} missing stat ${k}`);
    }
    BC.STAGES.forEach((s, i) => {
      if (!s.name || !s.tile || !s.keep) errs.push(`Stage ${i} missing metadata`);
      if (!Array.isArray(s.pool) || !s.pool.length) errs.push(`Stage ${i} empty pool`);
      for (const e of (s.pool || [])) if (!Object.hasOwn(BC.ENEMIES, e)) errs.push(`Stage ${i} unknown enemy ${e}`);
      if (s.midBoss && !Object.hasOwn(BC.ENEMIES, s.midBoss)) errs.push(`Stage ${i} unknown midBoss ${s.midBoss}`);
      if (s.boss && !Object.hasOwn(BC.ENEMIES, s.boss)) errs.push(`Stage ${i} unknown boss ${s.boss}`);
    });
    (BC.INTRO || []).forEach((b, i) => {
      if (b.voice && !NARRATION_CLIPS[`intro:${i}`]) errs.push(`Intro beat ${i} has narration but no registered clip`);
    });
    for (const id of Object.keys(BC.TRIBES)) {
      if (!NARRATION_CLIPS[`tribe:${id}`]) errs.push(`Tribe ${id} missing narration clip`);
    }
    return errs;
  }

  Object.assign(BC, {
    save, persist, resetSave, exportSave, importSave, normalizeSave, validateData,
    tribeUnits, unlockedUnits, mercenaryUnits, lineup, addToLineup, fillLineup, savePreset, loadPreset,
    advanceTutorial, skipTutorial, resetTutorial, makeRng,
    makeBurn, rollTier, unitStats, burnText, burnWastedStats, burnFreeDebuff, burnQuality, isBurnLocked, toggleBurnLock, salvageBurn, salvageUnboundByTier, salvageBurnsByIds, fuseCandidates, fuseBurns, rerollBurn, rollBurnOffer, applyBurnOffer, resolveBattleRewards,
    images, assetWarnings, loadImageWithRetry, loadAssets, loadStageArt, drawFrame, iconURL, sfx, ambience, NARRATION_CLIPS, narrate, narrating, cancelNarration,
  });
})();
