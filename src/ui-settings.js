/* Settings dialog, audio mixer controls, and UI bootstrap. */
(function () {
  "use strict";
  const BC = window.BC;
  const { $, h, S, state, syncMotion, syncSaveStatus, openDialog, closeDialog, show, applyTribeVars, confirmBox } = BC.UI;

  function syncAudioControls() {
    document.querySelectorAll("[data-audio-setting]").forEach(input => {
      const value = S().settings[input.dataset.audioSetting];
      if (input.type === "checkbox") input.checked = value;
      else {
        input.value = Math.round(value * 100);
        input.setAttribute("aria-valuetext", `${input.value}%`);
        input.nextElementSibling.value = `${input.value}%`;
      }
    });
  }

  function initAudioControls() {
    document.querySelectorAll(".audio-controls").forEach(panel => {
      panel.append(h("legend", {}, "Audio"), h("label", { class: "toggle" },
        h("input", { type: "checkbox", class: "opt-sound", "data-audio-setting": "sound" }), "Sound enabled"));
      for (const [key, label] of [["masterVolume", "Master volume"], ["musicVolume", "Music"], ["effectsVolume", "Sound effects"], ["voicesVolume", "Unit voices"], ["ambienceVolume", "Ambience"]]) {
        const id = `${panel.dataset.audioSettings}-${key}`;
        panel.append(h("label", { class: "audio-level", for: id }, h("span", {}, label),
          h("input", { id, type: "range", min: 0, max: 100, step: 1, "data-audio-setting": key }), h("output", { for: id })));
      }
      panel.addEventListener("input", e => {
        const key = e.target.dataset.audioSetting;
        if (!key) return;
        S().settings[key] = e.target.type === "checkbox" ? e.target.checked : Number(e.target.value) / 100;
        if (key === "masterVolume") BC.cancelNarration();
        BC.audio.sync(); syncAudioControls(); BC.persist();
      });
    });
    syncAudioControls();
  }

  function openSettings() {
    const m = $("#settings");
    syncAudioControls();
    $(".opt-autocast", m).checked = S().settings.autocast;
    $(".opt-autocast", m).onchange = (e) => { S().settings.autocast = e.target.checked; BC.persist(); };
    $(".opt-narration", m).checked = S().settings.narration;
    $(".opt-ambience", m).checked = S().settings.ambience;
    $(".opt-narration", m).onchange = (e) => { S().settings.narration = e.target.checked; BC.persist(); BC.audio.sync(); };
    $(".opt-ambience", m).onchange = (e) => { S().settings.ambience = e.target.checked; BC.persist(); BC.audio.sync(); };
    $(".opt-motion", m).value = S().settings.motion;
    $(".opt-motion", m).onchange = e => { S().settings.motion = e.target.value; BC.persist(); syncMotion(); };
    const al = $(".ach-list", m);
    al.innerHTML = "";
    const tribe = S().tribe || "offense";
    const achEntries = Object.entries(BC.ACHIEVEMENTS);
    const achEarned = achEntries.filter(([id]) => S().achievements[id]).length;
    al.append(h("b", { style: "color:var(--gold)" }, `Honours & Achievements (${achEarned}/${achEntries.length})`));
    for (const [id, a] of achEntries) {
      const got = !!S().achievements[id];
      const tier = BC.BURN_TIERS[a.reward];
      al.append(h("div", { class: "ach" + (got ? " got" : ""), "data-tip": `Reward: ${tier.name} — ${tier.lore}` },
        h("img", { class: "px ach-icon", alt: "", src: BC.iconURL("artifacts:" + tribe, a.reward, 32) }),
        h("div", {}, h("b", {}, a.name), h("small", {}, `${a.desc} · Reward: ${tier.name}`)),
        h("span", { class: "ach-state" }, got ? "Earned" : "Locked")));
    }
    $(".close", m).onclick = () => closeDialog(m);
    $(".close-icon", m).onclick = () => closeDialog(m);
    $(".export-save", m).onclick = () => {
      const blob = new Blob([BC.exportSave()], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: `beast-and-crimson-save-${new Date().toISOString().slice(0, 10)}.json`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      const status = $(".save-status", m);
      status.textContent = "Save exported.";
      status.classList.remove("save-warning");
    };
    const importInput = $(".import-file", m);
    $(".import-save", m).onclick = () => { importInput.value = ""; importInput.click(); };
    importInput.onchange = async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      let text;
      try { text = await file.text(); }
      catch {
        const status = $(".save-status", m);
        status.textContent = "Could not read save file.";
        status.classList.add("save-warning");
        return;
      }
      if (!(await confirmBox("Replace all current progress with the imported save?"))) return;
      const res = BC.importSave(text);
      if (!res.ok) {
        const status = $(".save-status", m);
        status.textContent = res.error;
        status.classList.add("save-warning");
        return;
      }
      syncMotion(); syncAudioControls(); BC.audio.sync();
      closeDialog(m); show("menu", true);
    };
    const fsBtn = $(".toggle-fullscreen", m);
    if (fsBtn) {
      const canFs = !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;
      fsBtn.classList.toggle("hidden", !canFs);
      const syncFs = () => { fsBtn.textContent = document.fullscreenElement ? "Exit fullscreen (F11)" : "Enter fullscreen (F11)"; };
      syncFs();
      if (!fsBtn.dataset.bound) {
        fsBtn.dataset.bound = "1";
        document.addEventListener("fullscreenchange", syncFs);
      }
      fsBtn.onclick = () => {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      };
    }
    $(".replay-intro", m).onclick = () => { closeDialog(m); state.introRecap = false; show("intro", true); };
    $(".replay-tutorial", m).disabled = !S().tribe;
    $(".replay-tutorial", m).onclick = () => {
      BC.resetTutorial(); closeDialog(m); BC.UI.startBattle(0, false);
    };
    $(".reset", m).onclick = async () => {
      if (!(await confirmBox("Erase every stage, warrior and Runic Burn? This cannot be undone."))) return;
      BC.resetSave(); syncMotion(); syncAudioControls(); BC.audio.sync(); closeDialog(m); show("menu", true);
    };
    syncSaveStatus(); openDialog(m, () => closeDialog(m), ".opt-sound");
  }

  BC.UI.syncAudioControls = syncAudioControls;
  BC.UI.openSettings = openSettings;

  initAudioControls();
  if (S().tribe) applyTribeVars(S().tribe);
  BC.UI.boot();
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !window.__BC_NO_SW) {
    addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then((reg) => {
        const sw = reg.active || navigator.serviceWorker.controller;
        if (!sw || !window.BC_ASSETS) return;
        const urls = ["assets/music/bc_menu_music.mp3", "assets/music/bc_battle_music.mp3", ...Object.values(BC.NARRATION_CLIPS || {})];
        for (let i = 1; i <= BC.STAGES.length; i++) urls.push(`assets/art/stage-${String(i).padStart(2, "0")}.png`);
        for (const group of ["units", "bases", "enemies", "tiles", "keeps", "props", "artifacts"]) {
          for (const v of Object.values(window.BC_ASSETS[group] || {})) if (v?.src) urls.push("assets/" + v.src);
        }
        sw.postMessage({ type: "WARM_OFFLINE", urls });
      }).catch(() => {});
    }, { once: true });
  }
})();
