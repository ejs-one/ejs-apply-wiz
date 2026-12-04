process.env.NODE_NO_WARNINGS = "1";
const { Client } = require("pg");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL env var is required");
  process.exit(2);
}

const migrationPath = require("path").join(
  process.cwd(),
  "supabase",
  "migrations",
  "20260913180000_learner_balances.sql"
ongeam"uvoyc",
);
