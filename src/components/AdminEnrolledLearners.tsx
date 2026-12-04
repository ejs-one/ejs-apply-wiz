import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Trash2, Users, Upload, Search } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface Learner {
  id: string;
  id_number: string;
  first_name: string;
  surname: string;
  current_grade: string;
  boarding_status: string | null;
  created_at: string;
}

const emptyForm = { id_number: "", first_name: "", surname: "", current_grade: "", boarding_status: "day_scholar" };

const AdminEnrolledLearners = () => {
  const [learners, setLearners] = useState<Learner[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("enrolled_learners" as any).select("*").order("surname");
    if (error) toast.error("Failed to load learners.");
    else setLearners((data || []) as any);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (!form.id_number.trim() || !form.first_name.trim() || !form.surname.trim() || !form.current_grade.trim()) {
      toast.error("Please complete ID number, first name, surname and current grade.");
      return;
    }
    if (form.current_grade.trim() === "12") {
      toast.error("Grade 12 learners cannot be added — they are leaving the school and do not re-apply.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("enrolled_learners" as any).insert({
      id_number: form.id_number.trim(),
      first_name: form.first_name.trim(),
      surname: form.surname.trim(),
      current_grade: form.current_grade.trim(),
      boarding_status: form.boarding_status,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message.includes("duplicate") ? "A learner with that ID already exists." : "Failed to add learner.");
      return;
    }
    toast.success("Learner added.");
    setForm({ ...emptyForm });
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Remove this learner from the enrolment roll?")) return;
    const { error } = await supabase.from("enrolled_learners" as any).delete().eq("id", id);
    if (error) toast.error("Failed to remove.");
    else { toast.success("Removed."); load(); }
  };

  const importFile = async (file: File) => {
    const name = file.name.toLowerCase();
    // Read the file into a 2-D array of strings regardless of format.
    let matrix: string[][] = [];
    try {
      if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        matrix = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "", raw: false }) as string[][];
      } else {
        const text = await file.text();
        const parseLine = (line: string) => {
          const out: string[] = [];
          let cur = "", inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (inQuotes) {
              if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
              else if (ch === '"') inQuotes = false;
              else cur += ch;
            } else {
              if (ch === ',') { out.push(cur); cur = ""; }
              else if (ch === '"') inQuotes = true;
              else cur += ch;
            }
          }
          out.push(cur);
          return out.map((c) => c.trim());
        };
        matrix = text.split(/\r?\n/).map(parseLine);
      }
    } catch (e: any) {
      toast.error("Could not read file: " + (e?.message || "unknown error"));
      return;
    }

    // Normalise a header cell for matching (strip newlines, punctuation, lowercase).
    const norm = (s: any) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const allowed = new Set([
      "id_number", "first_name", "surname", "current_grade", "boarding_status",
      "dob", "gender", "home_language", "religion", "transport",
      "learner_cell", "learner_email", "address",
      "emergency_name", "emergency_phone",
      "medical_aid", "medical_aid_number", "doctor_name", "doctor_contact",
      "medical_conditions", "dexterity", "social_grant",
    ]);

    // Alias map: SA-SAMS "Learner List" column names and our template column names
    // both map to the same canonical field. Anything not in this map is ignored.
    const aliases: Record<string, string> = {
      // SA-SAMS headers
      "learner surname": "surname",
      "learner first name": "first_name",
      "id number": "id_number",
      "birth date (age)": "dob",
      "birth date": "dob",
      "cell phone number": "learner_cell",
      "email": "learner_email",
      "grade": "current_grade",
      "gender": "gender",
      "address": "address",
      // Our template headers (already snake_case)
      ...Object.fromEntries([...allowed].map((k) => [k.replace(/_/g, " "), k])),
      ...Object.fromEntries([...allowed].map((k) => [k, k])),
    };

    // Find the header row: the first row whose cells contain at least
    // 3 recognised column names (SA-SAMS puts a title and blank rows first).
    let headerRowIdx = -1;
    let headerMap: (string | null)[] = [];
    for (let i = 0; i < Math.min(matrix.length, 20); i++) {
      const cells = (matrix[i] || []).map(norm);
      const map = cells.map((c) => aliases[c] || null);
      if (map.filter(Boolean).length >= 3) { headerRowIdx = i; headerMap = map; break; }
    }
    if (headerRowIdx === -1) {
      toast.error("No recognisable header row found. Use the template or an SA-SAMS Learner List export.");
      return;
    }

    // Which of our template fields are present in this file?
    const presentFields = new Set(headerMap.filter((x): x is string => !!x));
    const templateFields = [...allowed];
    const missingFields = templateFields.filter((f) => !presentFields.has(f));

    const dataRows = matrix.slice(headerRowIdx + 1);
    const rows = dataRows.map((cells) => {
      const row: Record<string, string> = {};
      headerMap.forEach((field, i) => {
        if (!field) return;
        let v = String(cells[i] ?? "").trim();
        if (field === "dob") {
          // SA-SAMS: "2007/05/28 (19'02)" → "2007-05-28"
          const m = v.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
          if (m) v = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
        }
        if (field === "gender") {
          const g = v.toUpperCase();
          if (g === "M") v = "male"; else if (g === "F") v = "female";
          else v = v.toLowerCase();
        }
        if (field === "current_grade") {
          const m = v.match(/\d+/);
          if (m) v = m[0];
        }
        if (v) row[field] = v;
      });
      return row;
    }).filter((r) => r.id_number && r.surname && r.first_name);
    if (rows.length === 0) { toast.error("No valid rows found."); return; }
    const grade12 = rows.filter((r) => (r.current_grade || "").trim() === "12");
    const eligible = rows.filter((r) => (r.current_grade || "").trim() !== "12");
    if (eligible.length === 0) {
      toast.error("All rows are Grade 12 — those learners are leaving and cannot be added to the re-application roll.");
      return;
    }
    const { error } = await supabase.from("enrolled_learners" as any).upsert(eligible, { onConflict: "id_number" });
    if (error) toast.error("Import failed: " + error.message);
    else {
      const parts = [`Imported ${eligible.length} learners.`];
      if (grade12.length > 0) parts.push(`Skipped ${grade12.length} Grade 12 (leaving).`);
      const skippedNoId = dataRows.length - rows.length;
      if (skippedNoId > 0) parts.push(`Skipped ${skippedNoId} row${skippedNoId === 1 ? "" : "s"} missing ID / name.`);
      if (missingFields.length > 0) parts.push(`Not in file: ${missingFields.join(", ")}.`);
      toast.success(parts.join(" "), { duration: 8000 });
      load();
    }
  };

  const downloadTemplate = () => {
    const headers = [
      "id_number","first_name","surname","current_grade","boarding_status",
      "dob","gender","home_language","religion","transport",
      "learner_cell","learner_email","address",
      "emergency_name","emergency_phone",
      "medical_aid","medical_aid_number","doctor_name","doctor_contact",
      "medical_conditions","dexterity","social_grant",
    ];
    const example = [
      "1109205800083","Thabo","Nkosi","9","day_scholar",
      "2011-09-20","male","Zulu","Christian","school bus",
      "0821234567","thabo@example.com","\"12 Main Rd, Empangeni\"",
      "Nomsa Nkosi","0834567890",
      "Discovery","123456789","Dr Smith","0356789012",
      "None","right","none",
    ];
    const csv = headers.join(",") + "\n" + example.join(",") + "\n";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "enrolled_learners_template.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = learners.filter((l) => {
    const q = search.toLowerCase();
    return !q || l.first_name.toLowerCase().includes(q) || l.surname.toLowerCase().includes(q) || l.id_number.includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Users className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-bold">Enrolled Learners Roll</h2>
        <Badge variant="secondary">{learners.length}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        The re-application form checks this roll to verify that a learner is currently enrolled before allowing re-registration.
        Fields captured here (medical, boarding, contact, etc.) are pre-filled on the parent's form after verification, so the more you upload the less parents need to re-enter.
      </p>

      <div className="bg-card border border-border rounded-lg p-4 space-y-4">
        <h3 className="font-semibold">Add a learner</h3>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="space-y-1"><Label className="text-xs">ID Number</Label><Input value={form.id_number} onChange={(e) => setForm({ ...form, id_number: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs">First Name</Label><Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs">Surname</Label><Input value={form.surname} onChange={(e) => setForm({ ...form, surname: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs">Current Grade</Label><Input value={form.current_grade} onChange={(e) => setForm({ ...form, current_grade: e.target.value })} /></div>
          <div className="space-y-1 flex items-end">
            <Button onClick={add} disabled={saving} className="w-full gap-1"><Plus className="w-4 h-4" /> Add</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
          <Label htmlFor="csv-upload" className="cursor-pointer inline-flex items-center gap-2 text-sm text-primary hover:underline">
            <Upload className="w-4 h-4" /> Import CSV / Excel
          </Label>
          <input
            id="csv-upload"
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }}
          />
          <Button variant="outline" size="sm" onClick={downloadTemplate}>Download template</Button>
          <span className="text-xs text-muted-foreground">CSV supports all pre-fill fields. Existing rows are updated by ID number.</span>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Search by name or ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">No learners on the roll yet.</div>
      ) : (
        <>
          <div className="space-y-2 md:hidden">
          {filtered.map((l) => (
            <div key={l.id} className="border border-border rounded-lg p-3 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{l.first_name} {l.surname}</p>
                <p className="text-xs font-mono text-muted-foreground">{l.id_number}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Grade {l.current_grade} · <span className="capitalize">{(l.boarding_status || "day_scholar").replace("_", " ")}</span>
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => remove(l.id)}
                aria-label={`Remove ${l.first_name} ${l.surname}`}
                className="shrink-0 text-destructive hover:text-destructive"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
        <div className="hidden md:block border border-border rounded-lg overflow-hidden overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-semibold">Name</th>
                  <th className="text-left p-3 font-semibold">ID Number</th>
                  <th className="text-left p-3 font-semibold">Grade</th>
                  <th className="text-left p-3 font-semibold">Status</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id} className="border-t border-border">
                    <td className="p-3">{l.first_name} {l.surname}</td>
                    <td className="p-3 font-mono text-xs">{l.id_number}</td>
                    <td className="p-3">{l.current_grade}</td>
                    <td className="p-3 capitalize text-muted-foreground">{(l.boarding_status || "day_scholar").replace("_", " ")}</td>
                    <td className="p-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => remove(l.id)} className="text-destructive hover:text-destructive">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminEnrolledLearners;