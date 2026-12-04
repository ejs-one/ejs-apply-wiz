import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, FileSpreadsheet, Printer, Table, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@supabase/supabase-js";
import { SCHOOL } from "@/lib/school.config";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

interface Application {
  reference_number: string;
  application_type: string;
  status: string;
  submitted_at: string;
  learner: any;
  parent1: any;
  parent2: any;
}

interface ApplicationRow {
  reference: string;
  type: string;
  name: string;
  surname: string;
  grade: string;
  idNumber: string;
  status: string;
  date: string;
  schoolType: string;
  contact: string;
  homeLanguage: string;
  school: string;
}

function clean(s: any): string {
  const v = s ?? "";
  if (v === "N/A" || v === "n/a" || v === "None") return "";
  return String(v).trim();
}

function splitName(fullName: any): { first: string; surname: string } {
  const raw = clean(fullName);
  if (!raw) return { first: "", surname: "" };
  const parts = raw.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], surname: "" };
  return { first: parts.slice(0, -1).join(" "), surname: parts[parts.length - 1] };
}

function mapApplication(a: Application): ApplicationRow {
  const l = a.learner || {};
  const p1 = a.parent1 || {};

  let name = "", surname = "";
  if (l.fullName) {
    const sp = splitName(l.fullName);
    name = sp.first;
    surname = sp.surname;
  } else if (l.learnerFirstNames || l.learnerSurname) {
    name = clean(l.learnerFirstNames);
    surname = clean(l.learnerSurname);
  } else if (l.firstName || l.surname) {
    name = clean(l.firstName);
    surname = clean(l.surname);
  }

  const grade =
    clean(l.gradeApplyingFor) ||
    clean(l.gradeAppliedFor) ||
    clean(l.currentGrade)?.replace("Grade ", "") ||
    "";

  const idNumber = clean(l.idNumber) || clean(l.learnerIdNumber);
  const contact =
    clean(l.learnerCellPhone) ||
    clean(l.lateContactPhone) ||
    clean(p1.cellPhone) ||
    "";
  const type = a.application_type || "";
  const schoolType =
    l.boarder ? "Boarder"
    : l.boardingStatus === "boarder" ? "Boarder"
    : l.dayScholar ? "Day Scholar"
    : "";

  return {
    reference: a.reference_number,
    type,
    name,
    surname,
    grade,
    idNumber,
    status: a.status,
    date: a.submitted_at ? new Date(a.submitted_at).toLocaleDateString("en-ZA") : "",
    schoolType,
    contact,
    homeLanguage: clean(l.homeLanguage) || clean(l.previousLanguage),
    school: clean(l.currentSchool) || clean(l.previousSchool),
  };
}

const statusColors: Record<string, string> = {
  standard: "bg-emerald-100 text-emerald-700",
  flagged: "bg-amber-100 text-amber-700",
  verified: "bg-blue-100 text-blue-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
};

export default function AdminReporting() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("applications")
        .select("reference_number, application_type, status, submitted_at, learner, parent1, parent2")
        .order("submitted_at", { ascending: false });
      if (error) throw error;
      setApplications(data || []);
    } catch (err) {
      console.error("Load applications error:", err);
      toast.error("Failed to load applications");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const rows = applications
    .map(mapApplication)
    .sort((a, b) => (a.reference < b.reference ? -1 : 1));

  const total = rows.length;
  const byStatus = rows.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  const byType = rows.reduce<Record<string, number>>((acc, r) => {
    acc[r.type] = (acc[r.type] || 0) + 1;
    return acc;
  }, {});

  function csvEscape(value: string): string {
    const s = value ?? "";
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportCsv() {
    const header = [
      "Reference", "Type", "Name", "Surname", "Grade", "ID Number",
      "Status", "Submitted Date", "School Type", "Contact", "Home Language", "Previous School",
    ];
    const csv = [header, ...rows.map((r) => [
      r.reference, r.type, r.name, r.surname, r.grade, r.idNumber,
      r.status, r.date, r.schoolType, r.contact, r.homeLanguage, r.school,
    ])].map((row) => row.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${SCHOOL.csvPrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>Loading reporting data…</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Reporting &amp; Analytics</h3>
          <p className="text-sm text-muted-foreground">Summary and export of all {total} application(s).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={load} className="gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting || total === 0} className="gap-1">
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <Button onClick={() => window.print()} className="gap-1">
            <Printer className="w-4 h-4" /> Print Report
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        <Card className="shadow-sm">
          <CardHeader className="py-3"><CardTitle className="text-sm text-muted-foreground">Total</CardTitle></CardHeader>
          <CardContent className="pb-3 pt-0"><p className="text-2xl font-bold">{total}</p></CardContent>
        </Card>
        {Object.entries(byStatus).sort().map(([status, n]) => (
          <Card key={status} className="shadow-sm">
            <CardHeader className="py-3">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium w-fit ${statusColors[status] || ""}`}>
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </span>
            </CardHeader>
            <CardContent className="pb-3 pt-0"><p className="text-2xl font-bold">{n}</p></CardContent>
          </Card>
        ))}
      </div>

      {/* Full data table (printable) */}
      <div id="report-print-area" className="print-doc overflow-hidden rounded-lg border">
        <div className="report-head bg-slate-50 px-4 py-3 border-b">
          <h1 className="text-base font-bold leading-tight">{SCHOOL.name}</h1>
          <p className="text-sm text-muted-foreground">Master Application Report · Generated {new Date().toLocaleDateString("en-ZA")}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse report-table">
            <thead>
              <tr>
                {["Ref", "Type", "Learner", "Grade", "ID Number", "Status", "Contact", "Date"].map((h) => (
                  <th key={h} className="border px-2 py-1.5 bg-slate-50">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.reference + idx}>
                  <td className="border px-2 py-1 font-mono whitespace-nowrap">{r.reference}</td>
                  <td className="border px-2 py-1 capitalize">{r.type || "—"}</td>
                  <td className="border px-2 py-1 whitespace-nowrap">{[r.name, r.surname].filter(Boolean).join(" ") || "—"}</td>
                  <td className="border px-2 py-1">{r.grade || "—"}</td>
                  <td className="border px-2 py-1 whitespace-nowrap">{r.idNumber || "—"}</td>
                  <td className="border px-2 py-1 capitalize">{r.status}</td>
                  <td className="border px-2 py-1 whitespace-nowrap">{r.contact || "—"}</td>
                  <td className="border px-2 py-1 whitespace-nowrap">{r.date || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
