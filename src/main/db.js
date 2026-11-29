// Base SQLite d'Atlas : catégories, machines, matériel, historique d'installation, journal
const Database = require("better-sqlite3");

let db = null;

const DEFAULT_CATEGORIES = [
  ["Processeur", "🧠", "#6fa8dc"],
  ["Carte graphique", "🎮", "#e5736b"],
  ["Mémoire (RAM)", "🧩", "#4fb3c9"],
  ["Stockage", "💾", "#e0894f"],
  ["Carte mère", "🔌", "#4fb98a"],
  ["Alimentation", "⚡", "#e0b062"],
  ["Boîtier", "🗄️", "#8895a5"],
  ["Refroidissement", "❄️", "#7fd1c8"],
  ["Écran", "🖥️", "#c27bc4"],
  ["Périphérique", "⌨️", "#d98fb0"],
  ["Réseau", "🌐", "#a3b45f"],
  ["Autre", "📦", "#8b8fa3"],
];

const MACHINE_KINDS = ["PC fixe", "Portable", "Serveur / NAS", "Console", "Smartphone / Tablette", "Autre"];
const EVENT_TYPES = {
  upgrade: "Upgrade",
  ajout: "Ajout",
  retrait: "Retrait",
  reparation: "Réparation",
  maintenance: "Entretien",
  systeme: "Système",
  autre: "Autre",
};
const EXIT_STATUSES = ["sold", "broken", "gifted"];

function init(file) {
  db = new Database(file);
  db.pragma("foreign_keys = ON");
  migrate();
  return db;
}

function close() {
  if (db) db.close();
  db = null;
}

function migrate() {
  const version = db.pragma("user_version", { simple: true });
  if (version < 1) {
    db.exec(`
      CREATE TABLE categories (
        id    INTEGER PRIMARY KEY AUTOINCREMENT,
        name  TEXT NOT NULL UNIQUE,
        emoji TEXT NOT NULL DEFAULT '📦',
        color TEXT NOT NULL DEFAULT '#a899ea'
      );
      CREATE TABLE machines (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT NOT NULL,
        kind          TEXT NOT NULL DEFAULT 'PC fixe',
        acquired_date TEXT,
        retired_date  TEXT,
        notes         TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE items (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT NOT NULL,
        brand         TEXT NOT NULL DEFAULT '',
        model         TEXT NOT NULL DEFAULT '',
        category_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        serial        TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL,
        price         REAL NOT NULL DEFAULT 0 CHECK (price >= 0),
        vendor        TEXT NOT NULL DEFAULT '',
        warranty_end  TEXT,
        status        TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned','sold','broken','gifted')),
        exit_date     TEXT,
        sold_price    REAL,
        notes         TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX idx_items_purchase ON items(purchase_date);
      -- Quel composant était dans quelle machine, et entre quelles dates (end_date NULL = en cours)
      CREATE TABLE assignments (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
        start_date TEXT NOT NULL,
        end_date   TEXT,
        note       TEXT NOT NULL DEFAULT ''
      );
      CREATE UNIQUE INDEX idx_open_assignment ON assignments(item_id) WHERE end_date IS NULL;
      CREATE INDEX idx_assignment_machine ON assignments(machine_id);
      CREATE TABLE events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        machine_id  INTEGER REFERENCES machines(id) ON DELETE SET NULL,
        date        TEXT NOT NULL,
        type        TEXT NOT NULL DEFAULT 'autre',
        title       TEXT NOT NULL,
        details     TEXT NOT NULL DEFAULT '',
        cost        REAL NOT NULL DEFAULT 0,
        item_in_id  INTEGER REFERENCES items(id) ON DELETE SET NULL,
        item_out_id INTEGER REFERENCES items(id) ON DELETE SET NULL
      );
      CREATE INDEX idx_events_date ON events(date);
    `);
    const ins = db.prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)");
    for (const c of DEFAULT_CATEGORIES) ins.run(...c);
    db.pragma("user_version = 1");
  }
}

/* ---------- Utilitaires ---------- */

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const str = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const dateOrNull = (v) => (isDate(v) ? v : null);
const pad = (n) => String(n).padStart(2, "0");
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function need(cond, message) {
  if (!cond) throw new Error(message);
}

function cleanItem(i) {
  const name = str(i.name, 120);
  need(name, "Le nom du matériel est obligatoire.");
  need(isDate(i.purchase_date), "La date d'achat est obligatoire.");
  const price = round2(Number(i.price) || 0);
  need(price >= 0, "Le prix ne peut pas être négatif.");
  return {
    name,
    brand: str(i.brand, 60),
    model: str(i.model, 80),
    category_id: i.category_id ? Number(i.category_id) : null,
    serial: str(i.serial, 80),
    purchase_date: i.purchase_date,
    price,
    vendor: str(i.vendor, 80),
    warranty_end: dateOrNull(i.warranty_end),
    notes: str(i.notes, 1000),
  };
}

