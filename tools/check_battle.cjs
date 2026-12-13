// Headless checks of the battle simulation's mathematics. Run: node tools/check_battle.cjs
"use strict";
const assert = require("node:assert/strict");
const { BC, mockCanvas, noop } = require("./headless.cjs");

const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected} ±${tolerance}, got ${actual}`);
const battle = (opts = {}) => new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, lineup: BC.tribeUnits("greed").slice(0, 5), onEnd: noop, seed: 1, ...opts });

// ---- the random number generator (#8) ----------------------------------------
{
  const b = battle({ seed: 1234567 });
  const draws = Array.from({ length: 200000 }, () => b.rnd());
  assert.ok(draws.every(u => u >= 0 && u < 1), "Draws stay in [0, 1)");
  assert.ok(new Set(draws).size > 199000, `A long stream must not cycle (only ${new Set(draws).size} distinct of 200000)`);
  // Uniformity: chi-square against the 0.1% critical value for k-1 degrees of freedom (Wilson-Hilferty).
  const chiSquareCritical = (df) => { const z = 3.09; return df * (1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df))) ** 3; };
  for (const k of [2, 3, 4, 5, 6, 10, 16]) {
    const g = battle({ seed: 42 + k }), counts = new Array(k).fill(0), n = 200000;
    for (let i = 0; i < n; i++) counts[g.rnd(k)]++;
    const chi = counts.reduce((sum, c) => sum + (c - n / k) ** 2 / (n / k), 0);
    assert.ok(chi < chiSquareCritical(k - 1), `rnd(${k}) is not uniform: chi-square ${chi.toFixed(1)}`);
    assert.ok(counts.every(c => c > 0));
  }
  // Independence: successive draws and low bits are uncorrelated.
  const mean = draws.reduce((a, c) => a + c, 0) / draws.length;
  let cov = 0, variance = 0;
  for (let i = 0; i < draws.length - 1; i++) { cov += (draws[i] - mean) * (draws[i + 1] - mean); variance += (draws[i] - mean) ** 2; }
  near(cov / variance, 0, 0.01, "Lag-1 serial correlation");
  near(mean, 0.5, 0.005, "Mean");
  const b2 = battle({ seed: 7 }), bits = new Array(8).fill(0);
  for (let i = 0; i < 80000; i++) { const v = Math.floor(b2.rnd() * 4294967296); for (let k = 0; k < 8; k++) bits[k] += (v >>> k) & 1; }
  bits.forEach((c, k) => near(c / 80000, 0.5, 0.01, `Low bit ${k} balance`));
}
{
  // A seed fully determines the stream, and nearby seeds do not share one.
  const stream = (seed) => { const b = battle({ seed }); return Array.from({ length: 64 }, () => b.rnd(1000)); };
  assert.deepEqual(stream(5), stream(5), "The same seed repeats exactly");
  assert.notDeepEqual(stream(5), stream(6), "Adjacent seeds differ");
  const a = stream(5), c = stream(6);
  assert.ok(a.filter((v, i) => v === c[i]).length < 4, "Adjacent seeds are not correlated");
  // Cosmetic draws must not disturb gameplay draws: floating text cannot change an outcome.
  const plain = battle({ seed: 9 }), noisy = battle({ seed: 9 });
  const foe = noisy.spawnEnemy("collector"); plain.spawnEnemy("collector");
  for (let i = 0; i < 25; i++) noisy.dealDamage(null, foe, 1, true);
  assert.deepEqual(Array.from({ length: 16 }, () => noisy.rnd(1000)), Array.from({ length: 16 }, () => plain.rnd(1000)), "Damage numbers must not consume gameplay randomness");
}
console.log("[OK] RNG: exact range, no short cycle, uniform (chi-square), uncorrelated, reproducible, cosmetics separated");

// ---- a fresh seed for every battle (#10) -------------------------------------
{
  const seeds = new Set(Array.from({ length: 50 }, () => { const b = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 3, lineup: [], onEnd: noop }); return b.seed; }));
  assert.ok(seeds.size >= 49, "Battles without a chosen seed start differently");
  const firstFoes = (seed) => { const b = battle({ stage: 5, seed }); return Array.from({ length: 12 }, () => b.stage.pool[b.rnd(b.stage.pool.length)]).join(); };
  assert.equal(firstFoes(11), firstFoes(11), "A chosen seed reproduces its battle");
  assert.notEqual(firstFoes(11), firstFoes(12));
}
console.log("[OK] Every battle has its own seed, and a chosen seed reproduces it");

// ---- results cannot depend on the frame rate (#9) ----------------------------
{
  const STEPS = 3600;
  // Drives the real frame loop at a display rate and captures the state at one exact simulation step.
  const run = (hz, speed = 1, jitter = 0) => {
    const b = battle({ tribe: "offense", stage: 5, lineup: BC.tribeUnits("offense").slice(0, 5), seed: 2024, autocast: true, speed });
    b.gold = 2500;
    for (let i = 0; i < 5; i++) b.deploy(i);
    let steps = 0, snapshot = null;
    const update = b.update;
    b.update = function (dt) {
      update.call(this, dt);
      if (++steps === STEPS) snapshot = JSON.stringify({ t: this.t, gold: this.gold, player: this.player.hp, keep: this.enemy.hp, stats: this.stats, xs: this.ents.map(e => [e.name, e.x, e.hp]) });
    };
    let now = b._last, i = 0;
    while (snapshot === null && !b.over && i < 500000) { now += (1000 / hz) * (1 + jitter * Math.sin(i++ * 12.9898)); b.loop(now); }
    b.destroy();
    return snapshot;
  };
  const reference = run(60);
  assert.ok(reference, "The reference battle reached the comparison point");
  for (const [hz, speed, jitter] of [[144, 1, 0], [240, 1, 0], [30, 1, 0], [20, 1, 0], [11, 1, 0], [60, 2, 0], [60, 3, 0], [37, 2, 0], [60, 1, 0.45], [5, 1, 0]]) {
    assert.equal(run(hz, speed, jitter), reference, `Battle state diverged at ${hz} Hz, ${speed}x, jitter ${jitter}`);
  }
}
{
  // The attack rate is exactly what the stat says, whatever the step size.
  for (const dt of [BC.BATTLE_STEP, 1 / 30, 0.05, 0.1]) {
    const b = battle();
    const e = { kind: "unit", side: "player", dir: 1, atkT: 0, status: {}, s: { atkspd: 1.2, dmg: 1, range: 22 }, x: 100, yOff: 0, anim: "idle", animT: 0 };
    const foe = { kind: "enemy", side: "enemy", hp: 1e9, status: {}, shield: 0, s: { def: 0, hp: 1e9 }, x: 110, yOff: 0, flash: 0 };
    let hits = 0;
    b.dealDamage = () => { hits++; return 1; };
    for (let t = 0; t < 100 - dt / 2; t += dt) b.attack(e, dt, foe);
    near(hits, 120, 1, `Attacks in 100s at 1.2/s, step ${dt}`);
  }
}
console.log("[OK] Battle state is identical at every frame rate and speed, and attack rates are exact");

// ---- status effects (#11) ----------------------------------------------------
{
  const b = battle();
  const foe = b.spawnEnemy("golem"); foe.base.hp = foe.s.hp = foe.hp = 1e6;
  b.status(foe, "slow", 5, 0.6);
  b.status(foe, "slow", 2, 0.3);
  assert.equal(foe.status.slow.v, 0.6, "A weaker slow must not replace a stronger one");
  assert.equal(foe.status.slow.t, 5, "A shorter reapplication must not cut the duration");
  b.status(foe, "slow", 8, 0.1);
  assert.deepEqual([foe.status.slow.v, foe.status.slow.t], [0.6, 8], "The longest duration stands");
  b.status(foe, "slow", 1, 0.8);
  assert.equal(foe.status.slow.v, 0.8, "A stronger effect takes over");

  // Reapplying poison faster than it ticks must not stop it ticking.
  const victim = b.spawnEnemy("golem"); victim.base.hp = victim.s.hp = victim.hp = 1e6;
  b.stage = Object.assign({}, b.stage, { hazard: null });
  const hp = victim.hp, dt = 1 / 60;
  for (let i = 0; i < 300; i++) { if (i % 12 === 0) b.status(victim, "poison", 3, 10); b.updateEnt(victim, dt); }
  near(hp - victim.hp, 50, 5, "Five seconds of 10/s poison under constant reapplication");
}
{
  // Damage over time is credited to its caster.
  const b = battle({ tribe: "offense", lineup: ["Serpent Charmer"] });
  const u = b.spawnUnit("Serpent Charmer", b.slots[0].stats, 200); u.abT = 0;
  const foe = b.spawnEnemy("golem"); foe.x = 210; foe.base.hp = foe.s.hp = foe.hp = 1e6;
  assert.equal(b.cast(u, true), true);
  const before = b.stats.dmg;
  for (let i = 0; i < 120; i++) b.updateEnt(foe, 1 / 60);
  assert.ok(b.stats.dmg > before, "Poison damage counts toward the caster's total");
  // A foe killed by poison credits the caster.
  const stacker = b.spawnUnit("Bloodthirsty Warlord", BC.unitStats("Bloodthirsty Warlord", "offense"), 200);
  const weak = b.spawnEnemy("collector"); weak.hp = 1;
  b.status(weak, "burn", 3, 10, stacker);
  for (let i = 0; i < 60; i++) if (!weak.dead) b.updateEnt(weak, 1 / 60);
  assert.equal(weak.dead, true);
  assert.equal(stacker.kills, 1, "A kill by damage over time counts for its caster");
}
console.log("[OK] Status effects: strongest and longest win, ticks survive reapplication, caster gets the credit");

// ---- rules text matches the code (#12) ---------------------------------------
{
  // Ability Speed is a rate: +f% divides the cooldown by 1+f, and -f% divides it by 1-f.
  const statsWith = (buff, up, debuff, down) => {
    BC.resetSave();
    BC.save.burns.push({ id: 1, tier: 0, buff, up, debuff, down });
    BC.save.equipped["Baron"] = 1;
    return BC.unitStats("Baron", "greed");
  };
  const cooldown = BC.unitStats("Baron", "greed", true).abspd;
  near(statsWith("abspd", 25, "hp", 5).abspd, cooldown / 1.25, 1e-9, "+25% Ability Speed");
  near(statsWith("hp", 5, "abspd", 20).abspd, cooldown / 0.8, 1e-9, "-20% Ability Speed");
  BC.resetSave();

  // Mirror Host's text states each decoy's life.
  assert.match(BC.UNITS["Illusion Weaver"].ability.desc, /4x ability power life/);
  const b = battle({ tribe: "defense", lineup: ["Illusion Weaver"] });
  const weaver = b.spawnUnit("Illusion Weaver", b.slots[0].stats, 100);
  BC.UNITS["Illusion Weaver"].ability.run(b, weaver);
  const decoys = b.ents.filter(e => e.kind === "decoy");
  assert.equal(decoys.length, 2);
  decoys.forEach(d => assert.equal(d.hp, weaver.s.abpwr * 4));

  // Crown Levy's stated range matches what it pays at both ends.
  assert.match(BC.UNITS["Baron"].ability.desc, /10 gold plus 10% of your purse \(90 at most\)/);
  const levy = battle({ lineup: ["Baron"] });
  const baron = levy.spawnUnit("Baron", levy.slots[0].stats, 100);
  levy.gold = 0; levy.stats.goldEarned = 0;
  BC.UNITS["Baron"].ability.run(levy, baron);
  assert.equal(levy.gold, 10);
  levy.gold = 2000;
  BC.UNITS["Baron"].ability.run(levy, baron);
  assert.equal(levy.gold, 2090);
}
console.log("[OK] Rules text: Ability Speed mathematics, Mirror Host life and Crown Levy gold match their descriptions");

// ---- Endless mode (#13) ------------------------------------------------------
{
  const spawned = [], waves = [];
  const b = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, endless: true, lineup: [], onEnd: noop, seed: 3, announce: msg => spawned.push(msg), onWave: wave => waves.push(wave) });
  b.t = 120;   // past the opening, when a wave's champion arrives as the wave begins
  const championsOf = (name) => spawned.filter(m => m.includes(name)).length;
  for (let wave = 2; wave <= 16; wave++) { b.advanceEndlessWave(false); b.updateSpawner(BC.BATTLE_STEP); }
  assert.deepEqual(waves, Array.from({ length: 15 }, (_, i) => i + 2), "Every wave reached is reported as it happens");
  assert.equal(championsOf("Drowned Warden"), 2, "A biome's champion returns with its biome (waves 5 and 15)");
  assert.equal(championsOf("Foundry Colossus"), 2, "A biome's champion returns with its biome (waves 6 and 16)");
}
console.log("[OK] Endless: champions return with their biome, and each new wave is reported immediately");

// ---- Data integrity, burn preview, safer forging, save transfer, text cap ----
{
  assert.deepEqual(BC.validateData(), [], "All units, enemies, stages, and tribes pass data integrity checks");

  BC.resetSave();
  const baseBaron = BC.unitStats("Baron", "greed", true);
  const preview = BC.unitStats("Baron", "greed", { buff: "hp", up: 20, debuff: "def", down: 10 });
  near(preview.hp, baseBaron.hp * 1.2, 1e-6, "unitStats previews arbitrary burn without equipping");
  assert.deepEqual(BC.burnWastedStats("Warbeast Drummer", { buff: "abpwr", up: 15, debuff: "hp", down: 5 }), ["Ability Power"]);
  assert.deepEqual(BC.burnWastedStats("Baron", { buff: "abpwr", up: 15, debuff: "hp", down: 5 }), []);
  for (const [name, unit] of Object.entries(BC.UNITS)) {
    const readsAbpwr = /\bs\.abpwr\b/.test(unit.ability.run.toString());
    if (unit.stats.abpwr > 0) assert.ok(readsAbpwr, `${name} lists abpwr=${unit.stats.abpwr} without reading u.s.abpwr`);
    else assert.deepEqual(BC.burnWastedStats(name, { buff: "abpwr", up: 15, debuff: "hp", down: 5 }), ["Ability Power"]);
  }

  // Safer forging: consumes 3 weakest unbound burns, never touches equipped burns
  BC.save.burns = [
    { id: 1, tier: 0, buff: "hp", up: 12, debuff: "def", down: 3 },
    { id: 2, tier: 0, buff: "hp", up: 6, debuff: "def", down: 5 },
    { id: 3, tier: 0, buff: "hp", up: 15, debuff: "def", down: 2 }, // strongest unbound: kept
    { id: 4, tier: 0, buff: "hp", up: 8, debuff: "def", down: 4 },
    { id: 5, tier: 0, buff: "hp", up: 5, debuff: "def", down: 5 },  // equipped: protected
  ];
  BC.save.equipped["Baron"] = 5;
  BC.save.nextId = 6;
  const cands = BC.fuseCandidates(0).map(b => b.id).sort((a, b) => a - b);
  assert.deepEqual(cands, [1, 2, 4], "fuseCandidates picks the 3 weakest unbound burns");
  const forged = BC.fuseBurns(0, () => 0.5);
  assert.equal(forged.tier, 1);
  assert.ok(BC.save.burns.some(b => b.id === 3), "Strongest unbound burn survives forging");
  assert.ok(BC.save.burns.some(b => b.id === 5), "Equipped burn is protected from forging");

  // Save export/import round trip and invalid import protection
  BC.save.ash = 77;
  const exported = BC.exportSave();
  assert.equal(BC.importSave("not json").ok, false, "Malformed JSON is rejected");
  assert.equal(BC.importSave(JSON.stringify({ v: 999, progress: {} })).ok, false, "Newer save version is rejected");
  assert.equal(BC.importSave(JSON.stringify({ foo: "bar" })).ok, false, "Unrelated JSON object is rejected");
  assert.equal(BC.save.ash, 77, "Failed import leaves current save untouched");
  BC.resetSave();
  assert.equal(BC.save.ash, 0);
  assert.equal(BC.importSave(exported).ok, true, "Valid exported save imports cleanly");
  assert.equal(BC.save.ash, 77, "Imported save restores ash");
  BC.resetSave();

  // Floating text merge & cap
  const b = battle({ lineup: ["Baron"] });
  b.text(100, 150, "20", "#fff3d6");
  b.text(104, 152, "15", "#fff3d6");
  const texts = b.fx.filter(f => f.kind === "text");
  assert.equal(texts.length, 1, "Nearby same-color numeric texts merge");
  assert.equal(texts[0].s, "35");
  for (let i = 0; i < 45; i++) b.text(20 + i * 20, 100 + (i % 2) * 30, String(i + 1), "#ff6b6b");
  assert.ok(b.fx.filter(f => f.kind === "text").length <= 32, "Floating text count is capped at 32");

  // Full-HP healBase skips spam text; finish() forces a final HUD snapshot.
  let forcedHud = false;
  const hb = battle({ lineup: ["Baron"], onHud: (_, force) => { if (force) forcedHud = true; } });
  hb.fx.length = 0;
  hb.healBase(hb.player, 100);
  assert.equal(hb.fx.filter(f => f.kind === "text").length, 0, "Full-HP healBase produces no floating text");
  hb.player.hp -= 40;
  hb.healBase(hb.player, 100);
  assert.equal(hb.fx.find(f => f.kind === "text")?.s, "+40", "Damaged healBase shows actual repaired HP");
  hb.finish(true);
  assert.equal(forcedHud, true, "finish() forces a final HUD refresh");
  hb.destroy();

  // Spuea Bulwark keeps its barricade defense; Royal Bribe ignores champions and clears DoTs; Shadowstalker does not one-shot bosses.
  const bulwark = new BC.Battle(mockCanvas(), { tribe: "defense", stage: 0, lineup: ["Totem Shieldbearer"], onEnd: noop });
  bulwark.deploy(0);
  bulwark.castSpell(false);
  const wall = bulwark.ents.find(e => e.kind === "decoy");
  assert.equal(wall.s.def, 18, "Spuea Bulwark barricade retains its defense stat");
  bulwark.destroy();

  const bribe = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 5, lineup: ["Golden Totemist"], onEnd: noop });
  const champ = bribe.spawnEnemy("golem", { championName: "Foundry Colossus" });
  const regular = bribe.spawnEnemy("collector");
  bribe.status(regular, "poison", 5, 20);
  bribe.status(regular, "slow", 4, 0.5);
  assert.equal(bribe.castSpell(false), true);
  assert.equal(champ.side, "enemy", "Royal Bribe must not convert mid-boss champions");
  assert.equal(regular.side, "player", "Royal Bribe converts regular enemies");
  assert.equal(regular.status.poison, undefined, "Royal Bribe clears hostile DoTs on converted allies");
  assert.equal(regular.status.slow, undefined, "Royal Bribe clears slow on converted allies");
  bribe.destroy();

  const stalk = new BC.Battle(mockCanvas(), { tribe: "offense", stage: 9, lineup: ["Shadowstalker"], onEnd: noop });
  const sin = stalk.spawnUnit("Shadowstalker", stalk.slots[0].stats, 200); sin.abT = 0;
  const king = stalk.spawnEnemy("king", { x: 240 });
  king.hp = king.s.hp * 0.2;
  assert.equal(stalk.cast(sin, false), true);
  assert.equal(king.dead, false, "Silent Death must not one-shot bosses below 25% HP");
  stalk.destroy();

  // Canvas tap prefers a ready unit over a closer cooling unit within the tap radius.
  const tap = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, lineup: ["Golden Totemist", "Baron"], onEnd: noop });
  const cooling = tap.spawnUnit("Golden Totemist", tap.slots[0].stats, 100); cooling.abT = 5; cooling.yOff = 0;
  const ready = tap.spawnUnit("Baron", tap.slots[1].stats, 110); ready.abT = 0; ready.yOff = 0;
  tap.onPointer({ clientX: 101, clientY: 174 });
  assert.ok(ready.abT > 0, "Canvas tap triggers ready unit over closer cooling unit");
  assert.equal(cooling.abT, 5);
  tap.destroy();

  // Smart auto-cast skips out-of-combat heals/decoys while manual casts still run.
  const smart = new BC.Battle(mockCanvas(), { tribe: "defense", stage: 0, lineup: ["Healing Shaman", "Illusion Weaver"], autocast: true, onEnd: noop });
  const healer = smart.spawnUnit("Healing Shaman", smart.slots[0].stats, 80); healer.abT = 0; healer.age = 1;
  const weaver = smart.spawnUnit("Illusion Weaver", smart.slots[1].stats, 80); weaver.abT = 0; weaver.age = 1;
  smart.updateEnt(healer, 1 / 60); smart.updateEnt(weaver, 1 / 60);
  assert.equal(healer.abT, 0, "Auto-cast holds Feather Mend when all allies are healthy");
  assert.equal(weaver.abT, 0, "Auto-cast holds Mirror Host when no enemies are near");
  assert.equal(smart.castBySlot(0), true, "Manual cast still activates Feather Mend");
  smart.destroy();

  // Simultaneous Totem death & Endless keep break ends in defeat; timed waves scale keep HP & Wave 6 avoids double boss.
  const end = new BC.Battle(mockCanvas(), { tribe: "offense", stage: 0, endless: true, lineup: [], onEnd: noop });
  end.player.hp = 0; end.enemy.hp = 0;
  end.update(BC.BATTLE_STEP);
  assert.equal(end.over, true);
  assert.equal(end._won, false, "Simultaneous Totem fall must not resurrect via Endless wave heal");
  end.destroy();

  const timedEnd = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, endless: true, lineup: [], onEnd: noop });
  timedEnd.t = 120;
  for (let w = 2; w <= 6; w++) { timedEnd.advanceEndlessWave(false); timedEnd.updateSpawner(BC.BATTLE_STEP); }
  assert.ok(timedEnd.enemy.max > 1400, "Timed Endless waves scale enemy keep max HP");
  assert.equal(timedEnd.ents.some(e => e.def?.boss), false, "Wave 6 skips overlapping Collector King when Foundry Colossus appears");
  assert.equal(timedEnd.ents.filter(e => e.championName === "Foundry Colossus").length, 1);
  // Endless keep HP scales smoothly instead of blowing up exponentially past Wave 10, and Endless King keeps full scale.
  assert.ok(timedEnd.endlessKeepHp(15) > timedEnd.endlessKeepHp(10) && timedEnd.endlessKeepHp(15) < 25000, "Endless Wave 15 keep HP stays achievable");
  for (let w = 7; w <= 12; w++) { timedEnd.advanceEndlessWave(false); timedEnd.updateSpawner(BC.BATTLE_STEP); }
  const endlessKing = timedEnd.ents.find(e => e.def?.boss && e.championName === "The Collector King");
  assert.ok(endlessKing && endlessKing.scaleDraw === 2, "Wave 12 Endless Collector King spawns at full boss scale");
  timedEnd.destroy();

  // Auto-cast guards for Thunderhoof Juggernaut and Trade Pact Alpha hold on empty lanes while manual casts still run.
  const chargeTest = new BC.Battle(mockCanvas(), { tribe: "offense", stage: 0, lineup: ["Thunderhoof Juggernaut"], autocast: true, onEnd: noop });
  const jugg = chargeTest.spawnUnit("Thunderhoof Juggernaut", chargeTest.slots[0].stats, 80); jugg.abT = 0; jugg.age = 1;
  chargeTest.updateEnt(jugg, 1 / 60);
  assert.equal(jugg.abT, 0, "Auto-cast holds Thunder Charge when no foe is in landing range");
  chargeTest.spawnEnemy("collector", { x: 150 });
  chargeTest.updateEnt(jugg, 1 / 60);
  assert.ok(jugg.abT > 0, "Auto-cast fires Thunder Charge once an enemy is in landing range");
  chargeTest.destroy();

  const coinTest = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, lineup: ["Trade Pact Alpha"], autocast: true, onEnd: noop });
  const alpha = coinTest.spawnUnit("Trade Pact Alpha", coinTest.slots[0].stats, 80); alpha.abT = 0; alpha.age = 1;
  coinTest.updateEnt(alpha, 1 / 60);
  assert.equal(alpha.abT, 0, "Auto-cast holds Coin Rain when no enemy is within 200px");
  assert.equal(coinTest.castBySlot(0), true, "Manual Coin Rain still triggers discount without enemies");
  assert.ok(coinTest.player.discountT > 0);
  coinTest.destroy();

  // Boss & champion stun resistance prevents permanent stunlocks while regular enemies take full duration.
  const stunTest = new BC.Battle(mockCanvas(), { tribe: "defense", stage: 9, lineup: ["Warden of the Wild"], onEnd: noop });
  const kingBoss = stunTest.spawnEnemy("king", { x: 240 });
  const champBoss = stunTest.spawnEnemy("golem", { x: 250, championName: "Foundry Colossus" });
  const regularFoe = stunTest.spawnEnemy("collector", { x: 260 });
  stunTest.status(kingBoss, "stun", 4);
  near(kingBoss.status.stun.t, 1.6, 1e-6, "Collector King reduces stun duration to 40%");
  stunTest.fx.length = 0;
  stunTest.status(kingBoss, "stun", 4);
  near(kingBoss.status.stun.t, 1.6, 1e-6, "Collector King ignores chained stuns during immunity");
  assert.ok(stunTest.fx.some(f => f.kind === "text" && f.s === "RESIST"), "Resisted boss stun shows RESIST feedback");
  for (let i = 0; i < 600; i++) stunTest.updateEnt(kingBoss, 1 / 60);
  assert.equal(kingBoss.stunImmuneT, 0, "Boss stun immunity expires after cooldown");
  stunTest.status(kingBoss, "stun", 4);
  near(kingBoss.status.stun.t, 1.6, 1e-6, "Boss can be stunned again once immunity ends");
  stunTest.status(champBoss, "stun", 4);
  near(champBoss.status.stun.t, 2.4, 1e-6, "Mid-boss champions reduce stun duration to 60%");
  stunTest.status(regularFoe, "stun", 4);
  near(regularFoe.status.stun.t, 4, 1e-6, "Regular foes take full stun duration");
  stunTest.destroy();

  // Bribed allies receive Crimson Canopy healing while decoys do not.
  const canopyTest = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, lineup: ["Golden Totemist"], onEnd: noop });
  const bribedAlly = canopyTest.spawnEnemy("levy", { x: 200 });
  bribedAlly.side = "player"; bribedAlly.dir = 1; bribedAlly.hp = bribedAlly.s.hp - 20;
  const decoy = canopyTest.decoy({ side: "player", name: "Totem Shieldbearer", base: { hp: 200, dmg: 0, def: 10 }, dir: 1, sprite: "units:Totem Shieldbearer", yOff: 0 }, 210, 200);
  decoy.hp = 150;
  canopyTest.updateHazard(1);
  near(bribedAlly.hp, bribedAlly.s.hp - 18.5, 1e-6, "Bribed allies receive Crimson Canopy healing");
  assert.equal(decoy.hp, 150, "Decoys do not receive Crimson Canopy healing");
  canopyTest.destroy();

  // Scale-invariant burnQuality, burn locks, and bulk salvage.
  BC.resetSave();
  const moveMax = { id: 1, tier: 0, buff: "move", up: 8, debuff: "def", down: 3 };
  const dmgMin = { id: 2, tier: 0, buff: "dmg", up: 12, debuff: "def", down: 5 };
  assert.ok(BC.burnQuality(moveMax) > BC.burnQuality(dmgMin), "burnQuality compares roll percentile across stats");
  const locks = [
    { id: 10, tier: 0, buff: "hp", up: 12, debuff: "def", down: 3 },
    { id: 11, tier: 0, buff: "hp", up: 11, debuff: "def", down: 4 },
    { id: 12, tier: 0, buff: "hp", up: 10, debuff: "def", down: 5 },
    { id: 13, tier: 0, buff: "hp", up: 11.5, debuff: "def", down: 3.5 },
  ];
  BC.save.burns = locks;
  BC.toggleBurnLock(12);
  BC.toggleBurnLock(13);
  assert.equal(BC.fuseBurns(0), null, "Locked burns are protected from forging");
  BC.toggleBurnLock(13);
  assert.deepEqual(BC.salvageUnboundByTier(0), { count: 3, ash: 6 }, "Bulk salvage spares locked burns");
  assert.deepEqual(BC.save.burns.map(b => b.id), [12]);
  // Zero-activity Endless retreats grant no farming spoils.
  BC.resetSave();
  const afkOutcome = { win: false, retreat: true, stats: { waves: 3, kills: 0, deployed: 0, killedByType: {} } };
  BC.resolveBattleRewards(afkOutcome, { tribe: "offense", endless: true });
  assert.equal(afkOutcome.rewards.length, 0, "Zero-activity Endless retreat grants no spoils");
  assert.equal(BC.save.ash, 0);

  // Collector King Royal Tithe + 50% Royal Guard summon, and mid-boss champion abilities.
  const bossTest = new BC.Battle(mockCanvas(), { tribe: "defense", stage: 9, lineup: ["Totem Shieldbearer"], onEnd: noop });
  const shieldUnit = bossTest.spawnUnit("Totem Shieldbearer", bossTest.slots[0].stats, 220);
  const king2 = bossTest.spawnEnemy("king", { x: 250 });
  bossTest.gold = 100;
  king2.castT = 0;
  const hpBeforeTithe = shieldUnit.hp;
  bossTest.updateEnt(king2, 1 / 60);
  assert.ok(shieldUnit.hp < hpBeforeTithe, "Royal Tithe damages nearby warriors");
  assert.equal(bossTest.gold, 85, "Royal Tithe levies 15 gold");
  king2.hp = king2.s.hp * 0.49;
  bossTest.updateEnt(king2, 1 / 60);
  assert.equal(bossTest.ents.filter(e => e.name === "knight" && e.side === "enemy").length, 2, "Collector King summons 2 Royal Guard knights at 50% HP");
  bossTest.updateEnt(king2, 1 / 60);
  assert.equal(bossTest.ents.filter(e => e.name === "knight" && e.side === "enemy").length, 2, "Royal Guard triggers only once");
  const drownedChamp = bossTest.spawnEnemy("drowned", { x: 250, championName: "The Drowned Warden" });
  drownedChamp.castT = 0;
  bossTest.updateEnt(drownedChamp, 1 / 60);
  assert.ok(shieldUnit.status.slow && shieldUnit.status.slow.v >= 0.45, "Drowned Warden casts Undertow slow");
  const golemChamp = bossTest.spawnEnemy("golem", { x: 250, championName: "Foundry Colossus" });
  golemChamp.castT = 0;
  const xBeforeTremor = shieldUnit.x;
  bossTest.updateEnt(golemChamp, 1 / 60);
  assert.ok(shieldUnit.x < xBeforeTremor, "Foundry Colossus casts Tremor knockback");
  bossTest.destroy();

  // Totem Upgrade & Rally/Hold Stance.
  const tac = new BC.Battle(mockCanvas(), { tribe: "offense", stage: 0, lineup: ["Beast Berserker"], onEnd: noop });
  const baseMax = tac.player.max;
  tac.gold = 1000;
  assert.equal(tac.upgradeTotem(), true);
  assert.equal(tac.totemLvl, 1);
  assert.ok(tac.player.max > baseMax, "Totem upgrade increases max health");
  assert.equal(tac.upgradeTotem(), true);
  assert.equal(tac.upgradeTotem(), true);
  assert.equal(tac.upgradeTotem(), false, "Totem upgrade caps at level 4 (totemLvl 3)");
  const holder = tac.spawnUnit("Beast Berserker", tac.slots[0].stats, 160);
  assert.equal(tac.toggleStance(), true);
  assert.equal(tac.stance, "hold");
  for (let i = 0; i < 30; i++) tac.updateEnt(holder, 1 / 60);
  assert.equal(holder.x, 160, "Holding stance keeps warriors past rally line in formation");
  assert.equal(tac.toggleStance(), true);
  for (let i = 0; i < 30; i++) tac.updateEnt(holder, 1 / 60);
  assert.ok(holder.x > 160, "Resuming advance marches warriors forward");
  tac.paused = true;
  assert.equal(tac.toggleStance(), false, "Stance toggle is blocked while paused");
  tac.destroy();

  // Warband Presets, Crown's Wrath mutators, new Honours, Keep-or-Take & Lock-Buff rerolls, and free debuff detection.
  BC.resetSave();
  BC.save.progress.offense = 4;
  const bA = { id: 1, tier: 2, buff: "dmg", up: 25, debuff: "abpwr", down: 5 };
  const bB = { id: 2, tier: 2, buff: "hp", up: 20, debuff: "def", down: 5 };
  const bC = { id: 3, tier: 2, buff: "def", up: 20, debuff: "move", down: 3 };
  BC.save.burns = [bA, bB, bC];
  BC.save.nextId = 4;
  BC.save.lineup.offense = ["Beast Berserker", "Warbeast Drummer", "Healing Shaman"];
  BC.save.equipped["Beast Berserker"] = 1;
  assert.equal(BC.burnFreeDebuff("Beast Berserker", bA), "Ability Power", "Detects zero-penalty debuff on abpwr=0 warrior");
  assert.equal(BC.savePreset("offense", 0), true);
  BC.save.lineup.offense = ["Beast Berserker"];
  delete BC.save.equipped["Beast Berserker"];
  assert.equal(BC.loadPreset("offense", 0), true);
  assert.deepEqual(BC.lineup("offense"), ["Beast Berserker", "Warbeast Drummer", "Healing Shaman"]);
  assert.equal(BC.save.equipped["Beast Berserker"], 1, "Preset restores equipped burns");

  BC.save.ash = 50;
  const offer = BC.rollBurnOffer(1, () => 0.5, true);
  assert.equal(offer.buff, "dmg", "Lock-buff reroll preserves buff stat");
  assert.equal(BC.save.ash, 35, "Tier 2 lock-buff reroll costs 15 Ash");
  assert.equal(BC.save.burns.find(b => b.id === 1).debuff, "abpwr", "Pending reroll does not overwrite burn until accepted");
  assert.equal(BC.applyBurnOffer(1, offer), true);
  assert.equal(BC.save.burns.find(b => b.id === 1).debuff, offer.debuff, "Accepting offer commits new stats");

  // Forging Tier 2 -> Tier 3 unlocks Runesmith Honour.
  delete BC.save.equipped["Beast Berserker"];
  const tier3 = BC.fuseBurns(2, () => 0.5);
  assert.equal(tier3.tier, 3);
  assert.ok(BC.save.achievements.forgemaster && tier3.honourBurn?.tier === 4, "Forging Tier 3+ unlocks Runesmith and awards Elder's Rune");

  // Crown's Wrath mutators & Honours (pact, wrath, endless10).
  const mutB = new BC.Battle(mockCanvas(), { tribe: "offense", stage: 0, lineup: ["Beast Berserker", "Healing Shaman"], autocast: true, mutators: ["iron_levy", "no_autocast", "tithe_tax"], onEnd: noop });
  assert.equal(mutB.autocast, false, "Commander's Oath disables auto-cast");
  assert.equal(mutB.gold, BC.TUNE.startGold - 50, "Crown's Tithe lowers starting gold by 50");
  const levied = mutB.spawnEnemy("collector");
  near(levied.base.hp, BC.ENEMIES.collector.stats.hp * 1.25, 1e-6, "Iron Levy boosts enemy HP by 25%");
  mutB.destroy();

  const wrathOut = { win: true, stats: { kills: 5, deployed: 2, goldEarned: 500, baseDmg: 10, killedByType: {} } };
  BC.resolveBattleRewards(wrathOut, { tribe: "offense", stage: 0, endless: false, mutators: ["iron_levy", "tithe_tax"], lineup: ["Beast Berserker", "Healing Shaman"] });
  assert.ok(BC.save.achievements.pact && BC.save.achievements.wrath, "Mercenary & 2+ mutator victory unlock Sworn in Blood and Defier of the Crown");
  assert.ok(wrathOut.rewards.some(r => r.kind === "ash" && r.amount === 7), "Active mutators award bonus Crimson Ash");
  const end10Out = { win: false, retreat: true, stats: { waves: 10, kills: 20, deployed: 5, killedByType: {} } };
  BC.resolveBattleRewards(end10Out, { tribe: "offense", endless: true });
  assert.ok(BC.save.achievements.endless10, "Wave 10 Endless unlocks Unbroken Levy");

  // 3x speed & voicesVolume save normalization, incomeRate(), per-unit telemetry, and canvas hover targeting.
  assert.equal(BC.normalizeSave({ settings: { speed: 3, voicesVolume: 0.45 } }).settings.speed, 3, "3x battle speed persists in save");
  assert.equal(BC.normalizeSave({ settings: { voicesVolume: 0.45 } }).settings.voicesVolume, 0.45, "voicesVolume persists in save");
  assert.equal(BC.normalizeSave({ settings: { voicesVolume: 0 } }).settings.voicesVolume, 0, "voicesVolume preserves zero");
  assert.equal(BC.normalizeSave({}).settings.voicesVolume, 0.85, "voicesVolume defaults to 0.85");
  const tel = new BC.Battle(mockCanvas(), { tribe: "greed", stage: 0, lineup: ["Mine Spirit", "Golden Totemist", "Healing Shaman"], onEnd: noop });
  tel.gold = 1000;
  const r0 = tel.incomeRate();
  tel.deploy(0); // Mine Spirit (+2g/s passive)
  near(tel.incomeRate(), r0 + 2, 1e-6, "incomeRate includes Mine Spirit passive");
  tel.upgradeTotem(); // +3g/s * 1.25 (greed incomeMul)
  near(tel.incomeRate(), r0 + 2 + 3 * 1.25, 1e-6, "incomeRate includes Totem Upgrade income");
  tel.deploy(1); // Golden Totemist
  const tot = tel.ents.find(e => e.name === "Golden Totemist");
  const target = tel.spawnEnemy("collector", { x: 100 });
  target.hp = 10;
  tel.dealDamage(tot, target, 50, true);
  assert.equal(tel.stats.byUnit["Golden Totemist"].deployed, 1);
  assert.ok(tel.stats.byUnit["Golden Totemist"].dmg >= 50, "Per-unit stats track damage dealt");
  assert.equal(tel.stats.byUnit["Golden Totemist"].kills, 1, "Per-unit stats track kills");
  tel.deploy(2); // Healing Shaman
  const sham = tel.ents.find(e => e.name === "Healing Shaman");
  tot.hp = Math.max(1, tot.s.hp - 40); sham.abT = 0;
  tel.cast(sham, false);
  assert.ok(tel.stats.byUnit["Healing Shaman"].heal >= 35, "Per-unit stats track healing done");
  // Hover highlights ready unit
  tot.abT = 0; tot.x = 120; tot.yOff = 0;
  tel.onPointerMove({ clientX: 120, clientY: 174 });
  assert.equal(tel._hoverEntId, tot.id, "Pointer hover targets ready unit");
  tel._pointerLeave();
  assert.equal(tel._hoverEntId, null, "Pointer leave clears hover highlight");
  tel.destroy();

  BC.resetSave();
}
console.log("[OK] Data integrity, burn preview/wasted-stat detection, safer forging, save transfer and text cap");
