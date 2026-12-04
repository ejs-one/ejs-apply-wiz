// Parses the 5 Sunnydale school-fee .xls ledgers and emits, per grade, a
// small SQL file of INSERT statements for public.learner_balances.
// Local-only: reads the fee ledgers, writes .sql files. No DB, no secrets.
const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const FEES_DIR = process.argv[2];
const OUT_DIR = process.argv[3] || path.join(process.cwd(), "supabase", "imports");
if (!FEES_DIR || !fs.existsSync(FEES_DIR)) {
  console.error("usage: node scripts/_emit-import-sql.cjs <learner fees dir> [out dir]");
  process.exit(2);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const parseAmount = (raw) => {
  if (raw == null) return 0;
  let s = String(raw).trim().replace(/\s+/g, "");
  if (!s || s === "-") return 0;
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[Rr]/g, "").replace(/,/g, "");
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : neg ? -n : n;
};
const esc = (v) => String(v ?? "").replace(/'/g, "''");
const norm = (s) => String(s ?? "").toUpperCase().trim();
const gradeInt = (v) => {
  const s = String(v ?? "");
  const m = s.match(/Grade\s*(\d{1,2})/i) || s.match(/\b(\d{1,2})\s*[A-Z]\b/);
  return m ? parseInt(m[1], 10) : null;
};

const files = fs.readdirSync(FEES_DIR).filter((f) => /\.xls$/i.test(f));
const byGrade = new Map();
for (const f of files) {
  const wb = XLSX.readFile(path.join(FEES_DIR, f));
  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
  let grade = gradeInt(f);
  const rows = [];
  for (const r of matrix) {
    const flat = r.join("|");
    const gm = String(r[5] ?? "").match(/Grade:\s*Grade\s+(\d{1,2})/i) || String(r[0] ?? "").match(/Grade:\s*Grade\s+(\d{1,2})/i);
    if (gm) { grade = parseInt(gm[1], 10); continue; }
    const surname = norm(r[0]);
    if (!surname || /SUB ?TOTAL|SURNAME/i.test(surname) || /Grade:|Class:|Educator:|billed|Billed|Only Learners/i.test(flat)) continue;
    const first = norm(r[2]);
    const account = String(r[5] ?? "").trim().replace(/\s+/g, "");
    const idNumber = String(r[6] ?? "").trim().replace(/\s+/g, "");
    if (!account) continue;
    const total = parseAmount(r[7]), paid = parseAmount(r[8]), balance = parseAmount(r[10]);
    const g2 = gradeInt(flat);
    if (g2) grade = g2;
    rows.push({ account, surname, first, idNumber, nextGrade: grade, total, paid, balance, source: f });
  }
  const g = grade || null;
  if (g && rows.length) {
    if (!byGrade.has(g)) byGrade.set(g, []);
    byGrade.get(g).push(...rows);
  } else {
    console.log(`SKIP ${f}: no grade detected, ${rows.length} rows skipped`);
  }
}

for (const [g, rows] of byGrade) {
  const values = rows.map((r) =>
    `('${esc(r.account)}', '${esc(r.surname)}', '${esc(r.first)}', '${g}', NULL, '${esc(r.idNumber)}', NULL, ${r.total}, ${r.paid}, ${r.balance}, CURRENT_DATE, '${esc(r.source)}')`
  );
  const sql = `INSERT INTO public.learner_balances\n` +
    `  (account_no, surname, first_name, grade, class_name, id_number, enrolled_learner_id,\n` +
    `   total_owing, total_paid, balance, as_of_date, source_file)\nVALUES\n  ` +
    values.join(",\n  ") + "\nON CONFLICT (account_no, as_of_date) DO UPDATE SET\n" +
    "  surname = EXCLUDED.surname,\n  first_name = EXCLUDED.first_name,\n  grade = EXCLUDED.grade,\n" +
    "  id_number = EXCLUDED.id_number,\n  total_owing = EXCLUDED.total_owing,\n  total_paid = EXCLUDED.total_paid,\n" +
    "  balance = EXCLUDED.balance,\n  source_file = EXCLUDED.source_file,\n  updated_at = now();\n";
  const file = path.join(OUT_DIR, `import_grade_${g}.sql`);
  fs.writeFileSync(file, sql);
  console.log(`grade ${g}: ${rows.length} rows -> ${file}`);
}

const total = [...byGrade.values()].reduce((a, r) => a + r.length, 0);
console.log(`TOTAL rows: ${total}`);

// Also emit a JSON snapshot for the refresh-fee-balances edge function.
const fnDir = path.join(process.cwd(), "supabase", "functions", "refresh-fee-balances");
fs.mkdirSync(fnDir, { recursive: true });
const snapshot = {
  as_of_date: new Date().toISOString().slice(0, 10),
  exported_at: new Date().toISOString(),
  rows: [...byGrade.values()].flat().map((r) => ({
    account_no: r.account,
    surname: r.surname,
    first_name: r.first,
    grade: String(r.nextGrade),
    id_number: r.idNumber,
    total_owing: r.total,
    total_paid: r.paid,
    balance: r.balance,
    source_file: r.source,
  })),
};
const snapshotFile = path.join(fnDir, "balances.json");
fs.writeFileSync(snapshotFile, JSON.stringify(snapshot, null, 2));
console.log(`snapshot: ${snapshot.rows.length} rows -> ${snapshotFile}`);
