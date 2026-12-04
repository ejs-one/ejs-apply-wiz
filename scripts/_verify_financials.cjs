const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");

function linesOf(p) {
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, "utf8").split(/\r?\n/);
}

console.log("=== 1) AdminFinancials.tsx on disk ===");
const af = path.join(root, "src", "components", "AdminFinancials.tsx");
console.log("exists:", fs.existsSync(af), "| bytes:", fs.existsSync(af) ? fs.statSync(af).size : "-");

console.log("\n=== 2) migration: learner_balances table columns ===");
const migPath = path.join(root, "supabase", "migrations", "20260913180000_learner_balances.sql");
const mig = linesOf(migPath);
if (mig) {
  mig.forEach((l, i) => {
    const t = l.trim();
    if (t.startsWith("account_no") || t.startsWith("surname") || t.startsWith("first_name") ||
        t.startsWith("grade") || t.startsWith("class_name") || t.startsWith("id_number") ||
        t.startsWith("enrolled_learner_id") || t.startsWith("total_") || t.startsWith("balance") ||
        t.startsWith("as_of_date") || t.startsWith("source_file") || t.startsWith("UNIQUE")) {
      console.log((i + 1) + ": " + t);
    }
  });
}

console.log("\n=== 3) migration: RPC json keys returned by verify_enrolled_learner ===");
if (mig) {
  mig.forEach((l, i) => {
    const t = l.trim();
    if (t.includes("json_build_object") || /^\s*'[^']+'\s*,?$/.test(l) || t.includes("LEFT JOIN LATERAL") ||
        t.includes("FROM public.learner_balances") || t.includes("WHERE lb.account_no")) {
      console.log((i + 1) + ": " + t);
    }
  });
}

console.log("\n=== 4) Admin.tsx tabs (triggers + content) ===");
const adminPath = path.join(root, "src", "pages", "Admin.tsx");
const admin = linesOf(adminPath);
if (admin) {
  admin.forEach((l, i) => {
    if (/TabsTrigger value=/.test(l) || /TabsContent value=/.test(l)) {
      console.log((i + 1) + ": " + l.trim());
    }
  });
}

console.log("\n=== 5) ReapplicationLearnerDetails: verified success block ===");
const rlPath = path.join(root, "src", "components", "steps", "ReapplicationLearnerDetails.tsx");
const rl = linesOf(rlPath);
if (rl) {
  rl.forEach((l, i) => {
    if (/verified &&|onVerifiedChange|setIfBlank|return \(|resume \(/.test(l)) {
      console.log((i + 1) + ": " + l.trim());
    }
  });
}

console.log("\n=== 6) version.ts ===");
const vPath = path.join(root, "src", "lib", "version.ts");
if (fs.existsSync(vPath)) console.log(fs.readFileSync(vPath, "utf8").trim());
