const { app, BrowserWindow, ipcMain, dialog, Menu, Tray, nativeImage, nativeTheme } = require("electron");
const path = require("path");
const fs = require("fs");

const config = require("./config");
const db = require("./db");
const updater = require("./updater");

let win = null;
let tray = null;
// Au démarrage de l'ordinateur, Windows relance l'application avec cet argument : elle reste alors dans la zone de notification
const LOGIN_OPTIONS = { args: ["--hidden"] };
const startHidden = process.argv.includes("--hidden") || (process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin);

let quitting = false; // vrai quand l'utilisateur quitte vraiment l'application

const iconFile = () =>
  path.join(__dirname, "../../build", process.platform === "win32" ? "icon.ico" : "icon.png");

function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showWindow);
}

app.on("before-quit", () => {
  quitting = true;
});

/* ---------- API exposée au renderer ---------- */

const api = {
  ...db.api,

  version: () => app.getVersion(),
  getConfig: () => config.get(),
  setConfig: (patch) => {
    const c = config.save(patch || {});
    if (patch && patch.theme) nativeTheme.themeSource = c.theme;
    return c;
  },

  checkUpdates: () => updater.check({ isManual: true }),

  exportItemsCsv: async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: "Exporter l'inventaire",
      defaultPath: `atlas-inventaire-${stamp}.csv`,
      filters: [{ name: "Fichier CSV", extensions: ["csv"] }],
    });
    if (canceled || !filePath) return false;
    const STATUS = { owned: "Possédé", sold: "Vendu", broken: "Hors service", gifted: "Donné" };
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const money = (n) => (n == null ? "" : String(n).replace(".", ","));
    const head = ["Nom", "Marque", "Modèle", "Catégorie", "N° de série", "Date d'achat", "Prix", "Vendeur", "Fin de garantie", "Statut", "Machine", "Date de sortie", "Prix de vente", "Notes"];
    const rows = db.api.listItems({}).map((i) => [
      i.name, i.brand, i.model, i.category_name, i.serial, i.purchase_date, money(i.price), i.vendor,
      i.warranty_end, STATUS[i.status], i.machine_name, i.exit_date, money(i.sold_price), i.notes,
    ]);
    // BOM UTF-8 + point-virgule : s'ouvre correctement dans Excel en français
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
    fs.writeFileSync(filePath, csv, "utf8");
    return true;
  },

  backup: async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: "Sauvegarder les données Atlas",
      defaultPath: `atlas-sauvegarde-${stamp}.db`,
      filters: [{ name: "Base Atlas", extensions: ["db"] }],
    });
    if (canceled || !filePath) return false;
    await db.backupTo(filePath);
    return true;
  },

  restore: async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: "Restaurer une sauvegarde Atlas",
      filters: [{ name: "Base Atlas", extensions: ["db"] }],
      properties: ["openFile"],
    });
    if (canceled || !filePaths[0]) return false;

    // Vérifie que le fichier ressemble bien à une base Atlas
    const Database = require("better-sqlite3");
    try {
      const probe = new Database(filePaths[0], { readonly: true, fileMustExist: true });
      probe.prepare("SELECT 1 FROM items LIMIT 1").get();
      probe.prepare("SELECT 1 FROM machines LIMIT 1").get();
      probe.close();
    } catch {
      dialog.showErrorBox("Fichier invalide", "Ce fichier n'est pas une sauvegarde Atlas valide.");
      return false;
    }

    const { response } = await dialog.showMessageBox(win, {
      type: "warning",
      title: "Restaurer la sauvegarde",
      message: "Les données actuelles seront remplacées.",
      detail: "Atlas va redémarrer après la restauration.",
      buttons: ["Restaurer", "Annuler"],
      defaultId: 1,
      cancelId: 1,
    });
    if (response !== 0) return false;

    const target = dbFile();
    db.close();
    fs.copyFileSync(filePaths[0], target);
    app.relaunch();
    app.exit(0);
    return true;
  },
};

