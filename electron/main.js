"use strict";

const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, screen } = require("electron");

// Desktop builds should play music/SFX immediately and let Chromium's audio
// service reach PipeWire / PulseAudio / ALSA cleanly across Linux sandboxes.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-features", "AudioServiceSandbox");

function statePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowState() {
  const fallback = { width: 1280, height: 720, maximized: false, fullScreen: false };
  try {
    const raw = JSON.parse(fs.readFileSync(statePath(), "utf8"));
    const width = Number.isFinite(raw.width) ? Math.max(640, Math.round(raw.width)) : fallback.width;
    const height = Number.isFinite(raw.height) ? Math.max(360, Math.round(raw.height)) : fallback.height;
    const state = { width, height, maximized: !!raw.maximized, fullScreen: !!raw.fullScreen };
    if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      const visible = screen.getAllDisplays().some(d => {
        const b = d.workArea;
        return raw.x + width > b.x + 80 && raw.x < b.x + b.width - 80 && raw.y + height > b.y + 80 && raw.y < b.y + b.height - 80;
      });
      if (visible) { state.x = Math.round(raw.x); state.y = Math.round(raw.y); }
    }
    return state;
  } catch {
    return fallback;
  }
}

function createWindow() {
  const saved = loadWindowState();
  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    x: saved.x,
    y: saved.y,
    minWidth: 640,
    minHeight: 360,
    title: "Beast and Crimson",
    icon: path.join(__dirname, "..", "assets", "art", "crest.png"),
    backgroundColor: "#0c0907",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (saved.fullScreen) win.setFullScreen(true);
  else if (saved.maximized) win.maximize();

  let saveTimer = null;
  let lastNormalBounds = { width: saved.width, height: saved.height, x: saved.x, y: saved.y };
  const recordBounds = () => {
    if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) {
      lastNormalBounds = win.getBounds();
    }
  };
  const writeState = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    recordBounds();
    const payload = Object.assign({}, lastNormalBounds, {
      maximized: win.isMaximized(),
      fullScreen: win.isFullScreen(),
    });
    try { fs.writeFileSync(statePath(), JSON.stringify(payload, null, 2)); } catch {}
  };
  const scheduleSave = () => {
    recordBounds();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writeState, 300);
  };
  for (const ev of ["resize", "move", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) {
    win.on(ev, scheduleSave);
  }
  win.on("close", writeState);

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  win.loadFile(path.join(__dirname, "..", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
