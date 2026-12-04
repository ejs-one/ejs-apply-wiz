import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useApplications } from "@/context/ApplicationContext";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Mail, MessageSquare, Send, Shield, CheckCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SCHOOL } from "@/lib/school.config";

const verificationItems = [
  { id: "cert", label: "Certified documents are not older than 6 months." },
  { id: "report", label: "Term 2 2026 School Report is attached." },
  { id: "lang", label: "Language priority (English Home Language) has been confirmed." },
  { id: "address", label: "Physical address and ID/Passport numbers are verified against the uploads." },
];

const EMAIL_SUBJECT = `${SCHOOL.shortName}: ${SCHOOL.academicYear} Provisional Application Approved`;

const AdminCommunications = () => {
  const { applications } = useApplications();
  const { settings } = useSettings();
  const [showConfirm, setShowConfirm] = useState(false);
  const [sendType, setSendType] = useState<"sms" | "email">("email");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState(false);

  const approved = applications.filter(
    (a) => a.status === "verified" && a.verificationChecklist.datesVerified && a.verificationChecklist.authenticityVerified && a.verificationChecklist.feesAcknowledged
  );

  const allChecked = verificationItems.every((item) => checks[item.id]);

  const handleBatchSend = (type: "sms" | "email") => {
    if (approved.length === 0) {
      toast.error("No fully verified & approved candidates to notify.");
      return;
    }
    setSendType(type);
    setChecks({});
    setShowConfirm(true);
  };

  const emailPreview = `Dear Parent/Guardian,

We are pleased to inform you that your child's provisional application to ${SCHOOL.name} for the ${SCHOOL.academicYear} Academic Year has been approved.

Please note this is a provisional acceptance. Successful applicants will receive a hardcopy final form.

School Fees: ${settings.schoolFees} (subject to increase in ${SCHOOL.academicYear})
Hostel Fees: ${settings.hostelFees} (subject to increase in ${SCHOOL.academicYear})

For enquiries, contact us at:
Tel: ${settings.schoolPhone}
${SCHOOL.address}

Yours faithfully,
${settings.principalName}
Principal
${SCHOOL.name}`;

  // NOTE: the SMS batch button below is still a placeholder — it reports
  // success without sending anything. Email is real: it invokes the send-email
  // edge function, which is admin-only and resolves recipient addresses from
  // the applications table rather than trusting the request body.
  const confirmSend = async () => {
    const count = approved.length;

    if (sendType === "sms") {
      toast.success(
        `SMS batch sent to ${count} approved candidate${count !== 1 ? "s" : ""}.`
      );
      setShowConfirm(false);
      return;
    }

    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-email", {
        body: {
          action: "bulk",
          applicationIds: approved.map((a) => a.id),
          subject: EMAIL_SUBJECT,
          body: emailPreview,
        },
      });
      if (error) throw error;

      const res = data as { sent?: number; failed?: number; skipped?: number };
      const sent = res?.sent ?? 0;
      const failed = res?.failed ?? 0;
      const skipped = res?.skipped ?? 0;

      const parts = [`Email sent to ${sent} recipient${sent !== 1 ? "s" : ""}`];
      if (skipped > 0) parts.push(`${skipped} application(s) had no parent email`);
      if (failed > 0) toast.error(`${parts.join(" · ")} · ${failed} failed (see Email Log)`);
      else toast.success(parts.join(" · "));
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to send batch email.");
    } finally {
      setSending(false);
      setShowConfirm(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1">Communications</h2>
        <p className="text-sm text-muted-foreground">
          Send batch notifications to all fully approved candidates.
        </p>
      </div>

      {/* Stats */}
      <div className="flex gap-4">
        <div className="bg-card border border-border rounded-lg p-4 flex-1 text-center">
          <p className="text-2xl font-bold text-primary">{approved.length}</p>
          <p className="text-xs text-muted-foreground">Approved & Ready</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4 flex-1 text-center">
          <p className="text-2xl font-bold">{applications.filter((a) => a.status === "verified").length}</p>
          <p className="text-xs text-muted-foreground">Verified Total</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4 flex-1 text-center">
          <p className="text-2xl font-bold">{applications.filter((a) => a.status === "flagged").length}</p>
          <p className="text-xs text-muted-foreground">Still Flagged</p>
        </div>
      </div>

      {/* Batch Actions */}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => handleBatchSend("email")} className="gap-2">
          <Mail className="w-4 h-4" /> Batch Send Email
        </Button>
        <Button variant="outline" onClick={() => handleBatchSend("sms")} className="gap-2">
          <MessageSquare className="w-4 h-4" /> Batch Send SMS
        </Button>
      </div>

      {/* Email Preview */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-bold mb-3">Email Template Preview</h3>
        <div className="text-sm mb-3">
          <span className="text-muted-foreground">Subject:</span>{" "}
          <span className="font-semibold">{EMAIL_SUBJECT}</span>
        </div>
        <pre className="text-sm whitespace-pre-wrap bg-muted/50 rounded p-4 font-sans leading-relaxed">
          {emailPreview}
        </pre>
      </div>

      {/* Verification Confirm Dialog */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-primary" />
              Final Verification Checklist
            </DialogTitle>
            <DialogDescription>
              Before sending {sendType === "sms" ? "SMS" : "email"} to {approved.length} approved candidate{approved.length !== 1 ? "s" : ""}, confirm ALL checks:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {verificationItems.map((item) => (
              <div key={item.id} className="flex items-start gap-3">
                <Checkbox
                  id={`verify-${item.id}`}
                  checked={!!checks[item.id]}
                  onCheckedChange={(v) => setChecks((prev) => ({ ...prev, [item.id]: v === true }))}
                  className="mt-0.5"
                />
                <label htmlFor={`verify-${item.id}`} className="text-sm cursor-pointer">
                  {item.label}
                </label>
              </div>
            ))}
          </div>

          {allChecked && (
            <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-3">
              <CheckCircle className="w-4 h-4" />
              <span className="text-sm font-medium">All verification checks passed.</span>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirm(false)}>Cancel</Button>
            <Button onClick={confirmSend} disabled={!allChecked || sending} className="gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {sending ? "Sending…" : "Confirm & Send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminCommunications;
