/* Loading screen and intro cut-scene. */
(function () {
  "use strict";
  const BC = window.BC;
  const { $, h, S, ICON_COLOR, TRIBE_ROLE, SCREENS, state, show } = BC.UI;

  const LOAD_STAGES = [[0, "Rousing the tribes"], [0.3, "Awakening thirty warriors"], [0.6, "Lighting the totems"], [0.9, "The crown is watching"]];
  const RECAP_AFTER = 7 * 24 * 3600 * 1000;   // absence after which the story recap plays on launch
  const LOAD_MIN_FIRST = 2600, LOAD_MIN_RETURN = 600;   // ms the screen stays up, so it is seen rather than flashed

  // A carved dark-iron ritual brazier & rising embers that ignite as the loading bar fills.
  function drawBrazier(g, t, p, flare = 0) {
    const W = 72, H = 84, cx = 36;
    g.clearRect(0, 0, W, H);
    const boost = Math.min(1, p + flare * 0.6);
    // Warm radial hearth halo behind the cauldron
    const halo = g.createRadialGradient(cx, 44, 2, cx, 44, 34);
    halo.addColorStop(0, `rgba(255,115,35,${(0.14 + 0.44 * boost + flare * 0.3).toFixed(3)})`);
    halo.addColorStop(0.55, `rgba(190,28,12,${(0.08 + 0.22 * boost).toFixed(3)})`);
    halo.addColorStop(1, "rgba(120,10,6,0)");
    g.fillStyle = halo;
    g.fillRect(0, 8, W, 72);

    // Forged iron tripod legs & stepped stone plinth
    g.fillStyle = "#160d0b";
    g.fillRect(18, 75, 36, 5);
    g.fillRect(22, 71, 28, 4);
    g.fillStyle = "#2b1b15";
    g.fillRect(20, 75, 32, 1);
    g.fillStyle = "#1d1210";
    g.fillRect(24, 62, 4, 10);
    g.fillRect(44, 62, 4, 10);
    g.fillRect(34, 63, 4, 9);

    // Carved cauldron bowl with gold rim & glowing rune slits
    for (let y = 0; y < 13; y++) {
      const w = 44 - Math.round(y * 1.6);
      const x0 = Math.round(cx - w / 2);
      g.fillStyle = y === 0 ? "#e6be5a" : y === 1 ? "#8b6320" : y < 5 ? "#3a251c" : "#221511";
      g.fillRect(x0, 51 + y, w, 1);
      if (y === 0) {
        g.fillStyle = "#fff1b8";
        g.fillRect(x0 + 6, 51, w - 12, 1);
      }
    }
    // Horned handles on cauldron sides
    g.fillStyle = "#6e4e1e";
    g.fillRect(11, 50, 3, 4); g.fillRect(10, 48, 2, 3);
    g.fillRect(58, 50, 3, 4); g.fillRect(60, 48, 2, 3);
    // Glowing rune marks on the iron belly
    const runeGlow = 0.25 + 0.75 * boost;
    g.fillStyle = `rgba(255,110,36,${runeGlow.toFixed(3)})`;
    g.fillRect(27, 56, 2, 4); g.fillRect(35, 55, 2, 5); g.fillRect(43, 56, 2, 4);

    // Bed of pulsing crimson-gold coals
    const coals = ["#ff4500", "#ff9f2e", "#b81414", "#ffd97d"];
    for (let i = 0; i < 15; i++) {
      const pulse = 0.45 + 0.55 * boost * (0.62 + 0.38 * Math.sin(t * 5.2 + i * 1.4));
      g.fillStyle = coals[i % coals.length];
      g.globalAlpha = Math.min(1, pulse + flare * 0.4);
      g.fillRect(18 + Math.round(i * 2.4), 49 + (i % 2), 3, 2);
    }
    g.globalAlpha = 1;

    // Multi-layered pixel flames + rising sparks
    const count = 14 + Math.round(boost * 54) + Math.round(flare * 26);
    const height = 8 + boost * 34 + flare * 10;
    const size = 2.4 + boost * 3.8 + flare * 1.4;
    for (let i = 0; i < count; i++) {
      const hh = (t * 1.05 + i * 0.137) % 1;
      const spread = (i % 7 - 3) * (1.8 - hh * 1.1);
      const sway = Math.sin(i * 9.7 + t * 3.6) * (4.5 + boost * 3.5) * hh;
      const r = Math.max(1, Math.round((1 - hh * 0.88) * size));
      const rgb = hh < 0.24 ? "255,246,190" : hh < 0.56 ? "255,152,38" : hh < 0.82 ? "228,48,16" : "138,14,18";
      const alpha = (1 - hh) * (0.38 + boost * 0.62);
      g.fillStyle = `rgba(${rgb},${Math.min(1, alpha).toFixed(3)})`;
      g.fillRect(Math.round(cx + spread + sway - r / 2), Math.round(49 - hh * height), r, r);
    }
  }

  function boot() {
    const tip = $("#loading .tip"), tipBody = $("#loading .tip-body") || tip;
    const screen = $("#loading"), bar = $("#loading .progress"), pctEl = $("#loading .load-pct");
    const stageText = $("#loading .load-stage"), prompt = $("#loading .begin-prompt"), emblem = $("#loading .emblem");
    const g = $("#loading .brazier").getContext("2d");
    const skyCv = $("#loading .load-sky"), skyG = skyCv ? skyCv.getContext("2d") : null;
    const skyMotes = Array.from({ length: 52 }, (_, i) => ({
      x: (i * 73) % 480, y: (i * 47) % 270,
      vx: ((i % 5) - 2) * 3.2, vy: -8 - (i % 7) * 4.5,
      s: i % 4 === 0 ? 2 : 1, warm: i % 3 !== 0, p: i * 0.9,
    }));
    const setTip = (text, fade = false) => {
      if (!fade || BC.reducedMotion) { tipBody.textContent = text; return; }
      tip.classList.add("fading");
      setTimeout(() => { tipBody.textContent = text; tip.classList.remove("fading"); }, 220);
    };
    const tips = BC.TIPS.map(text => [Math.random(), text]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    let ti = 0, real = 0, shown = 0, loaded = false, failed = false, settled = false, igniteT = 0, igniting = false, raf, last = performance.now();
    // Players back after a long gap get the short recap before the menu.
    const away = S().seenIntro && S().lastPlayed > 0 && Date.now() - S().lastPlayed > RECAP_AFTER;
    S().lastPlayed = Date.now(); BC.persist();
    const started = last, minimum = S().seenIntro ? LOAD_MIN_RETURN : LOAD_MIN_FIRST;
    setTip(tips[0], false);
    const tipTimer = setInterval(() => { ti = (ti + 1) % tips.length; setTip(tips[ti], true); }, 3400);

    const drawSky = (t, p, flare) => {
      if (!skyG) return;
      const W = 480, H = 270;
      skyG.clearRect(0, 0, W, H);
      const glowA = 0.14 + 0.24 * p + flare * 0.28;
      const grd = skyG.createRadialGradient(W / 2, H * 0.46, 8, W / 2, H * 0.5, 220);
      grd.addColorStop(0, `rgba(210,38,18,${glowA.toFixed(3)})`);
      grd.addColorStop(0.55, `rgba(92,10,12,${(glowA * 0.55).toFixed(3)})`);
      grd.addColorStop(1, "rgba(0,0,0,0)");
      skyG.fillStyle = grd;
      skyG.fillRect(0, 0, W, H);
      if (BC.reducedMotion) return;
      for (const m of skyMotes) {
        const y = ((m.y + t * m.vy) % H + H) % H;
        const x = ((m.x + t * m.vx + Math.sin(t * 1.4 + m.p) * 6) % W + W) % W;
        const edge = Math.sin((y / H) * Math.PI);
        const a = edge * (0.2 + 0.55 * p + flare * 0.35);
        skyG.fillStyle = m.warm ? `rgba(255,150,55,${a.toFixed(3)})` : `rgba(218,185,130,${(a * 0.65).toFixed(3)})`;
        skyG.fillRect(x | 0, y | 0, m.s, m.s);
      }
    };

    // First-run players tap once so the soundtrack is allowed to play from the start.
    const awaitGesture = () => new Promise(resolve => {
      const { sound, masterVolume } = S().settings;
      if (S().seenIntro || !sound || !masterVolume || BC.audio.isUnlocked()) return resolve(false);
      screen.classList.add("awaiting");
      prompt.classList.remove("hidden");
      const go = (e) => {
        if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
        removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true);
        prompt.classList.add("hidden"); screen.classList.remove("awaiting");
        screen.classList.add("igniting");
        igniting = true;
        BC.sfx.awaken?.();
        resolve(true);
      };
      addEventListener("pointerdown", go, true); addEventListener("keydown", go, true);
    });

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (igniting) igniteT = Math.min(1, igniteT + dt * 3.2);
      // The bar follows real loading but never outruns the minimum display time.
      const target = Math.min(real, (now - started) / minimum);
      shown += (target - shown) * Math.min(1, dt * 7);
      if (target >= 1 && shown > 0.995) shown = 1;
      const pct = Math.round(shown * 100);
      $(".progress-fill", screen).style.width = pct + "%";
      $(".claw", screen).style.left = `${pct}%`;
      bar.setAttribute("aria-valuenow", pct);
      if (pctEl) pctEl.textContent = pct + "%";
      screen.style.setProperty("--p", shown.toFixed(3));
      emblem.style.setProperty("--p", shown.toFixed(3));
      if (!settled) stageText.textContent = LOAD_STAGES.filter(([from]) => shown >= from).at(-1)[1] + "…";
      const animT = BC.reducedMotion ? 0 : (now - started) / 1000;
      const flare = igniting ? Math.sin(igniteT * Math.PI * 0.85) : 0;
      drawSky(animT, shown, flare);
      drawBrazier(g, animT, shown, flare);
      if (shown >= 1 && loaded && !settled) { settled = true; finish(); }
      if (!failed && document.body.dataset.screen !== "menu" && document.body.dataset.screen !== "intro") {
        raf = requestAnimationFrame(frame);
      }
    };
    const finish = async () => {
      stageText.textContent = S().seenIntro ? "Ready" : "The rebellion awaits";
      const woke = await awaitGesture();
      clearInterval(tipTimer);
      state.introRecap = away;
      setTimeout(() => {
        cancelAnimationFrame(raf);
        screen.classList.remove("igniting");
        show(S().seenIntro && !away ? "menu" : "intro", true);
      }, woke ? 420 : 320);
    };
    Promise.all([BC.loadAssets((p) => { real = p; }), S().seenIntro && !away ? null : BC.loadIntroArt()]).then(() => {
      loaded = true; real = 1;
      if (BC.assetWarnings?.length) stageText.dataset.warn = `${BC.assetWarnings.length} sprite(s) unavailable, using fallbacks`;
    }).catch((err) => {
      failed = true;
      cancelAnimationFrame(raf);
      clearInterval(tipTimer);
      stageText.textContent = "Loading halted";
      setTip("Could not load game assets: " + String(err.message || err), false);
    });
    raf = requestAnimationFrame(frame);
  }

  SCREENS.intro = () => {
    const cv = $("#intro-canvas"), g = cv.getContext("2d");
    const sub = $("#intro .subtitle"), pipsEl = $("#intro .intro-pips");
    let raf, last = performance.now(), finished = false;
    BC.loadIntroArt();
    const scene = BC.IntroScene.create({ makeCanvas: (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h }) });
    const finish = () => { if (finished) return; finished = true; S().seenIntro = true; BC.persist(); state.menuReveal = true; show("menu", true, { required: true }); };
    const recap = state.introRecap; state.introRecap = false;
    const beatsList = recap ? BC.INTRO_RECAP : BC.INTRO;
    const pipNodes = beatsList.map(() => h("i", {}));
    if (pipsEl) pipsEl.replaceChildren(...pipNodes);

    // The three tribes, named: shown on the title-card beat.
    const card = $("#intro .title-card"), tribesEl = $(".tc-tribes", card);
    tribesEl.textContent = "";
    for (const id of ["offense", "defense", "greed"]) {
      const t = BC.TRIBES[id];
      tribesEl.append(h("div", { class: "tc-tribe", style: `--glow:${ICON_COLOR[id]}` },
        h("img", { src: BC.iconURL("bases:" + id, 0, 96), alt: "" }),
        h("h3", {}, t.name),
        h("span", { class: "tc-role" }, TRIBE_ROLE[id]),
        h("span", { class: "tc-word" }, `${t.word} ${t.pron}`)));
    }

    // Subtitle: typed letter by letter on the intro clock, so it stays in step with the picture.
    let chars = [], schedule = [], shown = 0, typingFor = 1, spoken = false, held = 0;
    const TYPE_DELAY = 0.35, TYPE_RATE = 24;   // seconds before typing starts; letters per second
    const OVERRUN = 1.5;                       // most the clock will wait, in seconds, for a narrator still speaking
    const buildSubtitle = (text) => {
      sub.textContent = "";
      chars = [];
      let word = null;
      const visual = h("span", { "aria-hidden": "true" });
      for (const seg of BC.introSegments(text)) for (const ch of seg.text) {
        if (ch === " ") { visual.append(" "); word = null; continue; }
        if (!word) { word = h("span", { class: "w" }); visual.append(word); }
        const span = h("span", { class: "ch" + (seg.em ? " em" : "") }, ch);
        word.append(span); chars.push(span);
      }
      sub.append(h("span", { class: "sr-only" }, BC.introPlain(text)), visual);
      schedule = BC.typeSchedule(BC.introPlain(text));
      shown = 0;
    };
    const typeSubtitle = (beat) => {
      const since = tl.time - beat.at;
      sub.style.opacity = since > beat.dur - 0.4 && !BC.narrating() ? 0 : 1;
      const progress = BC.reducedMotion ? 1 : (since - TYPE_DELAY) / typingFor;
      const count = BC.typedCount(schedule, progress);
      while (shown < count) chars[shown++].classList.add("on");
    };

    const tl = BC.createTimeline(beatsList, {
      onBeat: (beat, idx) => {
        buildSubtitle(beat.text);
        // Type for at most ~65% of the beat so the line can be read before it fades.
        typingFor = Math.max(0.5, Math.min(beat.dur * 0.65 - TYPE_DELAY, chars.length / TYPE_RATE));
        card.classList.toggle("show", !!beat.card);
        pipNodes.forEach((p, k) => { p.classList.toggle("on", k === idx); p.classList.toggle("past", k < idx); });
        spoken = false; held = 0;
        if (beat.sfx) BC.sfx[beat.sfx]?.();
        if (beat.music) BC.audio.cueMusic(true);
      },
      onEnd: finish,
    });
    // Skipping: tap / Space / Enter / → moves to the next beat; holding Esc or the Skip button ends the story.
    const HOLD = 0.8, STEP_GUARD = 220;
    const root = $("#intro"), skipBtn = $(".skip", root), hint = $(".skip-hint", root);
    const holders = new Set();
    let holdT = 0, releasedAt = 1, lastStep = 0;
    const setHold = (v) => skipBtn.style.setProperty("--hold", v.toFixed(3));
    const skipAll = () => { BC.sfx.click(); finish(); };
    const advance = () => {
      const now = performance.now();
      if (finished || now - lastStep < STEP_GUARD) return;
      lastStep = now;
      BC.cancelNarration(); BC.sfx.click();
      tl.next();
    };
    const hold = (src, on) => { if (on) holders.add(src); else holders.delete(src); };
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") { e.preventDefault(); hold("key", true); return; }
      if ([" ", "Enter", "ArrowRight"].includes(e.key) && !e.repeat && !e.target.closest?.("button")) { e.preventDefault(); advance(); }
    };
    const onKeyUp = (e) => { if (e.key === "Escape") hold("key", false); };
    const onBlur = () => holders.clear();
    const onVisibility = () => {
      // A hidden tab pauses the story; the narrator repeats the current line on return.
      tl.pause(document.hidden);
      if (document.hidden) { BC.cancelNarration(); holders.clear(); }
      else { last = performance.now(); spoken = false; }
    };
    const release = () => { releasedAt = holdT; hold("ptr", false); skipBtn.blur(); };   // blur: Space afterwards advances, not skips
    skipBtn.onpointerdown = () => { releasedAt = 1; hold("ptr", true); };
    skipBtn.onpointerup = release; skipBtn.onpointerleave = release; skipBtn.onpointercancel = release;
    // A keyboard activation (detail 0) skips outright; releasing before full hold advances one beat.
    skipBtn.onclick = (e) => { if (e.detail === 0) skipAll(); else if (releasedAt < HOLD) advance(); };
    root.onclick = (e) => { if (!e.target.closest(".skip")) advance(); };
    addEventListener("keydown", onKeyDown); addEventListener("keyup", onKeyUp); addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    const touch = matchMedia("(pointer: coarse)").matches;
    hint.textContent = touch ? "Tap to advance · hold Skip to end" : "Space or click to advance · hold Esc to skip";
    hint.classList.add("show");
    const hintTimer = setTimeout(() => hint.classList.remove("show"), 5000);

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      holdT = holders.size ? holdT + dt : 0;
      setHold(Math.min(1, holdT / HOLD));
      if (holdT >= HOLD) { skipAll(); return; }
      const beat = tl.beat();
      // The narrator starts with the first letters; if still speaking as the beat closes, let the picture ease to a near stop.
      let rate = 1;
      if (beat && !spoken && tl.time - beat.at >= TYPE_DELAY) { spoken = true; if (beat.voice) BC.narrate(beat.voice, "intro:" + beatsList.indexOf(beat)); }
      if (beat && BC.narrating() && tl.time >= beat.at + beat.dur - 0.5 && held < OVERRUN) { held += dt; rate = 0.3; }
      tl.update(dt * rate);
      if (finished) return;
      if (tl.beat()) typeSubtitle(tl.beat());
      scene.draw(g, tl, dt, BC.reducedMotion);
      raf = requestAnimationFrame(frame);
    };
    tl.start();
    raf = requestAnimationFrame(frame);
    return () => {
      finished = true; cancelAnimationFrame(raf); clearTimeout(hintTimer);
      card.classList.remove("show"); hint.classList.remove("show"); setHold(0);
      removeEventListener("keydown", onKeyDown); removeEventListener("keyup", onKeyUp); removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      root.onclick = skipBtn.onclick = skipBtn.onpointerdown = skipBtn.onpointerup = skipBtn.onpointerleave = skipBtn.onpointercancel = null;
      BC.cancelNarration();
    };
  };

  BC.UI.boot = boot;
})();