ipcMain.handle("api", (_event, name, ...args) => {
  if (!Object.prototype.hasOwnProperty.call(api, name)) throw new Error(`API inconnue : ${name}`);
  return api[name](...args);
});

const dbFile = () => path.join(app.getPath("userData"), "atlas.db");

/* ---------- Fenêtre ---------- */

function createWindow() {
  const cfg = config.get();
  nativeTheme.themeSource = cfg.theme;

  const iconPath = iconFile();
  win = new BrowserWindow({
    width: cfg.windowWidth,
    height: cfg.windowHeight,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: cfg.theme === "dark" ? "#12111a" : "#f5f4fb",
    title: `Atlas v${app.getVersion()}`,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadFile(path.join(__dirname, "../renderer/index.html"));
  win.once("ready-to-show", () => { if (!startHidden || !tray) win.show(); });

  // Garde la version dans le titre de la fenêtre
  win.on("page-title-updated", (e) => e.preventDefault());

  // Fermer la fenêtre = réduire dans la zone de notification (sauf « Quitter »)
  win.on("close", (e) => {
    if (quitting || !config.get().closeToTray) return;
    e.preventDefault();
    win.hide();
    if (tray && !config.get().trayHintShown && process.platform === "win32") {
      config.save({ trayHintShown: true });
      tray.displayBalloon({
        iconType: "info",
        title: "Atlas continue de tourner",
        content: "Clique sur l'icône de la zone de notification pour rouvrir l'application, ou fais un clic droit pour la quitter.",
      });
    }
  });

  // Mémorise la taille de la fenêtre
  let timer = null;
  win.on("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!win || win.isDestroyed() || win.isMaximized() || win.isMinimized()) return;
      const [w, h] = win.getSize();
      config.save({ windowWidth: w, windowHeight: h });
    }, 400);
  });

  // Les liens externes s'ouvrent dans le navigateur
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) require("electron").shell.openExternal(url);
    return { action: "deny" };
  });

  // Vérifie les mises à jour au démarrage, puis toutes les 6 heures (l'appli reste ouverte)
  updater.init(win);
  win.webContents.once("did-finish-load", () => setTimeout(() => updater.check(), 2500));
  if (!updateTimer) updateTimer = setInterval(() => updater.check(), 6 * 60 * 60 * 1000);
}

let updateTimer = null;

function createTray() {
  const file = iconFile();
  if (!fs.existsSync(file)) return;
  // Windows lit directement l'.ico multi-tailles ; macOS/Linux ont besoin d'une petite image
  tray = new Tray(process.platform === "win32" ? file : nativeImage.createFromPath(file).resize({ width: 18, height: 18 }));
  tray.setToolTip(`Atlas v${app.getVersion()}`);
  const items = [{ label: `Ouvrir ${app.getName()}`, click: showWindow }];
  // Le démarrage automatique n'existe que sous Windows et macOS, et n'a de sens que pour l'application installée
  if (process.platform !== "linux") {
    items.push({
      label: "Lancer au démarrage de l'ordinateur",
      type: "checkbox",
      enabled: app.isPackaged,
      checked: app.getLoginItemSettings(LOGIN_OPTIONS).openAtLogin,
      click: (item) => app.setLoginItemSettings({ ...LOGIN_OPTIONS, openAtLogin: item.checked }),
    });
  }
  items.push({
    label: "Quitter",
    click: () => {
      quitting = true;
      app.quit();
    },
  });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.on("click", showWindow);
}

app.whenReady().then(() => {
  config.init(app.getPath("userData"));
  db.init(dbFile());
  Menu.setApplicationMenu(null);
  createWindow();
  createTray();
  app.on("activate", showWindow); // clic sur l'icône du Dock (macOS)
});

app.on("window-all-closed", () => {
  // Avec la réduction en zone de notification, cet événement n'arrive qu'à la vraie fermeture
  if (quitting || !config.get().closeToTray) {
    db.close();
    if (process.platform !== "darwin") app.quit();
  }
});

app.on("will-quit", () => db.close());
