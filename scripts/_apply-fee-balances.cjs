const { Client } = require("pg");
const fs = require("fs");
const path = require("path");

async function main() {
  const connFile = process.argv[2];
  const mode = process.argv[3] || "check";
  if (!connFile || !fs.existsSync(connFile)) {
    console.error('USAGE: node apply-fee-balances.cjs <connfile> <check|apply>');
    process.exit(2);
  }
  const url = fs.readFileSync(connFile, "utf8").trim();
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 20000 });
  await client.connect();

  async function run(sql) {
    const r = await client.query(sql);
    return r.rows;
  }

  if (mode === "check") {
    const db = await run("SELECT current_database() AS db, current_user AS usr, version() AS ver");
    const tabs = await run("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1");
    const vws = await run("SELECT table_name AS name FROM information_schema.views WHERE table_schema='public' ORDER BY 1");
    console.log("CHECK_OK: " + JSON.stringify({
      db: db[0].db, user: db[0].usr,
      pgver: db[0].ver.split(" ").slice(0,2).join(" "),
      has_table: tabs.some(t => t.table_name === "learner_balances"),
      has_view: vws.some(v => v.name === "learner_fees")
    }, null, 2));
  } else if (mode === "apply") {
    const migration = process.argv[4];
    if (!migration || !fs.existsSync(migration)) throw new Error("Migration file required");
    const sql = fs.readFileSync(migration, "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
    const tbl = await run("SELECT to_regclass('public.learner_balances') AS tbl, to_regclass('public.learner_fees') AS vw");
    const cnt = await run("SELECT count(*)::int AS n FROM learner_balances");
    const fn = await run("SELECT count(*)::int AS n FROM pg_proc WHERE proname='verify_enrolled_learner' AND pg_function_is_visible(oid)");
    console.log("APPLIED_OK: " + JSON.stringify({
      table: tbl[0].tbl, view: tbl[0].vw, balance_rows: cnt[0].n, rpc: fn[0].n
    }));
  }
  await client.end();
}

main().catch(e => { console.error("MAIN_ERROR: " + e.message); process.exit(1); });
