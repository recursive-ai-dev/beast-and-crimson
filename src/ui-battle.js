/* Battle HUD, keyboard/touch controls, pause dialog, and post-battle results. */
(function () {
  "use strict";
  const BC = window.BC;
  const {
    $, h, S, RUNES, fmtTime, SCREENS, show, applyTribeVars, confirmBox,
    openDialog, closeDialog, hasOpenDialogs, isTransitioning,
    hideTip, unitTip, showTip, hideTipAfter, updateTip, getTipTarget,
  } = BC.UI;

  let battle = null, lastStage = 0, lastEndless = false, lastMutators = [], keyHandler = null;
  function startBattle(i, endless, mutators = []) {
    if (!endless && !(BC.STAGES[i] && i <= S().progress[S().tribe])) return;   // only ever an unlocked stage
    show("battle", true, { prepare: () => { lastStage = i; lastEndless = !!endless; lastMutators = Array.isArray(mutators) ? [...mutators] : []; } });
  }

  const AB_KEYS = ["Q", "W", "E", "A", "S"];
  const AB_CODES = ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS"];
  SCREENS.battle = () => {
    const tribe = S().tribe;
    applyTribeVars(tribe);
    const T = BC.TRIBES[tribe];
    const st = BC.STAGES[lastStage];
    const line = BC.lineup(tribe);
    let guiding = !lastEndless && lastStage === 0 && ["deploy", "ability", "spell"].includes(S().tutorial.battle);
    if (guiding) { S().tutorial.battle = "deploy"; BC.persist(); }
    const hud = $("#battle .hud");
    const toastEl = $(".toast", hud);
    toastEl.classList.remove("show");
    toastEl.textContent = "";
    let toastT = null;
    const toast = (msg) => { toastEl.textContent = msg; toastEl.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("show"), 1800); };
    // A success introduces its control once: after that, a tooltip would sit on the battlefield
    // through every tap of a real-time fight. A failure explains itself for longer, then leaves too.
    const introduced = new Set();
    const command = (button, action) => {
      if (!battle || battle.paused || battle.over) return;
      const ok = action();
      if (ok && introduced.has(button)) { hideTip(); return; }
      if (ok) introduced.add(button);
      showTip({ target: button, feedback: ok ? "" : toastEl.textContent }, true);
      hideTipAfter(ok ? 1600 : 5000);
    };
    const hazard = $(".battle-hazard", hud), arrival = $(".arrival-warning", hud);
    let arrivalUntil = 0;
    arrival.textContent = "";
    arrival.classList.add("hidden");
    const announce = msg => { arrival.textContent = msg; arrivalUntil = performance.now() + 5000; };
    hazard.onclick = () => { showTip({ target: hazard }, true); hideTipAfter(6000); };
    $(".keep-name", hud).textContent = lastEndless ? "The Endless Levy — Wave 1" : st.name;
    $(".objective", hud).textContent = lastEndless ? "Survive the waves. Raze keeps to mend." : (st.boss ? "Raze the throne. The Collector King will defend it." : "Raze the enemy keep.");

    const spBtn = $(".spell-btn", hud);
    $("img", spBtn).src = BC.iconURL("bases:" + tribe, 0, 64);
    spBtn.dataset.tip = `${T.spell.name} (Key R / Tap Totem, ${T.spell.cd}s CD) — ${T.spell.desc}`;
    spBtn.setAttribute("aria-label", `${T.spell.name} — Totem spell (R)`);
    spBtn.onclick = () => command(spBtn, () => battle.castSpell(false));

    const upgBtn = $(".upgrade-btn", hud), upgLabelEl = $(".tac-label", upgBtn), upgStateEl = $(".tac-state", upgBtn);
    upgBtn.onclick = () => command(upgBtn, () => battle.upgradeTotem());
    const stanceBtn = $(".stance-btn", hud), stanceLabelEl = $(".tac-label", stanceBtn), stanceStateEl = $(".tac-state", stanceBtn);
    stanceBtn.onclick = () => command(stanceBtn, () => battle.toggleStance());

    const spdBtn = $(".speed-btn", hud);
    const nextSpeed = (cur) => (cur === 1 ? 2 : cur === 2 ? 3 : 1);
    const applySpeed = (spd) => {
      if (S().settings.speed !== spd) {
        S().settings.speed = spd;
        BC.persist();
      }
      if (battle) battle.speed = spd;
      spdBtn.textContent = spd + "x";
      spdBtn.setAttribute("aria-label", `Battle speed: ${spd}x. Press X to change.`);
      spdBtn.classList.toggle("fast", spd > 1);
      spdBtn.classList.toggle("turbo", spd >= 3);
    };
    applySpeed([1, 2, 3].includes(S().settings.speed) ? S().settings.speed : 1);
    spdBtn.onclick = () => { if (!battle || battle.paused || battle.over) return; BC.sfx.click(); applySpeed(nextSpeed(S().settings.speed || 1)); };

    const btnWrap = $(".unit-buttons", hud);
    btnWrap.innerHTML = "";
    // Unavailable actions stay focusable so their requirements can be inspected.
    // The battle validates every action before changing state.
    const inspectUnit = e => {
      const slot = e.target.closest(".unit-slot");
      if (!slot || e.target.closest(".ubtn, .cast-btn") || !battle || battle.paused || battle.over) return;
      showTip({ target: slot }, true);
      hideTipAfter(6000);
    };
    btnWrap.addEventListener("click", inspectUnit);
    const castBtns = [];
    const btns = line.map((name, i) => {
      const ability = BC.UNITS[name].ability;
      const b = h("button", { class: "ubtn", "aria-label": `Deploy ${name} (${i + 1})`, "data-tip": `${unitTip(name, tribe)}\nDeploy: ${i + 1} · Cast: ${AB_KEYS[i]}`,
        onclick: () => command(b, () => battle.deploy(i)) },
        h("span", { class: "key" }, i + 1),
        h("img", { class: "px", alt: "", src: BC.iconURL("units:" + name, 0, 64) }),
        h("span", { class: "cost" }), h("span", { class: "cool" }), h("span", { class: "deploy-cd" }),
        // HUD doc: "a spiral of mystical runes that dissipate as the cooldown reduces"
        h("span", { class: "spiral" }, Array.from({ length: 8 }, (_, k) => {
          const a = k * 0.95, r = 4 + k * 4.6;
          return h("span", { style: `left:${50 + Math.cos(a) * r}%;top:${44 + Math.sin(a) * r}%;transform:translate(-50%,-50%) rotate(${a}rad);opacity:0` }, RUNES[(k * 5 + i * 3) % RUNES.length]);
        })));
      const cast = h("button", { class: "cast-btn", "aria-label": `Cast ${ability.name} (${AB_KEYS[i]})`, "data-tip": `${ability.name} — ${ability.desc}`,
        onclick: () => command(cast, () => battle.castBySlot(i)) },
        h("span", { class: "cast-label" }, `Cast · ${AB_KEYS[i]}`), h("span", { class: "cast-state" }, "Deploy first"));
      castBtns.push(cast);
      btnWrap.append(h("div", { class: "unit-slot", "data-tip": b.dataset.tip }, h("span", { class: "unit-caption", "aria-hidden": "true" }, name), b, cast));
      return b;
    });
    const pause = $("#battle .pause");
    pause.classList.add("hidden");
    $(".autocast", pause).checked = S().settings.autocast;
    $(".autocast", pause).onchange = (e) => { S().settings.autocast = e.target.checked; BC.persist(); if (battle) battle.autocast = e.target.checked; };
    const guide = $(".battle-guide", hud);
    const renderGuide = (B) => {
      const step = S().tutorial.battle;
      guiding = guiding && ["deploy", "ability", "spell"].includes(step);   // another tab may have finished it
      guide.classList.toggle("hidden", !guiding || B.paused || B.over);
      $(".autocast", pause).disabled = guiding || B.lockManual;
      const autoNote = $(".tutorial-auto-note", pause);
      autoNote.textContent = B.lockManual
        ? "Commander's Oath is active: manual casting is enforced for this battle."
        : "Manual casting is on for the tutorial. Your auto-cast setting resumes when it ends.";
      autoNote.classList.toggle("hidden", !guiding && !B.lockManual);
      B.autocast = !guiding && !B.lockManual && S().settings.autocast;
      const cm = $(".cast-mode", hud);
      cm.textContent = B.lockManual ? "Oath: Manual" : B.autocast ? "Auto-cast on" : "Manual abilities";
      cm.classList.toggle("on", B.autocast);
      cm.classList.toggle("locked", guiding || B.lockManual);
      cm.setAttribute("aria-pressed", String(B.autocast));
      cm.setAttribute("aria-disabled", String(B.paused || B.over || guiding || B.lockManual));
      btns.forEach(b => b.classList.toggle("guide-target", guiding && step === "deploy"));
      castBtns.forEach(b => b.classList.toggle("guide-target", guiding && step === "ability"));
      spBtn.classList.toggle("guide-target", guiding && step === "spell");
      if (!guiding || guide.dataset.step === step) return;
      guide.dataset.step = step;
      const copy = {
        deploy: ["1 / 4 · Send a warrior", "Tap a portrait below (1–5). Deployment costs gold; your warriors fight as they advance."],
        ability: ["2 / 4 · Cast an ability", "Use a Cast button (Q / W / E / A / S) when it says Ready. Some abilities need a foe in range."],
        spell: ["3 / 4 · Call on your Totem", `Use ${T.spell.name}: tap the Totem button (R) while your warriors are deployed.`],
      }[step];
      $(".guide-copy", guide).replaceChildren(h("strong", {}, copy[0]), h("p", {}, copy[1]));
    };
    $(".guide-skip", guide).onclick = () => { BC.skipTutorial(); guiding = false; renderGuide(battle); };
    const setPaused = (p) => {
      if (!battle || battle.over) return;
      battle.paused = p;
      BC.audio.setPaused(p);
      if (p) {
        BC.UI.syncAudioControls();
        $(".pause-summary", pause).textContent = `${battle.stage.name} · ${fmtTime(battle.t)}`;
        openDialog(pause, () => setPaused(false), ".resume");
      } else closeDialog(pause);
      renderGuide(battle); battle.onHud(battle, true);
    };
    $(".hud-right .gear", hud).onclick = () => setPaused(true);
    $(".resume", pause).onclick = () => setPaused(false);
    let retreating = false;
    $(".retreat", pause).onclick = async () => {
      if (!battle || battle.over || retreating || isTransitioning()) return;
      retreating = true;
      const confirmed = await confirmBox(lastEndless ? "End this Endless run and claim wave rewards?" : "Retreat? The spoils of this battle will be lost.");
      retreating = false;
      if (!confirmed || !battle || battle.over || isTransitioning()) return;
      const s = battle.stats; s.time = battle.t;
      battle.over = true;
      endBattle({ win: false, retreat: true, stats: s });
    };

    const onVisibility = () => { if (document.hidden) setPaused(true); };
    const onBlur = () => setPaused(true);
    document.addEventListener("visibilitychange", onVisibility);
    addEventListener("blur", onBlur);

    // Cached HUD element references and dirty-checked writers avoid redundant DOM/ARIA churn.
    const goldValEl = $(".gold-val", hud), goldRateEl = $(".gold-rate", hud), goldSlabEl = $(".gold-slab", hud);
    const timeEl = $(".battle-time", hud), castModeEl = $(".cast-mode", hud);
    const toggleAutocast = () => {
      if (!battle || battle.paused || battle.over) return;
      if (battle.lockManual) { toast("Commander's Oath is active: manual casting only."); return; }
      if (guiding) { toast("Finish or skip the tutorial to enable Auto-cast."); return; }
      S().settings.autocast = !S().settings.autocast;
      $(".autocast", pause).checked = S().settings.autocast;
      BC.persist();
      BC.sfx.click();
      renderGuide(battle);
      battle.onHud(battle, true);
    };
    castModeEl.onclick = toggleAutocast;
    const hpBarEl = $(".hp-bar", hud), hpLiquidEl = $(".hp-liquid", hud), hpTextEl = $(".hp-text", hud);
    const keepBarEl = $(".keep-bar", hud), keepFillEl = $(".keep-fill", hud), keepNameEl = $(".keep-name", hud);
    const spCoolEl = $(".cool", spBtn), spStateEl = $(".spell-state", spBtn);
    const warningEl = $(".surge-warning", hud), depEl = $(".deployed", hud);
    const slotDom = btns.map((btn, i) => ({
      btn,
      slotEl: btn.parentElement,
      costEl: $(".cost", btn),
      coolEl: $(".cool", btn),
      deployCdEl: $(".deploy-cd", btn),
      runes: [...btn.querySelectorAll(".spiral span")],
      castBtn: castBtns[i],
      castStateEl: $(".cast-state", castBtns[i]),
    }));
    const setText = (el, val) => { const s = String(val); if (el.textContent !== s) el.textContent = s; };
    const setAttr = (el, attr, val) => { const s = String(val); if (el.getAttribute(attr) !== s) el.setAttribute(attr, s); };
    const setClass = (el, cls, on) => { if (el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); };
    const styleMemo = new WeakMap();
    const setCss = (el, key, val) => {
      let m = styleMemo.get(el);
      if (!m) styleMemo.set(el, m = {});
      if (m[key] === val) return;
      m[key] = val;
      if (key.startsWith("--")) el.style.setProperty(key, val);
      else el.style[key] = val;
    };
    let lastGoldShown = -1, goldPopTimer = null;
    let hudTick = 0;
    battle = new BC.Battle($("#battle-canvas"), {
      tribe, stage: lastStage, endless: lastEndless, lineup: line, mutators: lastMutators,
      autocast: !guiding && S().settings.autocast, speed: S().settings.speed || 1, toast, announce,
      onEnd: (r) => endBattle(r),
      onWave: (wave) => {
        // Recorded as it happens, so a closed tab cannot forfeit the run's best wave.
        if (wave > (S().endless[tribe] || 0)) { S().endless[tribe] = wave; BC.persist(); }
      },
      onAction: (action, B) => {
        if (guiding && BC.advanceTutorial(action)) {
          if (S().tutorial.battle === "done") { guiding = false; toast("Battle basics learned. Win to earn your first Runic Burns!"); }
          renderGuide(B);
        }
        B.onHud(B, true);
      },
      onHud: (B, force) => {
        if (!force && (hudTick++ & 1) === 1) return;
        const gFloor = Math.floor(B.gold);
        if (lastGoldShown >= 0 && gFloor - lastGoldShown >= 8 && !BC.reducedMotion) {
          goldSlabEl.classList.add("gold-pop");
          clearTimeout(goldPopTimer);
          goldPopTimer = setTimeout(() => goldSlabEl.classList.remove("gold-pop"), 260);
        }
        lastGoldShown = gFloor;
        setText(goldValEl, gFloor);
        const rate = B.incomeRate ? Math.round(B.incomeRate()) : 0;
        setText(goldRateEl, `+${rate}/s`);
        updateTip(goldSlabEl, `Gold: ${gFloor} (+${rate}/s)\nEarned over time, from Totem upgrades, and from slain foes.`);
        setText(timeEl, B.endless ? `${fmtTime(B.t)} · Next ${Math.max(1, Math.ceil(B.waveT))}s` : fmtTime(B.t));
        const curHp = Math.max(0, Math.ceil(B.player.hp)), maxHp = Math.round(B.player.max);
        const curKeep = Math.max(0, Math.ceil(B.enemy.hp)), maxKeep = Math.round(B.enemy.max);
        setClass(hpBarEl, "critical", B.player.hp / B.player.max <= .25);
        setAttr(hpBarEl, "aria-label", `Totem health: ${curHp} of ${maxHp}`);
        setAttr(keepBarEl, "aria-label", `Enemy keep: ${curKeep} of ${maxKeep} health`);
        spdBtn.disabled = B.paused || B.over;
        setCss(hpLiquidEl, "--hp", Math.max(0, B.player.hp / B.player.max * 100).toFixed(1) + "%");
        setText(hpTextEl, `${curHp} / ${maxHp}`);
        updateTip(hpBarEl, `Totem health: ${curHp} / ${maxHp}\nIf your Totem falls, the battle is lost.`);
        setCss(keepFillEl, "width", Math.max(0, B.enemy.hp / B.enemy.max * 100).toFixed(1) + "%");
        updateTip(keepBarEl, `${B.stage.name} · ${curKeep} / ${maxKeep} HP\nRaze the keep to win.`);
        updateTip(castModeEl, B.lockManual
          ? "Commander's Oath — manual casting is enforced for this battle"
          : B.autocast
            ? "Auto-cast ON — click or press C to switch to manual casting"
            : "Manual casting — click or press C to enable Auto-cast (Q/W/E/A/S casts manually)");
        if (B.endless) setText(keepNameEl, B.stage.name);
        const spK = B.player.spellCd / T.spell.cd;
        const spellReason = T.spell.unavailable?.(B);
        const spellReady = B.player.spellCd <= 0 && !spellReason;
        const spellState = B.player.spellCd > 0 ? `Ready in ${Math.ceil(B.player.spellCd)}s` : spellReason || "Ready";
        setCss(spCoolEl, "--cd", (spK * 100).toFixed(1) + "%");
        setClass(spBtn, "cooling", B.player.spellCd > 0);
        setClass(spBtn, "ready", spellReady && !B.paused && !B.over);
        setText(spStateEl, B.player.spellCd > 0 ? Math.ceil(B.player.spellCd) + "s" : spellReason ? "Blocked" : "Ready");
        spBtn.disabled = B.paused || B.over;
        setAttr(spBtn, "aria-disabled", String(spBtn.disabled || !spellReady));
        setAttr(spBtn, "aria-label", `${T.spell.name} (R). ${spellState}`);
        updateTip(spBtn, `${T.spell.name} · ${spellState}\n${T.spell.desc}\nCast: R / Tap Totem`);
        const upgCost = B.totemUpgradeCost();
        const upgShort = upgCost ? Math.max(0, Math.ceil(upgCost - B.gold)) : 0;
        const upgState = !upgCost ? "Maxed" : upgShort ? `Need ${upgShort} more gold` : `${upgCost} gold`;
        setText(upgLabelEl, `Totem Lv ${B.totemLvl + 1}`);
        setText(upgStateEl, !upgCost ? "MAX" : `${upgCost}g`);
        setClass(upgBtn, "poor", !!upgCost && upgShort > 0);
        setClass(upgBtn, "maxed", !upgCost);
        upgBtn.disabled = B.paused || B.over;
        setAttr(upgBtn, "aria-disabled", String(upgBtn.disabled || !upgCost || upgShort > 0));
        setAttr(upgBtn, "aria-label", `Upgrade Totem to level ${B.totemLvl + 2} (T). ${upgState}`);
        updateTip(upgBtn, `Upgrade Totem (Lv ${B.totemLvl + 1}/4) · ${upgState}\n+3 gold/s income, +25% Totem bolt damage, and +10% max Totem health.\nKey: T`);
        const holding = B.stance === "hold";
        setText(stanceLabelEl, holding ? "Holding" : "Advance");
        setText(stanceStateEl, holding ? "Charge" : "Rally");
        setClass(stanceBtn, "holding", holding);
        stanceBtn.disabled = B.paused || B.over;
        setAttr(stanceBtn, "aria-pressed", String(holding));
        setAttr(stanceBtn, "aria-label", `Vanguard stance: ${holding ? "Holding at rally line. Press G to charge." : "Advancing. Press G to rally."}`);
        updateTip(stanceBtn, holding
          ? "Stance: Holding Rally Line\nWarriors assemble ahead of your Totem and still fight foes in reach.\nPress G to unleash a coordinated charge."
          : "Stance: Advancing\nWarriors march straight toward the keep.\nPress G to hold at a rally line before surges.");
        const hz = B.stage.hazard;
        setClass(hazard, "hidden", !hz || B.paused || B.over);
        if (hazard.classList.contains("hidden") && getTipTarget() === hazard) hideTip();
        if (hz) {
          setText(hazard, hz.name);
          updateTip(hazard, `Biome hazard: ${hz.name}\n${hz.desc}`);
        }
        setClass(arrival, "hidden", !arrivalUntil || performance.now() >= arrivalUntil || B.paused || B.over);
        const showSurge = B.surgeT <= 5 && !B.paused && !B.over;
        setClass(warningEl, "hidden", !showSurge);
        if (showSurge) setText(warningEl, `Enemy surge in ${Math.ceil(B.surgeT)}s`);
        let alive = 0;
        for (const e of B.ents) if (!e.dead && e.side === "player" && e.kind !== "decoy") alive++;
        if (depEl.dataset.n !== String(alive)) {
          depEl.dataset.n = alive; depEl.innerHTML = "";
          for (let i = 0; i < Math.min(alive, 8); i++) depEl.append(h("i"));
          if (alive > 8) depEl.append(h("b", {}, "+" + (alive - 8)));
          updateTip(depEl, `Active warriors on the lane: ${alive}`);
        }
        B.slots.forEach((s, i) => {
          const dom = slotDom[i];
          const cost = B.costOf(s), cdMax = 1.5 + s.stats.cost / 45;
          setText(dom.costEl, cost);
          const shortfall = Math.max(0, Math.ceil(cost - B.gold));
          const deployState = s.cd > 0 ? `Deploy again in ${Math.ceil(s.cd)}s` : shortfall ? `Need ${shortfall} more gold` : "Ready to deploy";
          const detail = `${unitTip(s.name, tribe, s.stats, cost)}\n${deployState}\nDeploy: ${i + 1} · Cast: ${AB_KEYS[i]}`;
          updateTip(dom.btn, detail);
          updateTip(dom.slotEl, detail);
          const k = s.cd / cdMax;
          setCss(dom.coolEl, "--cd", (k * 100).toFixed(1) + "%");
          dom.runes.forEach((r, j) => { setCss(r, "opacity", Math.max(0, Math.min(1, k * dom.runes.length - j)).toFixed(2)); });
          setClass(dom.btn, "poor", B.gold < cost);
          setText(dom.deployCdEl, s.cd > 0 ? Math.ceil(s.cd) + "s" : shortfall ? `Need ${shortfall}g` : "");
          setClass(dom.deployCdEl, "shortfall", s.cd <= 0 && shortfall > 0);
          dom.btn.disabled = B.paused || B.over;
          setAttr(dom.btn, "aria-disabled", String(dom.btn.disabled || s.cd > 0 || shortfall > 0));
          setAttr(dom.btn, "aria-label", `Deploy ${s.name} (${i + 1}), ${cost} gold. ${deployState}`);
          const state = B.abilityState(i);
          const castState = !state.deployed ? "Deploy first" : state.ready ? (state.ready > 1 ? `${state.ready} ready` : "Ready") : `Ready in ${Math.ceil(state.cooldown)}s`;
          const ability = BC.UNITS[s.name].ability;
          setText(dom.castStateEl, !state.deployed || state.ready ? castState : Math.ceil(state.cooldown) + "s");
          updateTip(dom.castBtn, `${ability.name} · ${castState}\n${ability.desc}\nCast: ${AB_KEYS[i]} / Shift+${i + 1}`);
          dom.castBtn.disabled = B.paused || B.over;
          setAttr(dom.castBtn, "aria-disabled", String(dom.castBtn.disabled || !state.ready));
          setAttr(dom.castBtn, "aria-label", `Cast ${ability.name} (${AB_KEYS[i]}). ${castState}`);
          setClass(dom.castBtn, "ready", state.ready > 0);
        });
      },
    });
    BC.currentBattle = battle;
    BC.audio?.sync();
    renderGuide(battle);
    battle.onHud(battle, true);
    keyHandler = (e) => {
      if (!battle || battle.over || isTransitioning() || hasOpenDialogs()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.matches("input, select, textarea, [contenteditable]")) return;
      if (e.key === " " || e.key === "Escape") {
        if (e.key === " " && e.target.closest("button")) return;
        e.preventDefault();
        if (!e.repeat) setPaused(!battle.paused);
        return;
      }
      if (battle.paused || e.repeat) return;
      // Shift changes event.key to punctuation on many keyboard layouts; e.code also supports non-QWERTY layouts.
      const digit = /^Digit[1-5]$/.test(e.code) ? e.code.slice(-1) : e.key;
      const abSlot = AB_KEYS.includes(e.key.toUpperCase()) ? AB_KEYS.indexOf(e.key.toUpperCase()) : AB_CODES.indexOf(e.code);
      if (digit >= "1" && digit <= "5") {
        if (e.shiftKey) command(castBtns[+digit - 1], () => battle.castBySlot(+digit - 1));
        else command(btns[+digit - 1], () => battle.deploy(+digit - 1));
      } else if (abSlot >= 0) {
        command(castBtns[abSlot], () => battle.castBySlot(abSlot));
      } else if (e.key === "f" || e.key === "F" || e.code === "KeyF") {
        hideTip();
        battle.castAny();
      } else if (e.key === "r" || e.key === "R" || e.code === "KeyR" || e.key === "0") {
        command(spBtn, () => battle.castSpell(false));
      } else if (e.key === "t" || e.key === "T" || e.code === "KeyT") {
        command(upgBtn, () => battle.upgradeTotem());
      } else if (e.key === "g" || e.key === "G" || e.code === "KeyG") {
        command(stanceBtn, () => battle.toggleStance());
      } else if (e.key === "c" || e.key === "C" || e.code === "KeyC") {
        toggleAutocast();
      } else if (e.key.toLowerCase() === "x" || e.code === "KeyX") {
        e.preventDefault();
        if (!e.repeat) applySpeed(nextSpeed(S().settings.speed || 1));
      }
    };
    addEventListener("keydown", keyHandler);
    return () => {
      clearTimeout(toastT);
      clearTimeout(goldPopTimer);
      btnWrap.removeEventListener("click", inspectUnit);
      document.removeEventListener("visibilitychange", onVisibility);
      removeEventListener("blur", onBlur);
      guide.classList.add("hidden");
      removeEventListener("keydown", keyHandler);
      if (battle) { battle.destroy(); battle = null; BC.currentBattle = null; }
    };
  };

  // -------------------------------------------------------------- result --
  let lastResult = null;
  function endBattle(r) {
    if (!r || r.resolved) return;
    BC.resolveBattleRewards(r, { tribe: S().tribe, stage: lastStage, endless: lastEndless, mutators: lastMutators, lineup: battle?.lineup || BC.lineup(S().tribe) });
    lastResult = r;
    show("result", true, { required: true });
  }

  SCREENS.result = () => {
    const rewardSounds = [];
    const r = lastResult, s = r.stats;
    const title = $("#result .result-title");
    title.textContent = r.endless ? `The Levy Ends — Wave ${s.waves || 1}` : (r.win ? (lastStage === 9 ? "The Crown Falls" : "Victory") : r.retreat ? "Retreated" : "The Totem Breaks");
    title.className = "result-title" + (r.win || (r.endless && (s.waves || 1) >= 3) ? "" : " lose");
    $("#result .result-subtitle").textContent = `${BC.TRIBES[S().tribe].name} · ${r.endless ? "The Endless Levy" : BC.STAGES[lastStage].name}`;
    const tabs = $("#result .tablets");
    tabs.innerHTML = "";
    const statList = [["Foes slain", s.kills], ["Gold earned", Math.round(s.goldEarned)], ["Warriors sent", s.deployed], ["Fallen", s.lost], ["Abilities", s.abilities], ["Time", fmtTime(s.time || 0)]];
    if (r.endless) statList.unshift(["Waves Reached", s.waves || 1]);
    statList.forEach(([k, v]) => tabs.append(h("div", { class: "stab" }, h("b", {}, v), h("span", {}, k))));
    const breakdown = $("#result .unit-breakdown");
    if (breakdown) {
      breakdown.innerHTML = "";
      const entries = Object.entries(s.byUnit || {})
        .filter(([, u]) => (u.deployed || 0) > 0 || (u.dmg || 0) > 0 || (u.heal || 0) > 0)
        .map(([name, u]) => ({ name, ...u, score: (u.dmg || 0) + (u.heal || 0) * 1.2 }))
        .sort((a, b) => b.score - a.score);
      if (entries.length) {
        const topScore = entries[0].score;
        breakdown.append(
          h("div", { class: "ub-title" }, "Warband Performance"),
          h("div", { class: "ub-grid" }, entries.map((u, idx) => {
            const isMvp = idx === 0 && topScore > 0;
            const parts = [];
            if (u.dmg >= 1) parts.push(`${Math.round(u.dmg)} DMG`);
            if (u.heal >= 1) parts.push(`${Math.round(u.heal)} Aid`);
            if (u.kills > 0) parts.push(`${u.kills} K`);
            if (!parts.length) parts.push(`${u.deployed} sent`);
            return h("div", { class: "ub-card" + (isMvp ? " mvp" : "") },
              h("img", { class: "px", alt: "", src: BC.iconURL("units:" + u.name, 0, 32) }),
              h("div", { class: "ub-copy" },
                h("b", {}, u.name, isMvp ? h("span", { class: "mvp-badge" }, "★ MVP") : null),
                h("span", {}, parts.join(" · "))));
          })));
      }
    }
    const rw = $("#result .rewards");
    rw.innerHTML = "";
    const unitRewards = [];
    const nudge = $("#result .warband-nudge");
    const syncLineup = () => {
      const tribe = S().tribe, line = BC.lineup(tribe);
      const canFill = line.length < 5 && BC.unlockedUnits(tribe).some(n => !line.includes(n));
      const earnedBurn = r.rewards.some(x => x.burn);
      nudge.replaceChildren(h("span", {}, `Lineup ${line.length}/5. ` + (S().tutorial.burn === "equip" && S().burns.length ? "Visit the Warband to equip your first Runic Burn." : earnedBurn ? "New Runic Burn earned — equip it in the Warband to power up your warriors." : "Prepare your warriors before the next battle.")));
      if (canFill) nudge.append(h("button", { class: "stone-btn fill-lineup", onclick: () => { BC.fillLineup(tribe); syncLineup(); } }, "Fill empty slots"));
      for (const { name, button } of unitRewards) {
        const added = line.includes(name);
        button.disabled = added;
        button.textContent = added ? "In your lineup" : line.length < 5 ? "Add to lineup" : "Manage lineup";
      }
    };
    if (r.win || (r.endless && r.rewards.length)) {
      const chest = h("div", { class: "chest-big" }, h("div", { class: "lid" }));
      rw.append(chest);
      // coins and loot spill out of the bursting chest
      for (let i = 0; i < 26; i++) {
        const loot = i % 9 === 4 && r.rewards.some(x => x.burn);
        const burn = loot && r.rewards.find(x => x.burn).burn;
        const c = h("div", { class: "coinfx" + (loot ? " loot" : ""), style: `--dx:${(Math.random() * 2 - 1) * 160}px;--dy:${20 + Math.random() * 50}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${0.4 + Math.random() * 0.5}s` },
          loot ? h("img", { alt: "", src: BC.iconURL("artifacts:" + S().tribe, burn.tier, 32) }) : null);
        chest.append(c);
      }
      rewardSounds.push(setTimeout(() => BC.sfx.coin(), 500), setTimeout(() => BC.sfx.coin(), 700), setTimeout(() => BC.sfx.chime(), 900));
      if (r.rewards.some(x => x.kind === "achievement")) rewardSounds.push(setTimeout(() => BC.sfx.ach?.(), 1100));
      const line = h("div", { class: "reward-line" });
      r.rewards.forEach((x, i) => {
        if (x.kind === "unit") {
          const button = h("button", { class: "stone-btn reward-add", onclick: () => {
            if (BC.lineup(S().tribe).length >= 5) return BC.UI.openWarband("result", x.name);
            if (BC.addToLineup(S().tribe, x.name)) { BC.sfx.chime(); syncLineup(); }
          } });
          unitRewards.push({ name: x.name, button });
          line.append(h("div", { class: "reward-card new-warrior", style: `border-color:var(--gold);animation-delay:${0.3 + i * 0.25}s` },
            h("img", { class: "px", alt: "", src: BC.iconURL("units:" + x.name, 0, 64) }), h("b", {}, "New warrior: " + x.name), button));
        }
        else if (x.kind === "ash") {
          line.append(h("div", { class: "reward-card ash-reward", style: `border-color:#ff9f1c;animation-delay:${0.3 + i * 0.25}s` },
            h("div", { class: "ash-glyph", "aria-hidden": "true" }, "✦"),
            h("b", { style: "color:#ff9f1c" }, `+${x.amount} Crimson Ash`),
            h("div", { style: "color:#d9c5a0;font-size:12px" }, "Reroll burn stats in Warband")));
        }
        else if (x.kind === "achievement") { const a = BC.ACHIEVEMENTS[x.id], t = BC.BURN_TIERS[x.burn.tier], tx = BC.burnText(x.burn); line.append(h("div", { class: "reward-card", style: `border-color:${t.color};animation-delay:${0.3 + i * 0.25}s` }, h("div", { style: "color:#ffd700" }, "✦ " + a.name), h("img", { class: "px", alt: "", src: BC.iconURL("artifacts:" + S().tribe, x.burn.tier, 64) }), h("b", { style: `color:${t.color}` }, t.name), h("div", { style: "color:#7dff8a" }, tx.up), h("div", { style: "color:#ff7d7d" }, tx.down), h("button", { class: "stone-btn reward-add", onclick: () => BC.UI.openWarband("result", null, x.burn.id) }, "Equip in Warband"))); }
        else { const t = BC.BURN_TIERS[x.burn.tier], tx = BC.burnText(x.burn); line.append(h("div", { class: "reward-card", style: `border-color:${t.color};animation-delay:${0.3 + i * 0.25}s` }, h("img", { class: "px", alt: "", src: BC.iconURL("artifacts:" + S().tribe, x.burn.tier, 64) }), h("b", { style: `color:${t.color}` }, t.name), h("div", { style: "color:#7dff8a" }, tx.up), h("div", { style: "color:#ff7d7d" }, tx.down), h("button", { class: "stone-btn reward-add", onclick: () => BC.UI.openWarband("result", null, x.burn.id) }, "Equip in Warband"))); }
      });
      rw.append(line);
      if (!r.endless && lastStage === 9) rw.append(h("p", { class: "parchment", style: "max-width:520px" }, "The Collector King drowns in his own gold, and the river finally gives back its dead. Your wife's name is spoken in every village you freed. It does not bring her home."));
    } else {
      rw.append(h("p", { style: "font-style:italic;color:#c8b89a" }, r.retreat ? "You live to bleed another day." : "The collectors will count your dead by morning."));
      const ach = r.rewards.filter(x => x.kind === "achievement");
      if (ach.length) rw.append(h("div", { class: "reward-line" }, ach.map(x => { const t = BC.BURN_TIERS[x.burn.tier]; return h("div", { class: "reward-card", style: `border-color:${t.color}` }, h("div", { style: "color:#ffd700" }, "✦ " + BC.ACHIEVEMENTS[x.id].name), h("b", { style: `color:${t.color}` }, t.name)); })));
    }
    $("#result .retry").onclick = () => startBattle(lastStage, lastEndless, lastMutators);
    $("#result .to-menu").onclick = () => show("menu", true);
    const mw = $("#result .manage-warband");
    const firstBurn = r.rewards.find(x => x.burn)?.burn;
    mw.onclick = () => BC.UI.openWarband("result", (r.rewards.find(x => x.kind === "unit") || {}).name, firstBurn?.id || null);
    mw.classList.toggle("attention", !!firstBurn || r.rewards.some(x => x.kind === "unit"));
    syncLineup();
    const next = $("#result .next");
    const canNext = r.win && !r.endless && lastStage < 9;
    next.disabled = false;
    next.classList.add("primary");
    next.textContent = canNext ? "Next stage →" : "Campaign map →";
    next.onclick = () => canNext ? startBattle(lastStage + 1, false) : show("campaign", true);
    return () => rewardSounds.forEach(clearTimeout);
  };

  BC.UI.startBattle = startBattle;
})();
