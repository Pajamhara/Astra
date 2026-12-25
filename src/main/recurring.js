// Dates des transactions récurrentes. Les dates sont toujours calculées à partir du premier jour de la règle :
// un loyer prélevé le 31 tombe le 28 (ou 29, 30) en février puis revient le 31, sans dérive.
const pad = (n) => String(n).padStart(2, "0");
const fmt = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parse = (iso) => iso.split("-").map(Number);
const localDate = (d = new Date()) => fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());

function addMonths(iso, n) {
  const [y, m, d] = parse(iso);
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = t % 12;
  return fmt(ny, nm + 1, Math.min(d, new Date(ny, nm + 1, 0).getDate()));
}
function addDays(iso, n) {
  const [y, m, d] = parse(iso);
  return localDate(new Date(y, m - 1, d + n));
}
const lastDayOf = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return fmt(y, m, new Date(y, m, 0).getDate());
};
const daysInMonth = (ym) => Number(lastDayOf(ym).slice(8));

const FREQUENCIES = { weekly: "Chaque semaine", monthly: "Chaque mois", quarterly: "Chaque trimestre", yearly: "Chaque année" };

// k-ième occurrence (k = 0 : la date de départ)
function dateAt(rule, k) {
  switch (rule.frequency) {
    case "weekly": return addDays(rule.start_date, 7 * k);
    case "monthly": return addMonths(rule.start_date, k);
    case "quarterly": return addMonths(rule.start_date, 3 * k);
    case "yearly": return addMonths(rule.start_date, 12 * k);
    default: throw new Error("Fréquence invalide.");
  }
}

// Occurrences d'une règle dans ]after, upTo] (after = null : depuis la date de départ incluse), bornées par end_date
function occurrences(rule, { after = null, upTo }) {
  const out = [];
  for (let k = 0; k < 20000; k++) {
    const d = dateAt(rule, k);
    if (d > upTo) break;
    if (rule.end_date && d > rule.end_date) break;
    if (after && d <= after) continue;
    out.push(d);
  }
  return out;
}

// Première occurrence à partir de `from` (incluse), ou null si la règle est terminée
function nextOccurrence(rule, from) {
  for (let k = 0; k < 20000; k++) {
    const d = dateAt(rule, k);
    if (rule.end_date && d > rule.end_date) return null;
    if (d >= from) return d;
  }
  return null;
}

module.exports = { addMonths, addDays, lastDayOf, daysInMonth, localDate, occurrences, nextOccurrence, FREQUENCIES };
