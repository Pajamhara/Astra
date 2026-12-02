// Mise à jour automatique via GitHub Releases (electron-updater).
// L'interface (fenêtre aux couleurs de l'application) est dessinée par le renderer : ce fichier lui envoie l'état.
const { app, shell } = require("electron");
const { autoUpdater } = require("electron-updater");

let win = null;
let manual = false;

// Adresse de la page des releases, déduite du champ "repository" de package.json
function releasesUrl() {
  try {
    const r = require("../../package.json").repository;
    const url = (typeof r === "string" ? r : r && r.url) || "";
    const m = url.match(/github\.com[/:]([^/]+\/[^/.]+)/);
    return m ? `https://github.com/${m[1]}/releases/latest` : null;
  } catch {
    return null;
  }
}

const send = (state) => {
  if (win && !win.isDestroyed()) win.webContents.send("updater:status", { app: app.getName(), current: app.getVersion(), ...state });
};

const showWindow = () => {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show(); // l'appli peut tourner en arrière-plan (zone de notification)
};

// Notes de version (HTML ou liste) -> texte brut lisible
function notesText(info) {
  let n = info && info.releaseNotes;
  if (Array.isArray(n)) n = n.map((x) => x && x.note).filter(Boolean).join("\n\n");
  if (typeof n !== "string") return "";
  return n
    .replace(/<\/(p|li|h\d|div)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n").trim().slice(0, 1500);
}

function init(browserWindow) {
  win = browserWindow;
  autoUpdater.autoDownload = false; // on demande d'abord à l'utilisateur
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    manual = false;
    showWindow();
    // macOS : l'installation automatique exige une application signée (compte Apple Developer) :
    // on propose d'ouvrir la page de téléchargement de la release.
    send({ state: "available", version: info.version, notes: notesText(info), manualDownload: process.platform === "darwin" && !!releasesUrl() });
  });

  autoUpdater.on("update-not-available", () => {
    if (manual) send({ state: "uptodate" });
    manual = false;
  });

  autoUpdater.on("download-progress", (p) => {
    win.setProgressBar(p.percent / 100);
    send({ state: "downloading", percent: Math.round(p.percent), transferred: p.transferred, total: p.total, speed: p.bytesPerSecond });
  });

  autoUpdater.on("update-downloaded", (info) => {
    win.setProgressBar(-1);
    showWindow();
    send({ state: "ready", version: info.version });
  });

  autoUpdater.on("error", (err) => {
    // Hors ligne ou GitHub injoignable : silencieux au démarrage
    console.error("[updater]", err && err.message);
    if (win && !win.isDestroyed()) win.setProgressBar(-1);
    send(manual ? { state: "error", message: "Vérifie ta connexion Internet puis réessaie." } : { state: "idle" });
    manual = false;
  });
}

function check({ isManual = false } = {}) {
  manual = isManual;
  if (!app.isPackaged) {
    if (isManual) send({ state: "dev" });
    return;
  }
  autoUpdater.checkForUpdates().catch(() => {});
}

function download() {
  send({ state: "downloading", percent: 0, transferred: 0, total: 0, speed: 0 });
  return autoUpdater.downloadUpdate().catch((e) => send({ state: "error", message: String((e && e.message) || e) }));
}

const install = () => autoUpdater.quitAndInstall();
const openPage = () => { const u = releasesUrl(); if (u) return shell.openExternal(u); };

module.exports = { init, check, download, install, openPage };