function insertItem(c) {
  return db
    .prepare(
      `INSERT INTO items (name, brand, model, category_id, serial, purchase_date, price, vendor, warranty_end, notes)
       VALUES (@name, @brand, @model, @category_id, @serial, @purchase_date, @price, @vendor, @warranty_end, @notes)`
    )
    .run(c).lastInsertRowid;
}

const getItem = (id) => db.prepare("SELECT * FROM items WHERE id = ?").get(id);

// Ferme l'installation en cours d'un composant (sans jamais finir avant d'avoir commencé)
const closeAssignment = (itemId, date) =>
  db.prepare("UPDATE assignments SET end_date = MAX(start_date, ?) WHERE item_id = ? AND end_date IS NULL").run(date, itemId);

function markExit(itemId, status, date, soldPrice) {
  need(EXIT_STATUSES.includes(status), "Statut de sortie invalide.");
  need(isDate(date), "Date invalide.");
  const price = status === "sold" ? Math.max(0, round2(Number(soldPrice) || 0)) : null;
  closeAssignment(itemId, date);
  db.prepare("UPDATE items SET status = ?, exit_date = ?, sold_price = ? WHERE id = ?").run(status, date, price, itemId);
}

function insertEvent(e) {
  need(isDate(e.date), "Date invalide.");
  const title = str(e.title, 160);
  need(title, "Le titre est obligatoire.");
  return db
    .prepare(
      `INSERT INTO events (machine_id, date, type, title, details, cost, item_in_id, item_out_id)
       VALUES (@machine_id, @date, @type, @title, @details, @cost, @item_in_id, @item_out_id)`
    )
    .run({
      machine_id: e.machine_id ? Number(e.machine_id) : null,
      date: e.date,
      type: Object.prototype.hasOwnProperty.call(EVENT_TYPES, e.type) ? e.type : "autre",
      title,
      details: str(e.details, 1000),
      cost: Math.max(0, round2(Number(e.cost) || 0)),
      item_in_id: e.item_in_id || null,
      item_out_id: e.item_out_id || null,
    }).lastInsertRowid;
}

/* ---------- Requêtes ---------- */

const ITEM_SELECT = `
  SELECT i.*, c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color,
         a.machine_id AS machine_id, m.name AS machine_name, a.start_date AS installed_since
  FROM items i
  LEFT JOIN categories c ON c.id = i.category_id
  LEFT JOIN assignments a ON a.item_id = i.id AND a.end_date IS NULL
  LEFT JOIN machines m ON m.id = a.machine_id`;

