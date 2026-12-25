// Base SQLite : transactions, catégories, budgets, objectifs
const Database = require("better-sqlite3");
const rec = require("./recurring");

let db = null;

const DEFAULT_CATEGORIES = [
  ["Logement", "🏠", "#6fa8dc"],
  ["Transport", "🚗", "#8b78d0"],
  ["Loisirs", "🎮", "#e0894f"],
  ["Restaurants", "🍔", "#e5736b"],
  ["Courses", "🛒", "#4fb3c9"],
  ["Informatique", "💻", "#c27bc4"],
];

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
        color TEXT NOT NULL DEFAULT '#6fa8dc'
      );
      CREATE TABLE transactions (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        date        TEXT NOT NULL,                       -- YYYY-MM-DD
        amount      REAL NOT NULL CHECK (amount > 0),
        type        TEXT NOT NULL CHECK (type IN ('income','expense')),
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        description TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX idx_tx_date ON transactions(date);
      CREATE TABLE budgets (
        category_id  INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
        limit_amount REAL NOT NULL CHECK (limit_amount > 0)   -- plafond mensuel
      );
      CREATE TABLE goals (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT NOT NULL,
        target_amount REAL NOT NULL CHECK (target_amount > 0),
        saved_amount  REAL NOT NULL DEFAULT 0,
        deadline      TEXT,                                    -- YYYY-MM-DD ou NULL
        created_at    TEXT NOT NULL DEFAULT (date('now'))
      );
    `);
    const ins = db.prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)");
    for (const c of DEFAULT_CATEGORIES) ins.run(...c);
    db.pragma("user_version = 1");
  }
  if (version < 2) {
    // Nouvelle palette Émeraude : met à jour les couleurs des catégories par défaut
    // (uniquement si l'utilisateur ne les a pas déjà personnalisées)
    const upd = db.prepare("UPDATE categories SET color = ? WHERE name = ? AND color = ?");
    const OLD = { Logement: "#7fb2e5", Loisirs: "#d9a441", Courses: "#4fb98a", Informatique: "#4f8fd6" };
    for (const [name, , color] of DEFAULT_CATEGORIES) if (OLD[name]) upd.run(color, name, OLD[name]);
    db.pragma("user_version = 2");
  }
  if (version < 3) {
    db.exec(`
      CREATE TABLE recurrences (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        type           TEXT NOT NULL CHECK (type IN ('income','expense')),
        amount         REAL NOT NULL CHECK (amount > 0),
        category_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        description    TEXT NOT NULL DEFAULT '',
        frequency      TEXT NOT NULL CHECK (frequency IN ('weekly','monthly','quarterly','yearly')),
        start_date     TEXT NOT NULL,
        end_date       TEXT,
        active         INTEGER NOT NULL DEFAULT 1,
        last_generated TEXT                              -- dernière occurrence déjà créée (évite de recréer une occurrence supprimée)
      );
      ALTER TABLE transactions ADD COLUMN recurrence_id INTEGER REFERENCES recurrences(id) ON DELETE SET NULL;
      CREATE UNIQUE INDEX idx_tx_recurrence ON transactions(recurrence_id, date) WHERE recurrence_id IS NOT NULL;
    `);
    db.pragma("user_version = 3");
  }
}

/* ---------- Validation ---------- */

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isMonth = (s) => typeof s === "string" && /^\d{4}-\d{2}$/.test(s);

function cleanTx(tx) {
  const amount = Math.round(Number(tx.amount) * 100) / 100;
  if (!isDate(tx.date)) throw new Error("Date invalide.");
  if (!(amount > 0)) throw new Error("Le montant doit être supérieur à 0.");
  const type = tx.type === "income" ? "income" : "expense";
  const category_id = type === "expense" && tx.category_id ? Number(tx.category_id) : null;
  return { date: tx.date, amount, type, category_id, description: String(tx.description || "").trim().slice(0, 200) };
}

const shiftMonth = (ym, n) => rec.addMonths(`${ym}-01`, n).slice(0, 7);

function cleanRule(d) {
  const amount = Math.round(Number(d.amount) * 100) / 100;
  if (!(amount > 0)) throw new Error("Le montant doit être supérieur à 0.");
  if (!isDate(d.start_date)) throw new Error("La date de début est obligatoire.");
  if (!Object.prototype.hasOwnProperty.call(rec.FREQUENCIES, d.frequency)) throw new Error("Fréquence invalide.");
  if (d.end_date && (!isDate(d.end_date) || d.end_date < d.start_date)) throw new Error("La date de fin doit suivre la date de début.");
  const type = d.type === "income" ? "income" : "expense";
  return {
    type, amount, frequency: d.frequency, start_date: d.start_date, end_date: d.end_date || null,
    category_id: type === "expense" && d.category_id ? Number(d.category_id) : null,
    description: String(d.description || "").trim().slice(0, 200),
  };
}

// Crée les occurrences échues d'une règle (jusqu'à aujourd'hui) et mémorise la dernière
function generateFor(id, today) {
  const r = db.prepare("SELECT * FROM recurrences WHERE id = ?").get(id);
  if (!r) return 0;
  const dates = rec.occurrences(r, { after: r.last_generated, upTo: today });
  if (!dates.length) return 0;
  const ins = db.prepare(
    `INSERT OR IGNORE INTO transactions (date, amount, type, category_id, description, recurrence_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  let n = 0;
  for (const d of dates) n += ins.run(d, r.amount, r.type, r.category_id, r.description, r.id).changes;
  db.prepare("UPDATE recurrences SET last_generated = ? WHERE id = ?").run(dates[dates.length - 1], id);
  return n;
}

/* ---------- API ---------- */

const TX_SELECT = `
  SELECT t.id, t.date, t.amount, t.type, t.category_id, t.description, t.recurrence_id,
         c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color
  FROM transactions t LEFT JOIN categories c ON c.id = t.category_id`;

const api = {
  /* Catégories */
  listCategories: () =>
    db
      .prepare(
        `SELECT c.*, b.limit_amount AS budget FROM categories c
         LEFT JOIN budgets b ON b.category_id = c.id ORDER BY c.id`
      )
      .all(),

  addCategory: ({ name, emoji, color, budget }) => {
    name = String(name || "").trim();
    if (!name) throw new Error("Le nom est obligatoire.");
    const r = db
      .prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)")
      .run(name.slice(0, 40), (emoji || "📦").slice(0, 8), /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6fa8dc");
    if (budget > 0) api.setBudget(r.lastInsertRowid, budget);
    return r.lastInsertRowid;
  },

  deleteCategory: (id) => db.prepare("DELETE FROM categories WHERE id = ?").run(id).changes,

  setBudget: (categoryId, limit) => {
    if (!(Number(limit) > 0)) return db.prepare("DELETE FROM budgets WHERE category_id = ?").run(categoryId).changes;
    return db
      .prepare(
        `INSERT INTO budgets (category_id, limit_amount) VALUES (?, ?)
         ON CONFLICT(category_id) DO UPDATE SET limit_amount = excluded.limit_amount`
      )
      .run(categoryId, Number(limit)).changes;
  },

  /* Transactions */
  addTransaction: (tx) => {
    const t = cleanTx(tx);
    return db
      .prepare(
        `INSERT INTO transactions (date, amount, type, category_id, description)
         VALUES (@date, @amount, @type, @category_id, @description)`
      )
      .run(t).lastInsertRowid;
  },

  updateTransaction: (id, tx) => {
    const t = cleanTx(tx);
    return db
      .prepare(
        `UPDATE transactions SET date=@date, amount=@amount, type=@type,
         category_id=@category_id, description=@description WHERE id=@id`
      )
      .run({ ...t, id }).changes;
  },

  deleteTransaction: (id) => db.prepare("DELETE FROM transactions WHERE id = ?").run(id).changes,

  listTransactions: ({ month } = {}) => {
    if (!isMonth(month)) throw new Error("Mois invalide.");
    return db
      .prepare(`${TX_SELECT} WHERE substr(t.date,1,7) = ? ORDER BY t.date DESC, t.id DESC`)
      .all(month);
  },

  searchTransactions: ({ q, type } = {}) => {
    const text = String(q || "").trim().replace(/,/g, ".");
    if (!text) return [];
    const like = `%${text.replace(/[%_]/g, "")}%`;
    const typeSql = type === "income" || type === "expense" ? "AND t.type = @type" : "";
    return db
      .prepare(
        `${TX_SELECT}
         WHERE (t.description LIKE @like OR c.name LIKE @like OR t.date LIKE @like
                OR CAST(t.amount AS TEXT) LIKE @like) ${typeSql}
         ORDER BY t.date DESC, t.id DESC LIMIT 200`
      )
      .all(type === "income" || type === "expense" ? { like, type } : { like });
  },

  /* ----- Transactions récurrentes ----- */
  listRecurrences: () => {
    const today = rec.localDate();
    return db
      .prepare(
        `SELECT r.*, c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color,
                (SELECT COUNT(*) FROM transactions t WHERE t.recurrence_id = r.id) AS generated_count
         FROM recurrences r LEFT JOIN categories c ON c.id = r.category_id
         ORDER BY r.active DESC, r.description COLLATE NOCASE`
      )
      .all()
      .map((r) => ({ ...r, active: !!r.active, next_date: r.active ? rec.nextOccurrence(r, today) : null }));
  },

  // backfill (par défaut) : crée aussi les occurrences passées depuis la date de départ
  addRecurrence: (data, todayArg) =>
    db.transaction(() => {
      const c = cleanRule(data);
      const today = isDate(todayArg) ? todayArg : rec.localDate();
      let last = null;
      if (data.backfill === false) { // on ne crée que les occurrences d'aujourd'hui et à venir
        const past = rec.occurrences(c, { upTo: rec.addDays(today, -1) });
        last = past.length ? past[past.length - 1] : null;
      }
      const id = db
        .prepare(
          `INSERT INTO recurrences (type, amount, category_id, description, frequency, start_date, end_date, last_generated)
           VALUES (@type, @amount, @category_id, @description, @frequency, @start_date, @end_date, @last)`
        )
        .run({ ...c, last }).lastInsertRowid;
      generateFor(id, today);
      return id;
    })(),

  updateRecurrence: (id, data) => {
    const c = cleanRule(data);
    return db
      .prepare(
        `UPDATE recurrences SET type=@type, amount=@amount, category_id=@category_id, description=@description,
           frequency=@frequency, start_date=@start_date, end_date=@end_date WHERE id=@id`
      )
      .run({ ...c, id }).changes;
  },

  setRecurrenceActive: (id, active) => db.prepare("UPDATE recurrences SET active = ? WHERE id = ?").run(active ? 1 : 0, id).changes,

  // remove_generated : supprime aussi les transactions déjà créées par cette règle
  deleteRecurrence: ({ id, remove_generated }) =>
    db.transaction(() => {
      if (remove_generated) db.prepare("DELETE FROM transactions WHERE recurrence_id = ?").run(id);
      return db.prepare("DELETE FROM recurrences WHERE id = ?").run(id).changes;
    })(),

  // Crée les occurrences échues de toutes les règles actives (appelé au démarrage puis régulièrement)
  runRecurrences: (today) => {
    const t = today || rec.localDate();
    let n = 0;
    for (const r of db.prepare("SELECT id FROM recurrences WHERE active = 1").all()) n += generateFor(r.id, t);
    return { generated: n };
  },

  /* ----- Comparaison avec le mois précédent et prévision de fin de mois ----- */
  monthReport: (month, todayArg) => {
    if (!isMonth(month)) throw new Error("Mois invalide.");
    const today = isDate(todayArg) ? todayArg : rec.localDate();
    const isCurrent = today.slice(0, 7) === month;
    const prevMonth = shiftMonth(month, -1);
    const day = isCurrent ? Number(today.slice(8)) : rec.daysInMonth(month);

    const totals = (m, upToDay) => {
      const lim = `${m}-${String(upToDay).padStart(2, "0")}`;
      const r = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
                  COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expenses,
                  COALESCE(SUM(CASE WHEN type='expense' AND recurrence_id IS NULL THEN amount END),0) AS variable
           FROM transactions WHERE substr(date,1,7) = ? AND date <= ?`
        )
        .get(m, lim);
      return { ...r, savings: r.income - r.expenses };
    };
    const current = totals(month, 31);
    const previousFull = totals(prevMonth, 31);
    // Mois en cours : on compare à la même date du mois précédent (sinon on compare des mois entiers)
    const previousSame = isCurrent ? totals(prevMonth, Math.min(day, rec.daysInMonth(prevMonth))) : previousFull;
    const currentToDate = isCurrent ? totals(month, day) : current;

    const byCat = (m, upTo) =>
      db
        .prepare(
          `SELECT t.category_id AS id, COALESCE(c.name,'Sans catégorie') AS name, COALESCE(c.emoji,'📦') AS emoji,
                  COALESCE(c.color,'#8895a5') AS color, SUM(t.amount) AS total
           FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
           WHERE t.type='expense' AND substr(t.date,1,7) = ? AND t.date <= ? GROUP BY t.category_id`
        )
        .all(m, `${m}-${String(upTo).padStart(2, "0")}`);
    const curCats = byCat(month, isCurrent ? day : 31), prevCats = byCat(prevMonth, isCurrent ? Math.min(day, rec.daysInMonth(prevMonth)) : 31);
    const map = new Map();
    for (const c of curCats) map.set(c.id ?? 0, { ...c, current: c.total, previous: 0 });
    for (const c of prevCats) map.set(c.id ?? 0, { ...(map.get(c.id ?? 0) || { id: c.id, name: c.name, emoji: c.emoji, color: c.color, current: 0 }), previous: c.total });
    const categories = [...map.values()].map(({ total, ...c }) => ({ ...c, delta: c.current - c.previous })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

    const hasPrevious = previousFull.income > 0 || previousFull.expenses > 0;
    const out = { month, prevMonth, isCurrent, day, hasPrevious, current: currentToDate, previous: previousSame, categories, forecast: null };

    if (isCurrent) {
      const dim = rec.daysInMonth(month), remaining = dim - day, end = rec.lastDayOf(month);
      const planned = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income, COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expenses
           FROM transactions WHERE substr(date,1,7) = ? AND date > ?`
        )
        .get(month, today);
      let recInc = 0, recExp = 0;
      for (const r of db.prepare("SELECT * FROM recurrences WHERE active = 1").all()) {
        // occurrences à venir ce mois-ci qui n'ont pas encore été créées
        const dates = rec.occurrences(r, { after: r.last_generated && r.last_generated > today ? r.last_generated : today, upTo: end });
        if (r.type === "income") recInc += r.amount * dates.length; else recExp += r.amount * dates.length;
      }
      // Dépenses courantes : moyenne par jour, lissée avec le mois précédent en tout début de mois
      const curAvg = currentToDate.variable / Math.max(1, day);
      const prevAvg = previousFull.variable / rec.daysInMonth(prevMonth);
      const w = Math.min(1, day / 7);
      const avg = hasPrevious ? w * curAvg + (1 - w) * prevAvg : curAvg;
      const projectedVariable = avg * remaining;
      const incomeSoFar = currentToDate.income + planned.income + recInc;
      const incomeAssumed = incomeSoFar === 0 && previousFull.income > 0;
      const projectedIncome = incomeAssumed ? previousFull.income : incomeSoFar;
      const projectedExpenses = currentToDate.expenses + planned.expenses + recExp + projectedVariable;
      out.forecast = {
        daysInMonth: dim, day, remaining,
        spentSoFar: currentToDate.expenses, plannedManual: planned.expenses, recurringRemaining: recExp, projectedVariable,
        dailyAverage: avg, projectedExpenses, projectedIncome, incomeAssumed, projectedSavings: projectedIncome - projectedExpenses,
        reliable: day >= 7,
      };
    }
    return out;
  },

  /* Données du Sankey pour un mois */
  sankeyData: (month) => {
    if (!isMonth(month)) throw new Error("Mois invalide.");
    const inc = db
      .prepare(
        `SELECT COALESCE(SUM(amount),0) AS total, COUNT(*) AS n
         FROM transactions WHERE type='income' AND substr(date,1,7)=?`
      )
      .get(month);
    const cats = db
      .prepare(
        `SELECT t.category_id AS id,
                COALESCE(c.name,'Sans catégorie') AS name,
                COALESCE(c.emoji,'📦') AS emoji,
                COALESCE(c.color,'#8895a5') AS color,
                SUM(t.amount) AS total, COUNT(*) AS count, b.limit_amount AS budget
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
         LEFT JOIN budgets b ON b.category_id = t.category_id
         WHERE t.type='expense' AND substr(t.date,1,7)=?
         GROUP BY t.category_id ORDER BY total DESC`
      )
      .all(month);
    const topStmt = db.prepare(
      `SELECT date, description, amount FROM transactions
       WHERE type='expense' AND substr(date,1,7)=? AND category_id IS ?
       ORDER BY amount DESC LIMIT 3`
    );
    let expenses = 0;
    for (const c of cats) {
      c.top = topStmt.all(month, c.id);
      expenses += c.total;
    }
    return {
      month,
      income: inc.total,
      incomeCount: inc.n,
      expenses,
      savings: Math.max(0, inc.total - expenses),
      deficit: Math.max(0, expenses - inc.total),
      categories: cats,
    };
  },

  /* Séries pour les statistiques */
  monthlySeries: () =>
    db
      .prepare(
        `SELECT substr(date,1,7) AS month,
                SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) AS income,
                SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expense
         FROM transactions GROUP BY month ORDER BY month`
      )
      .all(),

  monthlyByCategory: (year) =>
    db
      .prepare(
        `SELECT substr(t.date,1,7) AS month, t.category_id AS id,
                COALESCE(c.name,'Sans catégorie') AS name,
                COALESCE(c.emoji,'📦') AS emoji,
                COALESCE(c.color,'#8895a5') AS color,
                SUM(t.amount) AS total
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.type='expense' AND substr(t.date,1,4)=?
         GROUP BY month, t.category_id ORDER BY month`
      )
      .all(String(year)),

  yearlySeries: () =>
    db
      .prepare(
        `SELECT substr(date,1,4) AS year,
                SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) AS income,
                SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expense
         FROM transactions GROUP BY year ORDER BY year`
      )
      .all(),

  topCategories: (from, to) => {
    if (!isDate(from) || !isDate(to)) throw new Error("Période invalide.");
    return db
      .prepare(
        `SELECT t.category_id AS id,
                COALESCE(c.name,'Sans catégorie') AS name,
                COALESCE(c.emoji,'📦') AS emoji,
                COALESCE(c.color,'#8895a5') AS color,
                SUM(t.amount) AS total, COUNT(*) AS count, MAX(t.amount) AS biggest
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.type='expense' AND t.date BETWEEN ? AND ?
         GROUP BY t.category_id ORDER BY total DESC`
      )
      .all(from, to);
  },

  /* Objectifs */
  goalsOverview: () => {
    const goals = db.prepare("SELECT * FROM goals ORDER BY (saved_amount >= target_amount), COALESCE(deadline,'9999'), id").all();
    const net = db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END),0) AS total
         FROM transactions`
      )
      .get().total;
    // Épargne mensuelle moyenne sur les 3 derniers mois contenant des opérations
    const recent = db
      .prepare(
        `SELECT substr(date,1,7) AS m,
                SUM(CASE WHEN type='income' THEN amount ELSE -amount END) AS net
         FROM transactions GROUP BY m ORDER BY m DESC LIMIT 3`
      )
      .all();
    const avg = recent.length ? recent.reduce((s, r) => s + r.net, 0) / recent.length : 0;
    return { goals, totalSavings: net, avgMonthlySavings: avg };
  },

  addGoal: ({ name, target_amount, saved_amount, deadline }) => {
    name = String(name || "").trim();
    if (!name) throw new Error("Le nom est obligatoire.");
    if (!(Number(target_amount) > 0)) throw new Error("Le montant cible doit être supérieur à 0.");
    return db
      .prepare("INSERT INTO goals (name, target_amount, saved_amount, deadline) VALUES (?, ?, ?, ?)")
      .run(name.slice(0, 80), Number(target_amount), Math.max(0, Number(saved_amount) || 0), isDate(deadline) ? deadline : null)
      .lastInsertRowid;
  },

  updateGoal: (id, { name, target_amount, deadline }) => {
    name = String(name || "").trim();
    if (!name) throw new Error("Le nom est obligatoire.");
    if (!(Number(target_amount) > 0)) throw new Error("Le montant cible doit être supérieur à 0.");
    return db
      .prepare("UPDATE goals SET name=?, target_amount=?, deadline=? WHERE id=?")
      .run(name.slice(0, 80), Number(target_amount), isDate(deadline) ? deadline : null, id).changes;
  },

  contributeToGoal: (id, delta) =>
    db
      .prepare("UPDATE goals SET saved_amount = MAX(0, saved_amount + ?) WHERE id = ?")
      .run(Number(delta) || 0, id).changes,

  deleteGoal: (id) => db.prepare("DELETE FROM goals WHERE id = ?").run(id).changes,
};

function backupTo(file) {
  return db.backup(file);
}

module.exports = { init, close, backupTo, api, DEFAULT_CATEGORIES };
