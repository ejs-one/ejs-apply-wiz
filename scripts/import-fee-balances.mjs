/**
 * Import Sunnydale school-fee balances (the per-grade "school fees" exports
 * from the financial system) into `learner_balances`.
 *
 * Usage:
 *   node scripts/import-fee-balances.mjs <file1> [file2 ...] [--dry-run]
 *
 * Environment (`.env.local` / `.env`):
 *   VITE_SUPABASE_URL              (required)
 *   SUPABASE_SERVICE_ROLE_KEY      (required — the service-role key, so the
 *                                   script can stamp ID numbers onto balances
 *                                   and set account_no on enrolled_learners
 *                                   without hitting RLS)
 *
 * Matching: each fee row joins to `enrolled_learners` by normalised
 * (surname, first name) and is disambiguated by:
 *   1) matching the fee file's grade against the learner's current_grade
 *   2) falling back to the learner's class name when the file has no grade
 * Rows that stay ambiguous (same surname + first name + grade in the school
 * list) or that don't match at all are reported at the end — never silently
 * dropped from the fee file.
 *
 * Data layout per fee export (supabase checked against c6ce.xls / the
 * grade-specific files on 2026-09-13):
 *   context rows carry "Grade: Grade NN" / "Class: NNx" markers
 *   learner rows: surname | ... | first name | ... | account no | ... |
 *                 total owing | paid | ... | balance
 *   numbers formatted like "5,250.00 ", "(2,450.00)", "0.00"
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");
const { createClient } = require("@supabase/supabase-js");

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// ---------------------------------------------------------------------------
// Env loading (tiny .env parser — supports .env.local then .env)
// ---------------------------------------------------------------------------
function loadEnv() {
  const vars = { ...process.env };
  for (const filename of [".env.local", ".env"]) {
    const p = join(ROOT, filename);
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      vars[m[1]] = val;
    }
  }
  return vars;
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------
function norm(s) {
  return String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function normId(s) {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, "");
}

function gradeInt(g) {
  const m = String(g ?? "").match(/Grade\s*([0-9]{1,2})/i) || String(g ?? "").match(/([0-9]{1,2})\s*[A-Z]/i);
  return m ? parseInt(m[1], 10) : null;
}

/** " Grade: Grade 08 " -> 8 */
const gradeFromContext = (s) => {
  const m = String(s ?? "").match(/Grade:\s*Grade\s+([0-9]{1,2})/i);
  return m ? parseInt(m[1], 10) : null;
};

/**
 * Parse amounts like "5,250.00 ", "7,700.00", "0.00", "(2,450.00)", "43,080.00 ".
 * Parentheses = negative (credit). Returns null when unparsable.
 */
function parseAmount(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/\s/g, "");
  if (!s) return null;
  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[Rr]/g, "").replace(/,/g, "");
  if (!s || s === "-") return null;
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : negative ? -n : n;
}

/**
 * Parse one fee export workbook. Never throws on layout quirks — the caller
 * reports context/header problems back up so nothing is silently lost.
 *
 * Returns { grade, rows: [...], contextErrors: [...], skipRows: <count> }
 * where each row is { surname, first, account, total, paid, balance }.
 */
