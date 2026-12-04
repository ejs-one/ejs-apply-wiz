import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { useInactivityTimeout } from "@/hooks/useInactivityTimeout";
import InactivityWarning from "@/components/InactivityWarning";
import { APP_VERSION } from "@/lib/version";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, LogOut, UserPlus, ClipboardList, CheckCircle2, AlertTriangle, Send } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { invokeSendSms } from "@/lib/sendSms";
import schoolCrest from "@/assets/school-crest.png";
import { SCHOOL } from "@/lib/school.config";

type View = "form" | "list";

interface Referral {
  id: string;
  referenceNumber: string;
  submittedAt: string;
  status: string;
  learner: Record<string, string>;
}

const statusConfig: Record<string, { label: string; cls: string }> = {
  standard: { label: "Standard", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  flagged: { label: "Flagged", cls: "bg-amber-100 text-amber-800 border-amber-200" },
  verified: { label: "Verified", cls: "bg-blue-100 text-blue-800 border-blue-200" },
  approved: { label: "Approved", cls: "bg-green-100 text-green-800 border-green-200" },
  rejected: { label: "Rejected", cls: "bg-red-100 text-red-800 border-red-200" },
};

const emptyForm = () => ({
  fullName: "",
  idNumber: "",
  dob: "",
  gender: "",
  gradeApplyingFor: "",
  currentSchool: "",
  contactName: "",
  contactPhone: "",
  relationship: "",
  referralReason: "",
});

const CesDashboard = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { showWarning, secondsLeft, stayLoggedIn } = useInactivityTimeout(signOut, !!user);

  const [view, setView] = useState<View>("form");
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [lastRef, setLastRef] = useState<string | null>(null);

  const setField = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  const refreshList = async () => {
    setLoadingList(true);
    const { data, error } = await supabase
      .from("applications" as any)
      .select("*")
      .or("application_type.eq.referred,referral.not.is.null")
      .order("submitted_at", { ascending: false });
    if (error) {
      console.error(error);
      toast.error("Failed to load referrals.");
    } else {
      setReferrals(
        (data || []).map((r: any) => ({
          id: r.id,
          referenceNumber: r.reference_number,
          submittedAt: r.submitted_at,
          status: r.status,
          learner: (r.learner || {}) as Record<string, string>,
        }))
      );
    }
    setLoadingList(false);
  };

  useEffect(() => {
    refreshList();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = form.idNumber.trim();
    if (!clean) {
      toast.error("Enter the learner's ID number.");
      return;
    }

    setSubmitting(true);
    try {
      // One-per-learner guard before submitting
      const { data: dup } = await supabase.rpc("check_duplicate_application" as any, {
        _id_number: clean,
      });
      if (dup && (dup as any).exists) {
        const d = dup as any;
        if (d.status !== "rejected") {
          toast.error(
            `A${d.application_type === "referred" ? " referral" : "n application"} for this learner already exists (Ref: ${d.reference_number}, Status: ${d.status}).`
          );
          setSubmitting(false);
          return;
        }
      }

      const { data, error } = await supabase.rpc("create_referral" as any, {
        p_learner: {
          fullName: form.fullName.trim(),
          idNumber: clean,
          dob: form.dob,
          gender: form.gender,
          gradeApplyingFor: form.gradeApplyingFor.trim(),
          currentSchool: form.currentSchool.trim(),
        },
        p_parent1: {
          contactName: form.contactName.trim(),
          contactPhone: form.contactPhone.trim(),
          relationship: form.relationship.trim(),
        },
        p_parent2: null,
        p_referral: {
          referringOfficial: (user?.user_metadata?.name as string) || user?.email || "",
          referringEmail: user?.email || "",
          referralReason: form.referralReason.trim(),
          referredAt: new Date().toISOString(),
        },
        p_siblings: [],
      });

      const result = data as any;
      if (error) throw error;
      if (result?.error) {
        if (result.error === "duplicate") {
          toast.error(
            `A referral/application for this learner already exists (Ref: ${result.reference_number}, Status: ${result.status}).`
          );
        } else {
          toast.error(result.error);
        }
        setSubmitting(false);
        return;
      }

      setLastRef(result.reference_number);
      setForm(emptyForm());
      toast.success(`Referral captured. Reference: ${result.reference_number}`);
      refreshList();

      if (result.id) {
        invokeSendSms({ type: "referral_submission", applicationId: result.id }).catch((e) => {
          console.error("Referral SMS error:", e);
          toast.warning("Referral captured, but the SMS notification could not be sent.");
        });
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to submit referral.");
    } finally {
      setSubmitting(false);
    }
  };

  const referringName = (user?.user_metadata?.name as string) || user?.email || "";

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <header className="shrink-0 border-b border-border px-4 py-3 flex items-center gap-3">
        <img src={schoolCrest} alt="" className="w-7 h-7" />
        <h1 className="text-base font-bold flex-1 truncate">
          {view === "form" ? "Referral Portal" : `${referrals.length} referral${referrals.length !== 1 ? "s" : ""}`}
        </h1>
        <span className="text-xs text-muted-foreground hidden sm:inline">{user?.email}</span>
        <button onClick={async () => { await signOut(); navigate("/ces/login"); }} className="p-2 -mr-2 rounded-full active:bg-muted">
          <LogOut className="w-5 h-5 text-muted-foreground" />
        </button>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto p-4 pb-16">
        <div className="flex gap-2 mb-5">
          <Button variant={view === "form" ? "default" : "outline"} size="sm" className="gap-2" onClick={() => setView("form")}>
            <UserPlus className="w-4 h-4" /> Capture Referral
          </Button>
          <Button variant={view === "list" ? "default" : "outline"} size="sm" className="gap-2" onClick={() => setView("list")}>
            <ClipboardList className="w-4 h-4" /> My Submissions
          </Button>
        </div>

        {lastRef && (
          <div className="mb-4 flex items-start gap-2 bg-green-50 border border-green-300 rounded-lg p-3 text-sm text-green-800">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <p className="font-semibold">Referral captured successfully.</p>
              <p>
                Reference: <strong>{lastRef}</strong>. The school will process this referral.
              </p>
            </div>
          </div>
        )}

        {view === "form" ? (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-card border border-border rounded-lg p-4 space-y-4">
              <h2 className="font-semibold flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-primary" /> Learner Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-2">
                  <Label>Full Name & Surname *</Label>
                  <Input placeholder="e.g. Thando Nkosi" value={form.fullName} onChange={(e) => setField("fullName", e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label>ID Number *</Label>
                  <Input placeholder="e.g. 1205180323087" value={form.idNumber} onChange={(e) => setField("idNumber", e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label>Date of Birth</Label>
                  <Input type="date" value={form.dob} onChange={(e) => setField("dob", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Gender</Label>
                  <Select value={form.gender} onValueChange={(v) => setField("gender", v)}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Male">Male</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Grade Applying For</Label>
                  <Select value={form.gradeApplyingFor} onValueChange={(v) => setField("gradeApplyingFor", v)}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {["8", "9", "10", "11", "12"].map((g) => (
                        <SelectItem key={g} value={g}>Grade {g}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <Label>Current School</Label>
                  <Input placeholder="School the learner currently attends" value={form.currentSchool} onChange={(e) => setField("currentSchool", e.target.value)} />
                </div>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-4 space-y-4">
              <h2 className="font-semibold flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-primary" /> Parent / Guardian Contact
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Contact Name *</Label>
                  <Input placeholder="e.g. Nomsa Nkosi" value={form.contactName} onChange={(e) => setField("contactName", e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label>Contact Phone</Label>
                  <Input placeholder="e.g. 082 123 4567" value={form.contactPhone} onChange={(e) => setField("contactPhone", e.target.value)} />
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <Label>Relationship to Learner</Label>
                  <Input placeholder="e.g. Mother / Father / Guardian" value={form.relationship} onChange={(e) => setField("relationship", e.target.value)} />
                </div>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-4 space-y-4">
              <h2 className="font-semibold flex items-center gap-2">
                <Send className="w-4 h-4 text-primary" /> Referral Details
              </h2>
              <p className="text-xs text-muted-foreground">
                Referring official: <strong>{referringName}</strong>
              </p>
              <div className="space-y-2">
                <Label>Reason for Referral</Label>
                <Textarea
                  placeholder={`Why is this learner being referred to ${SCHOOL.name}?`}
                  rows={3}
                  value={form.referralReason}
                  onChange={(e) => setField("referralReason", e.target.value)}
                />
              </div>
            </div>

            <Button type="submit" disabled={submitting} className="w-full h-12 text-base gap-2">
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              Submit Referral
            </Button>
          </form>
        ) : (
          <div className="space-y-3">
            {loadingList ? (
              <div className="flex items-center gap-2 justify-center py-10 text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading…
              </div>
            ) : referrals.length === 0 ? (
              <div className="text-center py-14 text-muted-foreground">
                <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-40" />
                <p>No referrals submitted yet.</p>
              </div>
            ) : (
              referrals.map((r) => {
                const cfg = statusConfig[r.status] || statusConfig.standard;
                return (
                  <div key={r.id} className="bg-card border border-border rounded-lg p-3 sm:p-4">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold truncate">{r.learner.fullName || "Unnamed"}</p>
                        <p className="text-sm text-muted-foreground break-words">
                          <span className="font-mono font-bold text-primary">{r.referenceNumber || "—"}</span>
                          {" · "}ID: {r.learner.idNumber || "N/A"} · Submitted {new Date(r.submittedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge className={`${cfg.cls} border whitespace-nowrap`}>{cfg.label}</Badge>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </main>

      <footer className="text-center text-xs text-muted-foreground py-4 border-t border-border">
        <p>v{APP_VERSION} · {SCHOOL.shortName} Referrals</p>
      </footer>

      <InactivityWarning open={showWarning} secondsLeft={secondsLeft} onStayLoggedIn={stayLoggedIn} />
    </div>
  );
};

export default CesDashboard;
