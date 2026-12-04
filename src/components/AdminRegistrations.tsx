import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { Download, Search, Loader2, Printer, FileText, CheckCircle2, Eye, Trash2, MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { createClient } from "@supabase/supabase-js";
import RegistrationPreview from "@/components/RegistrationPreview";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

interface Registration {
  id: string;
  reference_number: string;
  form_data: any;
  status: string;
  created_at: string;
  docx_path: string | null;
}

export default function AdminRegistrations() {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [downloading, setDownloading] = useState<string | null>(null);
  const [previewReg, setPreviewReg] = useState<Registration | null>(null);
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsMessage, setSmsMessage] = useState("");
  const [smsSending, setSmsSending] = useState(false);
  const [smsIncludeP1, setSmsIncludeP1] = useState(true);
  const [smsIncludeP2, setSmsIncludeP2] = useState(false);
  const [smsResult, setSmsResult] = useState<{ sent: number; failed: number } | null>(null);

  useEffect(() => {
    loadRegistrations();
  }, []);

  async function loadRegistrations() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("registrations")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setRegistrations(data || []);
    } catch (err) {
      console.error("Load registrations error:", err);
      toast.error("Failed to load registrations");
    } finally {
      setLoading(false);
    }
  }

  async function downloadDocx(reg: Registration) {
    if (!reg.docx_path) { toast.error("No form file available"); return; }
    setDownloading(reg.reference_number);
    try {
      const { data, error } = await supabase.storage
        .from("documents")
        .download(reg.docx_path);
      if (error || !data) { toast.error("Download failed"); return; }
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reg.reference_number}-form.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Download failed");
    } finally {
      setDownloading(null);
    }
  }

  async function markPrinted(reg: Registration) {
    try {
      const { error } = await supabase
        .from("registrations")
        .update({ status: "printed" })
        .eq("id", reg.id);
      if (error) throw error;
      setRegistrations((prev) => prev.map((r) => r.id === reg.id ? { ...r, status: "printed" } : r));
      toast.success(`Marked ${reg.reference_number} as printed`);
    } catch {
      toast.error("Failed to update status");
    }
  }

  async function deleteRegistration(reg: Registration) {
    if (!confirm(`Delete registration ${reg.reference_number} for ${reg.form_data?.learnerFirstNames || ""} ${reg.form_data?.learnerSurname || ""}?`)) return;
    try {
      const { error } = await supabase.from("registrations").delete().eq("id", reg.id);
      if (error) throw error;
      setRegistrations((prev) => prev.filter((r) => r.id !== reg.id));
      toast.success("Registration deleted");
    } catch {
      toast.error("Failed to delete registration");
    }
  }

  const filtered = registrations.filter((r) => {
    const grade = r.form_data?.gradeAppliedFor || "";
    if (gradeFilter !== "all" && String(grade) !== gradeFilter) return false;
    return (
      r.reference_number.toLowerCase().includes(search.toLowerCase()) ||
      r.form_data?.learnerSurname?.toLowerCase().includes(search.toLowerCase()) ||
      r.form_data?.learnerFirstNames?.toLowerCase().includes(search.toLowerCase()) ||
      r.form_data?.learnerIdNumber?.includes(search)
    );
  });

  const grades = useMemo(() => {
    const s = new Set<string>();
    for (const r of registrations) {
      const g = r.form_data?.gradeAppliedFor;
      if (g) s.add(String(g));
    }
    return Array.from(s).sort((a, b) => Number(a) - Number(b));
  }, [registrations]);

  const smsRecipients = useMemo(() => {
    const byPhone = new Map<string, { phone: string; name: string }>();
    for (const r of filtered) {
      const fd = r.form_data || {};
      const learner = `${fd.learnerFirstNames || ""} ${fd.learnerSurname || ""}`.trim() || r.reference_number;
      const candidates: Array<{ phone: any; parent: string }> = [];
      if (smsIncludeP1) candidates.push({ phone: fd.parent1CellPhone ?? fd.parent1?.cellPhone, parent: "P1" });
      if (smsIncludeP2) candidates.push({ phone: fd.parent2CellPhone ?? fd.parent2?.cellPhone, parent: "P2" });
      for (const c of candidates) {
        const raw = String(c.phone || "").replace(/[\s\-()]/g, "").trim();
        if (!raw) continue;
        let normalized = raw;
        if (normalized.startsWith("0")) normalized = "27" + normalized.substring(1);
        else if (!normalized.startsWith("27") && !normalized.startsWith("+27")) normalized = "27" + normalized;
        normalized = normalized.replace(/^\+/, "");
        if (normalized.length < 10) continue;
        if (!byPhone.has(normalized)) byPhone.set(normalized, { phone: normalized, name: `${learner} (${c.parent})` });
      }
    }
    return Array.from(byPhone.values());
  }, [filtered, smsIncludeP1, smsIncludeP2]);

  async function sendBulkSms() {
    const message = smsMessage.trim();
    if (!message) { toast.error("Enter an SMS message"); return; }
    if (smsRecipients.length === 0) { toast.error("No valid recipient phone numbers found"); return; }
    if (!confirm(`Send this SMS to ${smsRecipients.length} unique recipient(s)?`)) return;

    setSmsSending(true);
    setSmsResult(null);
    try {
      const { data, error } = await supabase.functions.invoke("send-sms", {
        body: { action: "bulk-custom", message, recipients: smsRecipients },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setSmsResult({ sent: Number(data?.sent || 0), failed: Number(data?.failed || 0) });
      toast.success(`SMS sent: ${data?.sent || 0} sent, ${data?.failed || 0} failed`);
    } catch (e: any) {
      console.error("Bulk SMS error:", e);
      toast.error(e?.message || "Failed to send SMS");
    } finally {
      setSmsSending(false);
    }
  }

  const statusColors: Record<string, string> = {
    submitted: "bg-amber-100 text-amber-700",
    printed: "bg-blue-100 text-blue-700",
    completed: "bg-emerald-100 text-emerald-700",
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>Loading registrations…</span>
      </div>
    );
  }

  return (
    <>
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Registrations</h3>
          <p className="text-sm text-muted-foreground">
            {gradeFilter !== "all"
              ? `${filtered.length} registration(s) in Grade ${gradeFilter}`
              : `${registrations.length} total registration(s)`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => { setSmsResult(null); setSmsOpen(true); }} className="gap-1" disabled={filtered.length === 0}>
            <MessageSquare className="w-3.5 h-3.5" /> Send SMS
          </Button>
          <Button variant="outline" size="sm" onClick={loadRegistrations} className="gap-1">
            <Loader2 className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by reference, name, or ID…"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="all">All grades</option>
          {grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>{search || gradeFilter !== "all" ? "No registrations match your filters." : "No registrations yet."}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((reg) => (
            <Card key={reg.id} className="shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-sm break-all">{reg.reference_number}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[reg.status] || ""}`}>
                        {reg.status.charAt(0).toUpperCase() + reg.status.slice(1)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground break-words">{reg.form_data?.learnerFirstNames} {reg.form_data?.learnerSurname}</p>
                    <div className="text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center sm:gap-1">
                      <span>Grade {reg.form_data?.gradeAppliedFor} · ID {reg.form_data?.learnerIdNumber || "N/A"}</span>
                      <span className="hidden sm:inline">·</span>
                      <span>{new Date(reg.created_at).toLocaleDateString("en-ZA")}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 max-w-[50%] sm:max-w-none">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewReg(reg)}
                      className="gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> Print Preview
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadDocx(reg)}
                      disabled={!reg.docx_path || downloading === reg.reference_number}
                      className="gap-1"
                    >
                      {downloading === reg.reference_number ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      DOCX
                    </Button>
                    {reg.status === "submitted" && (
                      <Button variant="outline" size="sm" onClick={() => markPrinted(reg)} className="gap-1">
                        <Printer className="w-3.5 h-3.5" /> Print
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1 text-destructive hover:text-destructive"
                      onClick={() => deleteRegistration(reg)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>

    <Dialog open={smsOpen} onOpenChange={(open) => { if (!smsSending) setSmsOpen(open); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Send SMS to Registration Parents</DialogTitle>
          <DialogDescription>
            Send a custom SMS to parents from the currently filtered registrations. Messages are logged in the SMS log.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Recipients</Label>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={smsIncludeP1} onCheckedChange={(v) => setSmsIncludeP1(v === true)} />
                Parent / Guardian 1 cell numbers
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={smsIncludeP2} onCheckedChange={(v) => setSmsIncludeP2(v === true)} />
                Parent / Guardian 2 cell numbers
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              {smsRecipients.length} unique valid recipient(s) from {filtered.length} filtered registration(s). Duplicate phone numbers are sent once.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bulk-sms-message">Message</Label>
            <Textarea
              id="bulk-sms-message"
              placeholder="Type the SMS message parents will receive..."
              rows={5}
              value={smsMessage}
              onChange={(e) => setSmsMessage(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{smsMessage.length} characters</p>
          </div>
          {smsResult && (
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Last send result</p>
              <p className="text-muted-foreground">Sent: {smsResult.sent} · Failed: {smsResult.failed}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setSmsOpen(false)} disabled={smsSending}>Close</Button>
          <Button onClick={sendBulkSms} disabled={smsSending || !smsMessage.trim() || smsRecipients.length === 0} className="gap-2">
            {smsSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {smsSending ? "Sending..." : `Send to ${smsRecipients.length}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {previewReg && (
      <RegistrationPreview
        open={!!previewReg}
        onClose={() => setPreviewReg(null)}
        referenceNumber={previewReg.reference_number}
        docxPath={previewReg.docx_path}
      />
    )}
    </>
  );
}