const api = {
  meta: () => ({ machineKinds: MACHINE_KINDS, eventTypes: EVENT_TYPES }),

  /* ----- Catégories ----- */
  listCategories: () =>
    db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM items i WHERE i.category_id = c.id) AS item_count
         FROM categories c ORDER BY c.id`
      )
      .all(),

  addCategory: ({ name, emoji, color }) => {
    name = str(name, 40);
    need(name, "Le nom est obligatoire.");
    return db
      .prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)")
      .run(name, str(emoji || "📦", 8), /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#a899ea").lastInsertRowid;
  },

  deleteCategory: (id) => db.prepare("DELETE FROM categories WHERE id = ?").run(id).changes,

  /* ----- Machines ----- */
  listMachines: () =>
    db
      .prepare(
        `SELECT m.*,
           (SELECT COUNT(*) FROM assignments a WHERE a.machine_id = m.id AND a.end_date IS NULL) AS item_count,
           (SELECT COALESCE(SUM(i.price), 0) FROM assignments a JOIN items i ON i.id = a.item_id
              WHERE a.machine_id = m.id AND a.end_date IS NULL) AS current_cost,
           (SELECT COALESCE(SUM(price), 0) FROM items
              WHERE id IN (SELECT item_id FROM assignments WHERE machine_id = m.id)) AS total_invested,
           (SELECT MAX(date) FROM events WHERE machine_id = m.id) AS last_event
         FROM machines m
         ORDER BY (m.retired_date IS NOT NULL), m.name COLLATE NOCASE`
      )
      .all(),

  addMachine: (m) => {
    const name = str(m.name, 80);
    need(name, "Le nom de la machine est obligatoire.");
    return db
      .prepare("INSERT INTO machines (name, kind, acquired_date, retired_date, notes) VALUES (?, ?, ?, ?, ?)")
      .run(name, MACHINE_KINDS.includes(m.kind) ? m.kind : "PC fixe", dateOrNull(m.acquired_date), dateOrNull(m.retired_date), str(m.notes, 1000))
      .lastInsertRowid;
  },

  updateMachine: (id, m) => {
    const name = str(m.name, 80);
    need(name, "Le nom de la machine est obligatoire.");
    return db
      .prepare("UPDATE machines SET name = ?, kind = ?, acquired_date = ?, retired_date = ?, notes = ? WHERE id = ?")
      .run(name, MACHINE_KINDS.includes(m.kind) ? m.kind : "PC fixe", dateOrNull(m.acquired_date), dateOrNull(m.retired_date), str(m.notes, 1000), id).changes;
  },

  // Les composants restent dans l'inventaire (ils redeviennent « en stock »)
  deleteMachine: (id) => db.prepare("DELETE FROM machines WHERE id = ?").run(id).changes,

  getMachine: (id) => {
    const machine = db.prepare("SELECT * FROM machines WHERE id = ?").get(id);
    need(machine, "Machine introuvable.");
    const items = db
      .prepare(`${ITEM_SELECT} WHERE a.machine_id = ? ORDER BY COALESCE(c.id, 999), i.name`)
      .all(id);
    const invested = db
      .prepare(
        `SELECT COALESCE(SUM(price), 0) AS v FROM items
         WHERE id IN (SELECT item_id FROM assignments WHERE machine_id = ?)`
      )
      .get(id).v;
    const extra = db
      .prepare("SELECT COALESCE(SUM(cost), 0) AS v FROM events WHERE machine_id = ? AND item_in_id IS NULL")
      .get(id).v;
    return {
      machine,
      items,
      currentCost: items.reduce((s, i) => s + i.price, 0),
      totalInvested: invested,
      extraCosts: extra,
    };
  },

  // Configuration (composants installés) à une date donnée
  configAt: (machineId, date) => {
    need(isDate(date), "Date invalide.");
    const rows = db
      .prepare(
        `SELECT i.id, i.name, i.brand, i.model, i.price, a.start_date, a.end_date,
                c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color
         FROM assignments a
         JOIN items i ON i.id = a.item_id
         LEFT JOIN categories c ON c.id = i.category_id
         WHERE a.machine_id = ? AND a.start_date <= ? AND (a.end_date IS NULL OR a.end_date > ?)
         ORDER BY COALESCE(c.id, 999), i.name`
      )
      .all(machineId, date, date);
    return { date, items: rows, cost: rows.reduce((s, r) => s + r.price, 0) };
  },

  // Chaque date où la configuration a changé : ce qui a été ajouté / retiré et le coût qui en résulte
  machineHistory: (machineId) => {
    const asg = db
      .prepare(
        `SELECT a.start_date, a.end_date, i.id AS item_id, i.name, i.brand, i.model, i.price,
                c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color
         FROM assignments a
         JOIN items i ON i.id = a.item_id
         LEFT JOIN categories c ON c.id = i.category_id
         WHERE a.machine_id = ? ORDER BY a.start_date`
      )
      .all(machineId);
    const dates = [...new Set(asg.flatMap((a) => [a.start_date, a.end_date]).filter(Boolean))].sort();
    return dates
      .map((d) => {
        const active = asg.filter((a) => a.start_date <= d && (!a.end_date || a.end_date > d));
        return {
          date: d,
          added: asg.filter((a) => a.start_date === d),
          removed: asg.filter((a) => a.end_date === d),
          count: active.length,
          cost: active.reduce((s, a) => s + a.price, 0),
        };
      })
      .reverse();
  },

  /* ----- Matériel ----- */
  listItems: ({ q, category_id, status, machine_id } = {}) => {
    const where = [];
    const p = {};
    if (q && String(q).trim()) {
      p.like = `%${String(q).trim().replace(/,/g, ".").replace(/[%_]/g, "")}%`;
      where.push(
        `(i.name LIKE @like OR i.brand LIKE @like OR i.model LIKE @like OR i.serial LIKE @like OR i.vendor LIKE @like
          OR i.notes LIKE @like OR c.name LIKE @like OR m.name LIKE @like OR CAST(i.price AS TEXT) LIKE @like
          OR i.purchase_date LIKE @like)`
      );
    }
    if (category_id) { where.push("i.category_id = @cat"); p.cat = Number(category_id); }
    if (machine_id) { where.push("a.machine_id = @mach"); p.mach = Number(machine_id); }
    if (status === "inuse") where.push("i.status = 'owned' AND a.machine_id IS NOT NULL");
    else if (status === "stock") where.push("i.status = 'owned' AND a.machine_id IS NULL");
    else if (["owned", "sold", "broken", "gifted"].includes(status)) { where.push("i.status = @st"); p.st = status; }
    return db
      .prepare(`${ITEM_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY i.purchase_date DESC, i.id DESC`)
      .all(p);
  },

  // Ajoute du matériel ; si machine_id est fourni, l'installe à la date d'achat
  addItem: (data) =>
    db.transaction(() => {
      const c = cleanItem(data);
      const id = insertItem(c);
      if (data.machine_id) {
        const machine = db.prepare("SELECT id, name FROM machines WHERE id = ?").get(Number(data.machine_id));
        need(machine, "Machine introuvable.");
        db.prepare("INSERT INTO assignments (item_id, machine_id, start_date) VALUES (?, ?, ?)").run(id, machine.id, c.purchase_date);
        if (data.log) {
          insertEvent({ machine_id: machine.id, date: c.purchase_date, type: "ajout", title: `Ajout : ${c.name}`, cost: c.price, item_in_id: id });
        }
      }
      return id;
    })(),

  updateItem: (id, data) => {
    const c = cleanItem(data);
    return db
      .prepare(
        `UPDATE items SET name=@name, brand=@brand, model=@model, category_id=@category_id, serial=@serial,
         purchase_date=@purchase_date, price=@price, vendor=@vendor, warranty_end=@warranty_end, notes=@notes WHERE id=@id`
      )
      .run({ ...c, id }).changes;
  },

  deleteItem: (id) => db.prepare("DELETE FROM items WHERE id = ?").run(id).changes,

  // Vendu, hors service ou donné : le composant quitte l'inventaire actif (et sa machine)
  setItemExit: ({ item_id, status, date, sold_price }) =>
    db.transaction(() => {
      need(getItem(item_id), "Matériel introuvable.");
      markExit(item_id, status, date, sold_price);
    })(),

  reownItem: (id) =>
    db.prepare("UPDATE items SET status = 'owned', exit_date = NULL, sold_price = NULL WHERE id = ?").run(id).changes,

  // Sort un composant d'une machine (il reste en stock)
  removeFromMachine: ({ item_id, date }) => {
    need(isDate(date), "Date invalide.");
    return closeAssignment(item_id, date).changes;
  },

  /* ----- Changement de composant : remplacement, ajout ou retrait (journal automatique) ----- */
  changeComponent: (p) =>
    db.transaction(() => {
      need(isDate(p.date), "Date invalide.");
      const machine = db.prepare("SELECT * FROM machines WHERE id = ?").get(Number(p.machine_id));
      need(machine, "Machine introuvable.");

      let outItem = null;
      let inItem = null;

      if (p.out_item_id) {
        outItem = getItem(Number(p.out_item_id));
        need(outItem, "Composant à retirer introuvable.");
        const open = db
          .prepare("SELECT id FROM assignments WHERE item_id = ? AND machine_id = ? AND end_date IS NULL")
          .get(outItem.id, machine.id);
        need(open, "Ce composant n'est pas installé dans cette machine.");
        closeAssignment(outItem.id, p.date);
        if (EXIT_STATUSES.includes(p.out_outcome)) markExit(outItem.id, p.out_outcome, p.date, p.out_sold_price);
      }

      if (p.in_item_id) {
        inItem = getItem(Number(p.in_item_id));
        need(inItem && inItem.status === "owned", "Composant à installer introuvable ou sorti de l'inventaire.");
        closeAssignment(inItem.id, p.date); // s'il était dans une autre machine, il en sort
      } else if (p.new_item) {
        const id = insertItem(cleanItem({ ...p.new_item, purchase_date: p.new_item.purchase_date || p.date }));
        inItem = getItem(id);
      }

      need(outItem || inItem, "Choisis un composant à retirer ou à installer.");
      if (inItem) {
        db.prepare("INSERT INTO assignments (item_id, machine_id, start_date, note) VALUES (?, ?, ?, ?)").run(
          inItem.id, machine.id, p.date, str(p.reason, 200)
        );
      }

      const type = outItem && inItem ? "upgrade" : inItem ? "ajout" : "retrait";
      const title =
        type === "upgrade" ? `${outItem.name} → ${inItem.name}` : type === "ajout" ? `Ajout : ${inItem.name}` : `Retrait : ${outItem.name}`;
      return insertEvent({
        machine_id: machine.id, date: p.date, type, title, details: p.reason,
        cost: inItem ? inItem.price : 0, item_in_id: inItem ? inItem.id : null, item_out_id: outItem ? outItem.id : null,
      });
    })(),

  /* ----- Journal ----- */
  listEvents: ({ machine_id, type, limit } = {}) =>
    db
      .prepare(
        `SELECT e.*, m.name AS machine_name FROM events e
         LEFT JOIN machines m ON m.id = e.machine_id
         WHERE (@m IS NULL OR e.machine_id = @m) AND (@t IS NULL OR e.type = @t)
         ORDER BY e.date DESC, e.id DESC LIMIT @limit`
      )
      .all({ m: machine_id ? Number(machine_id) : null, t: type || null, limit: Number(limit) > 0 ? Number(limit) : 1000 }),

  addEvent: (e) => insertEvent(e),

  updateEvent: (id, e) => {
    need(isDate(e.date), "Date invalide.");
    const title = str(e.title, 160);
    need(title, "Le titre est obligatoire.");
    return db
      .prepare("UPDATE events SET machine_id = ?, date = ?, type = ?, title = ?, details = ?, cost = ? WHERE id = ?")
      .run(
        e.machine_id ? Number(e.machine_id) : null, e.date,
        Object.prototype.hasOwnProperty.call(EVENT_TYPES, e.type) ? e.type : "autre",
        title, str(e.details, 1000), Math.max(0, round2(Number(e.cost) || 0)), id
      ).changes;
  },

  deleteEvent: (id) => db.prepare("DELETE FROM events WHERE id = ?").run(id).changes,

  /* ----- Tableau de bord et statistiques ----- */
  dashboard: () => {
    const today = localDate();
    const d = new Date(today + "T00:00:00");
    d.setDate(d.getDate() + 90);
    const until = localDate(d);
    const all = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(price), 0) AS spent FROM items").get();
    const owned = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(price), 0) AS value FROM items WHERE status = 'owned'").get();
    const sold = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(sold_price), 0) AS total FROM items WHERE status = 'sold'").get();
    const thisYear = db
      .prepare("SELECT COALESCE(SUM(price), 0) AS v FROM items WHERE substr(purchase_date, 1, 4) = ?")
      .get(today.slice(0, 4)).v;
    return {
      today,
      itemCount: all.n,
      totalSpent: all.spent,
      ownedCount: owned.n,
      ownedValue: owned.value,
      soldCount: sold.n,
      soldTotal: sold.total,
      netCost: all.spent - sold.total,
      thisYear,
      machineCount: db.prepare("SELECT COUNT(*) AS n FROM machines WHERE retired_date IS NULL").get().n,
      warranties: db
        .prepare(`${ITEM_SELECT} WHERE i.status = 'owned' AND i.warranty_end BETWEEN ? AND ? ORDER BY i.warranty_end`)
        .all(today, until),
      recentEvents: api.listEvents({ limit: 5 }),
    };
  },

  spendByYear: () =>
    db
      .prepare(
        `SELECT substr(purchase_date, 1, 4) AS year, SUM(price) AS total, COUNT(*) AS n
         FROM items GROUP BY year ORDER BY year`
      )
      .all(),

  spendByCategory: () =>
    db
      .prepare(
        `SELECT i.category_id AS id, COALESCE(c.name, 'Sans catégorie') AS name, COALESCE(c.emoji, '📦') AS emoji,
                COALESCE(c.color, '#8b8fa3') AS color, SUM(i.price) AS total, COUNT(*) AS n, MAX(i.price) AS biggest
         FROM items i LEFT JOIN categories c ON c.id = i.category_id
         GROUP BY i.category_id ORDER BY total DESC`
      )
      .all(),

  // Valeur d'achat du parc (matériel possédé) à la fin de chaque mois
  parkValueSeries: () => {
    const rows = db.prepare("SELECT price, purchase_date, exit_date FROM items").all();
    if (!rows.length) return [];
    const first = rows.map((r) => r.purchase_date.slice(0, 7)).sort()[0];
    const now = localDate().slice(0, 7);
    const out = [];
    for (let [y, m] = first.split("-").map(Number); `${y}-${pad(m)}` <= now; m === 12 ? ((m = 1), y++) : m++) {
      const ym = `${y}-${pad(m)}`;
      const end = `${ym}-31`; // comparaison de chaînes ISO : fonctionne pour tous les mois
      const own = rows.filter((r) => r.purchase_date <= end && (!r.exit_date || r.exit_date > end));
      out.push({ month: ym, value: own.reduce((s, r) => s + r.price, 0), count: own.length });
    }
    return out;
  },
};

function backupTo(file) {
  return db.backup(file);
}

module.exports = { init, close, backupTo, api, DEFAULT_CATEGORIES, MACHINE_KINDS, EVENT_TYPES };