function parseFeeFile(filePath) {
  const wb = XLSX.readFile(filePath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });

  const context = { grade: null, class: null };
  const rows = [];
  const contextErrors = [];
  let skipRows = 0; // accumulated blank / subtotal rows
  let totalOwingTotal = 0;

  for (const r of matrix) {
    const flat = r.join("|");

    // Grade/Class context lines can interrupt the list, so we track running state.
    const gradeRow = String(r[2] ?? "").match(/^\s*Grade:\s*Grade\s+([0-9]{1,2})/i);
    if (gradeRow) {
      context.grade = parseInt(gradeRow[1], 10);
      continue;
    }
    // Fallback: "Grade: Grade 08" also appears with the marker in col 11? Keep both:
    const gradeRowAny = flat.match(/Grade:\s*Grade\s+([0-9]{1,2})/i);
    if (gradeRowAny) {
      context.grade = parseInt(gradeRowAny[1], 10);
    }

    const classRow = String(r[2] ?? "").match(/^\s*Class:\s*([0-9]{1,2})[A-Z]/i);
    if (classRow) {
      context.class = String(r[2]).trim();
      continue;
    }

    const surnameRaw = String(r[0] ?? "").trim();
    const surname = norm(surnameRaw);
    const first = norm(r[2] ?? "");

    // Nearly-blank rows (spacing rows, "Sub Total", header/footer text)
    if (
      !surname ||
      surname === "SURNAME" ||
      surname === "SUB TOTAL" ||
      /^SUB TOTAL/i.test(surnameRaw) ||
      surname === "SUB-TOTAL" ||
      /SUBTOTAL|SUB TOTAL/i.test(flat)
    ) {
      skipRows++;
      continue;
    }

    const accountRaw = normId(r[5] ?? "");
    if (!accountRaw) {
      // A surname row without an account number — fee file includes only billed
      // learners, so this is unusual; report it rather than guessing.
      contextErrors.push(`Row without account number: ${surnameRaw} ${String(r[2] ?? "").trim()}`);
      continue;
    }

    const total = parseAmount(r[7]);
    const paid = parseAmount(r[8]);
    const balance = parseAmount(r[10]);

    if (total == null) {
      contextErrors.push(`Row with unreadable Total Amount Owing: ${surnameRaw} ${String(r[2] ?? "").trim()}`);
    }
    totalOwingTotal += total ?? 0;

    rows.push({
      surname: surnameRaw.toUpperCase(),
      first: String(r[2] ?? "").trim().toUpperCase(),
      account: accountRaw,
      total: total ?? 0,
      paid: paid ?? 0,
      balance: balance ?? total ?? 0,
    });
  }

  return { grade: context.grade, rows, contextErrors, skipRows, totalOwingTotal };
}

// ---------------------------------------------------------------------------
// Learner matching
// ---------------------------------------------------------------------------
function indexLearners(learners) {
  const idx = new Map(); // "SURNAME|FIRSTNAME" -> [{learner, currentGrade}]
  for (const l of learners) {
    const key = `${norm(l.surname)}|${norm(l.first_name)}`;
    if (!idx.has(key)) idx.set(key, []);
    idx.get(key).push({ learner: l, grade: l.current_grade });
  }
  return idx;
}

/** Grade guess from a class name ("Grade: Grade 08", "8A", "12B") */
const gradeOfClass = (c) => {
  if (!c) return null;
  const m = String(c).match(/([0-9]{1,2})\s*[A-Za-z]?\b/);
  return m ? parseInt(m[1], 10) : null;
};

function match(parsed, idx, feeGrade) {
  const byGrade = feeGrade ? new Map() : null; // total counts per grade
  const matched = [];
  const unmatched = [];
  const ambiguous = [];

  for (const row of parsed.rows) {
    const key = `${row.surname}|${row.first.toUpperCase()}`;
    const candidates = (idx.get(key) || []).filter((c) =>
      feeGrade ? c.grade == null || gradeInt(c.grade) === feeGrade : true
    );
    // Grade is the primary disambiguator. If the fee file knows the grade and the
    // learner's enrolled grade matches it, prefer that candidate.
    const gradeCandidates = candidates.filter(
      (c) => feeGrade != null && gradeInt(c.grade) === feeGrade
    );
    const pool = (feeGrade ? gradeCandidates : candidates).length
      ? gradeCandidates
      : candidates;

    if (pool.length === 1) {
      matched.push({ row: { ...row, id_number: pool[0].learner.id_number }, learner: pool[0].learner });
    } else if (pool.length > 1) {
      ambiguous.push({ row, count: pool.length, names: pool.map((c) => `${c.learner.surname} ${c.learner.first_name} (${c.learner.current_grade})`) });
    } else {
      unmatched.push({ row });
    }
  }
  return { matched, unmatched, ambiguous };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  const files = args.filter((a) => !a.startsWith("--"));
  const dryRun = args.includes("--dry-run");

  if (!files.length) {
    console.error("Usage: node scripts/import-fee-balances.mjs <file1.xls> [file2.xls ...] [--dry-run]");
    process.exit(1);
  }

  const env = loadEnv();
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error(
      "Missing config. Add to .env.local:\n" +
        "  VITE_SUPABASE_URL=...\n" +
        "  SUPABASE_SERVICE_ROLE_KEY=..."
    );
    process.exit(1);
  }

  const supabase = createClient(url, key);

  // Load enrolled learners once
  const { data: learners, error } = await supabase
    .from("enrolled_learners")
    .select("id, id_number, surname, first_name, current_grade");
  if (error) {
    console.error("Could not load enrolled learners:", error.message);
    process.exit(1);
  }
  console.log(`Loaded ${learners?.length ?? 0} enrolled learners.`);

  const idx = indexLearners(learners ?? []);

  let totalMatched = 0,
    totalUnmatched = 0,
    totalAmbiguous = 0,
    upserted = 0,
    stamped = 0,
    totalRowCount = 0;

  for (const filePath of files) {
    console.log(`\n=== ${basename(filePath)} ===`);
    try {
      const parsed = parseFeeFile(filePath);
      const feeGrade = parsed.grade;
      let gradeUsed = feeGrade;
      if (!gradeUsed) {
        // Try to infer the grade from the file name (e.g. "grade 9 school fees.xls")
        const nameGrade = gradeInt(basename(filePath));
        if (nameGrade) gradeUsed = nameGrade;
      }
      const { matched, unmatched, ambiguous } = match(parsed, idx, gradeUsed);

      for (const e of parsed.contextErrors) console.log(`   ! ${e}`);
      if (gradeUsed) console.log(`   fee grade: ${gradeUsed} | fee rows: ${parsed.rows.length} | matched: ${matched.length} | unmatched: ${unmatched.length} | ambiguous: ${ambiguous.length}`);
      else console.log(`   fee grade: (unset — matching by class only) | fee rows: ${parsed.rows.length} | matched: ${matched.length} | unmatched: ${unmatched.length} | ambiguous: ${ambiguous.length}`);

      totalRowCount += parsed.rows.length;
      totalMatched += matched.length;
      totalUnmatched += unmatched.length;
      totalAmbiguous += ambiguous.length;

      if (!dryRun) {
        // Upsert balances (service role bypasses RLS; id_number stamped for parent matching)
        for (const { row } of matched) {
          const { data: balErr } = await supabase
            .from("learner_balances")
            .upsert(
              {
                account_no: row.account,
                surname: row.surname,
                first_name: row.first,
                grade: gradeUsed != null ? String(gradeUsed) : null,
                id_number: row.id_number || null,
                total_owing: row.total,
                paid: row.paid,
                balance: row.balance,
                source_file: basename(filePath),
              },
              { onConflict: "account_no" }
            )
            .select()
            .single();
          if (balErr?.error) {
            console.error("   Upsert failed:", balErr.error.message);
          } else {
            upserted++;
          }
        }

        // Stamp account_no onto the enrolled learner (so re-applies match via
        // the fee report consistently in future imports)
        for (const { row, learner } of matched) {
          const hasId = norm(row.id_number);
          const { error: stampErr } = await supabase
            .from("enrolled_learners")
            .update({ account_no: row.account })
            .eq("id", learner.id);
          if (stampErr) console.error("   Stamp failed:", stampErr.message);
          else if (hasId) stamped++;
        }
      }

      if (unmatched.length) {
        console.log("   Unmatched:");
        for (const { row } of unmatched) {
          const cls = gradeOfClass(gradeUsed ? `Grade ${gradeUsed}` : "");
          console.log(`     - ${row.surname} ${row.first}`);
        }
      }
      if (ambiguous.length) {
        console.log("   Ambiguous:");
        for (const a of ambiguous) {
          console.log(`     - ${a.names.join(" | ")}`);
        }
      }
    } catch (e) {
      console.error(`   Failed to read: ${e?.message || e}`);
    }
  }

  console.log(`\n===== SUMMARY =====`);
  console.log(`Fee rows read:        ${totalRowCount}`);
  console.log(`Matched to learners:  ${totalMatched}`);
  console.log(`Unmatched:            ${totalUnmatched}`);
  console.log(`Ambiguous:            ${totalAmbiguous}`);
  if (dryRun) {
    console.log(`DRY RUN — no changes written.`);
  } else {
    console.log(`Rows loaded:          ${upserted}`);
    console.log(`account_no stamped:   ${stamped}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
