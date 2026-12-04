import React, { useState, useEffect } from "react";
import { type ApplicationData, useApplications } from "@/context/ApplicationContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle, Shield, FileCheck, FileText, Eye, ExternalLink, Download, Loader2, Brain, ThumbsUp, ThumbsDown, Copy, Users, MessageSquare } from "lucide-react";
import { exportApplicationPdf } from "@/lib/exportPdf";
import { SMS_TYPE_LABELS } from "@/lib/smsTemplates";
import { invokeSendSms } from "@/lib/sendSms";
import { supabase } from "@/integrations/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SCHOOL } from "@/lib/school.config";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const languageLabels: Record<string, string> = {
  english_home: "English Home Language",
  english_fal: "English First Additional Language",
  isizulu_home: "isiZulu Home Language",
  afrikaans_home: "Afrikaans Home Language",
  other: "Other",
};

const docLabels: Record<string, string> = {
  birthCertificate: "Birth Certificate",
  term2Report: "Term 2 Report",
  proofOfResidence: "Proof of Residence",
  idDocument: "ID Document",
  idDocuments: "ID Documents",
};

const statusColors: Record<string, string> = {
  standard: "bg-emerald-100 text-emerald-800 border-emerald-200 border",
  flagged: "bg-amber-100 text-amber-800 border-amber-200 border",
  verified: "bg-blue-100 text-blue-800 border-blue-200 border",
  approved: "bg-green-100 text-green-800 border-green-200 border",
  rejected: "bg-red-100 text-red-800 border-red-200 border",
};

const ApplicationDetail = ({ application, duplicateApps = [], onNavigateToApp }: {
  application: ApplicationData;
  duplicateApps?: ApplicationData[];
  onNavigateToApp?: (id: string) => void;
}) => {
  const { resolveFlag, updateVerification, approveApplication, rejectApplication, loadFileUrls } = useApplications();
  const [showResolve, setShowResolve] = useState(false);
  const [resolveNote, setResolveNote] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string } | null>(null);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [analysisResults, setAnalysisResults] = useState<Record<string, any>>({});
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    loadFileUrls(application).then(setFileUrls);
  }, [application, loadFileUrls]);
  const [showDecision, setShowDecision] = useState<"approve" | "reject" | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [deciding, setDeciding] = useState(false);
  const [showSms, setShowSms] = useState(false);
  const [smsType, setSmsType] = useState<string>("submission");
  const [smsTestNumber, setSmsTestNumber] = useState("");
  const [sendingSms, setSendingSms] = useState(false);

  const handleAnalyzeDocument = async (docKey: string, url: string) => {
    setAnalyzing(docKey);
    try {
      const { data, error } = await supabase.functions.invoke("analyze-document", {
        body: { documentUrl: url },
      });
      if (error) throw error;
      setAnalysisResults((prev) => ({ ...prev, [docKey]: data.analysis }));
      toast.success("Document analysis complete.");
    } catch (e: any) {
      toast.error(e.message || "Analysis failed.");
    } finally {
      setAnalyzing(null);
    }
  };

  const handleResolve = () => {
    if (!resolveNote.trim()) {
      toast.error("Please add a note before resolving.");
      return;
    }
    resolveFlag(application.id, resolveNote.trim());
    setShowResolve(false);
    setResolveNote("");
    toast.success("Flag resolved — application moved to Verified.");
  };

  const handleDecision = async () => {
    if (!decisionNote.trim()) {
      toast.error("Please add a note for the decision.");
      return;
    }
    setDeciding(true);
    try {
      if (showDecision === "approve") {
        await approveApplication(application.id, decisionNote.trim());
      } else {
        await rejectApplication(application.id, decisionNote.trim());
      }
      setShowDecision(null);
      setDecisionNote("");
    } finally {
      setDeciding(false);
    }
  };

  const copyRef = () => {
    navigator.clipboard.writeText(application.referenceNumber);
    toast.success("Reference number copied!");
  };

  const openSmsDialog = () => {
    setSmsType(
      duplicateApps.length > 0
        ? "duplicate_notice"
        : application.applicationType === "reapplication"
          ? "reapp_submission"
          : application.applicationType === "late"
            ? "late_submission"
            : "submission"
    );
    setSmsTestNumber("");
    setShowSms(true);
  };

  const handleSendSms = async () => {
    if (!smsType) return;
    setSendingSms(true);
    try {
      await invokeSendSms({
        type: smsType,
        applicationId: application.id,
        to: smsTestNumber.trim() || undefined,
      });
      toast.success(`SMS sent to ${smsTestNumber.trim() || application.parent1.cellPhone}.`);
      setShowSms(false);
    } catch (e: any) {
      console.error("Send SMS failed:", e);
      toast.error(e.message || "Failed to send SMS.");
    } finally {
      setSendingSms(false);
    }
  };

  const vc = application.verificationChecklist;
  const canDecide = application.status !== "approved" && application.status !== "rejected";

  const allDups = [application, ...duplicateApps];
  const mostRecentDup = allDups.reduce((max, a) => new Date(a.submittedAt) > new Date(max.submittedAt) ? a : max, allDups[0]);
  const currentIsMostRecent = mostRecentDup.id === application.id;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold">{application.learner.fullName || "Unnamed Applicant"}</h2>
          <div className="flex items-center gap-2 mt-1">
            <span className="font-mono text-lg font-bold text-primary">{application.referenceNumber}</span>
            <Button variant="ghost" size="sm" onClick={copyRef} className="h-6 w-6 p-0">
              <Copy className="w-3.5 h-3.5" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Submitted {new Date(application.submittedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => exportApplicationPdf(application)}>
            <Download className="w-4 h-4" /> Export PDF
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={openSmsDialog}>
            <MessageSquare className="w-4 h-4" /> Send SMS
          </Button>
          <Badge className={statusColors[application.status] || statusColors.standard}>
            {application.status.charAt(0).toUpperCase() + application.status.slice(1)}
          </Badge>
        </div>
      </div>

      {/* Referral banner */}
      {(application.applicationType === "referred" || application.referral) && (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 space-y-1">
          <p className="text-sm font-semibold flex items-center gap-2 text-purple-900">
            <Users className="w-4 h-4" /> CES Referral
          </p>
          <p className="text-sm text-purple-800">
            Referred by{" "}
            <strong>{application.referral?.referringOfficial || `${SCHOOL.brandName} CES`}</strong>
            {application.referral?.referringEmail ? ` (${application.referral.referringEmail})` : ""}
          </p>
          {application.referral?.referralReason && (
            <p className="text-sm text-purple-800">
              Reason: {application.referral.referralReason}
            </p>
          )}
          {application.referral?.referredAt && (
            <p className="text-xs text-purple-600">
              Referred {new Date(application.referral.referredAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}

      {/* Duplicate warning */}
      {duplicateApps.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-orange-800 font-semibold">
            <Users className="w-4 h-4" />
            Duplicate Applications
          </div>
          <p className="text-sm text-orange-700">
            {currentIsMostRecent
              ? "This is the most recent application and the one taken into account. Earlier application(s) have been set aside."
              : `A more recent application (${mostRecentDup.referenceNumber}) is the one taken into account. This application has been set aside.`}
          </p>
          <div className="space-y-2">
            {duplicateApps.map((dup) => {
              const isMostRecent = dup.id === mostRecentDup.id;
              return (
                <div key={dup.id} className={`flex items-center gap-2 text-sm bg-white rounded p-2 border ${isMostRecent ? "border-emerald-300" : "border-orange-100"}`}>
                  <span className="font-medium">{dup.learner.fullName || "Unnamed"}</span>
                  <span className="font-mono text-xs text-muted-foreground">{dup.referenceNumber}</span>
                  <Badge className={`${statusColors[dup.status] || statusColors.standard} ml-auto`}>
                    {dup.status.charAt(0).toUpperCase() + dup.status.slice(1)}
                  </Badge>
                  <Badge className={isMostRecent
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200 border"
                    : "bg-slate-100 text-slate-600 border-slate-200 border"}>
                    {isMostRecent ? "Current" : "Superseded"}
                  </Badge>
                  {onNavigateToApp && (
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onNavigateToApp(dup.id)}>
                      View
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Decision Note (if already decided) */}
      {application.decisionNote && (application.status === "approved" || application.status === "rejected" || application.status === "verified") && (
        <div className={`rounded-lg p-4 space-y-1 ${
          application.status === "approved" 
            ? "bg-green-50 border border-green-200" 
            : application.status === "verified"
              ? "bg-blue-50 border border-blue-200"
              : "bg-red-50 border border-red-200"
        }`}>
          <p className={`font-semibold flex items-center gap-2 ${
            application.status === "approved" ? "text-green-800" : application.status === "verified" ? "text-blue-800" : "text-red-800"
          }`}>
            {application.status === "approved" ? <ThumbsUp className="w-4 h-4" /> : <ThumbsDown className="w-4 h-4" />}
            {application.status === "approved" ? "Approved" : application.status === "verified" ? "Rejected then Verified" : "Rejected"}
          </p>
          <p className="text-sm">{application.decisionNote}</p>
          {application.status === "verified" && (
            <p className="text-xs text-blue-600">
              This application was previously rejected but has been verified and moved to the Verified list.
            </p>
          )}
        </div>
      )}

      {/* Approve / Reject Buttons */}
      {canDecide && (
        <div className="flex gap-3">
          <Button 
            className="flex-1 gap-2 bg-green-600 hover:bg-green-700 text-white"
            onClick={() => setShowDecision("approve")}
          >
            <ThumbsUp className="w-4 h-4" /> Provisionally Approve
          </Button>
          <Button 
            variant="destructive"
            className="flex-1 gap-2"
            onClick={() => setShowDecision("reject")}
          >
            <ThumbsDown className="w-4 h-4" /> Reject Application
          </Button>
        </div>
      )}

      {/* Flag Reasons */}
      {application.flagReasons.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-amber-800 font-semibold">
            <AlertTriangle className="w-4 h-4" />
            Sifting Flags
          </div>
          <ul className="list-disc list-inside text-sm text-amber-700 space-y-1">
            {application.flagReasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          {application.status === "flagged" && (
            <Button size="sm" className="mt-2 gap-2" onClick={() => setShowResolve(true)}>
              <CheckCircle className="w-4 h-4" /> Resolve Flag
            </Button>
          )}
          {application.resolveNote && (
            <div className="mt-2 bg-blue-50 border border-blue-200 rounded p-3 text-sm text-blue-800">
              <strong>Resolution Note:</strong> {application.resolveNote}
              <br />
              <span className="text-xs text-blue-600">Resolved {new Date(application.resolvedAt!).toLocaleString()}</span>
            </div>
          )}
        </div>
      )}

      {/* Learner Info */}
      <Section title="Learner Details">
        <InfoRow label="ID/Passport" value={application.learner.idNumber} />
        <InfoRow label="Date of Birth" value={application.learner.dob} />
        <InfoRow label="Gender" value={application.learner.gender} />
        <InfoRow label="Citizenship" value={application.learner.citizenStatus} />
        <InfoRow label="Home Language" value={application.learner.homeLanguage} />
        <InfoRow label="Grade Applying For" value={application.learner.gradeApplyingFor ? `Grade ${application.learner.gradeApplyingFor}` : undefined} />
        <InfoRow label="Current School" value={application.learner.currentSchool} />
        <InfoRow label="Previous Language" value={languageLabels[application.learner.previousLanguage] || application.learner.previousLanguage} />
        <InfoRow label="Afrikaans Requested" value={application.learner.afrikaansRequested === "yes" ? "Yes" : "No"} />
      </Section>

      {/* Medical */}
      {(application.learner.medicalAid || application.learner.doctorName || application.learner.conditions) && (
        <Section title="Medical Information">
          <InfoRow label="Medical Aid" value={application.learner.medicalAid} />
          <InfoRow label="Doctor" value={application.learner.doctorName} />
          <InfoRow label="Doctor Phone" value={application.learner.doctorPhone} />
          <InfoRow label="Conditions" value={application.learner.conditions || "None"} />
        </Section>
      )}

      {/* Siblings */}
      {application.siblings.length > 0 && (
        <Section title="Sibling History">
          {application.siblings.map((s, i) => (
            <InfoRow key={i} label={s.name} value={`${s.grade} (${s.year}) — ${s.status}`} />
          ))}
        </Section>
      )}

      {/* Parents */}
      <Section title="Parent/Guardian 1">
        <InfoRow label="Title" value={application.parent1.title} />
        <InfoRow label="Name" value={application.parent1.fullName} />
        <InfoRow label="Cell" value={application.parent1.cellPhone} />
        <InfoRow label="Email" value={application.parent1.email} />
        <InfoRow label="Work Phone" value={application.parent1.workPhone} />
        <InfoRow label="Employer" value={application.parent1.employer} />
      </Section>

      {application.parent2.fullName && (
        <Section title="Parent/Guardian 2">
          <InfoRow label="Title" value={application.parent2.title} />
          <InfoRow label="Name" value={application.parent2.fullName} />
          <InfoRow label="Cell" value={application.parent2.cellPhone} />
          <InfoRow label="Email" value={application.parent2.email} />
          <InfoRow label="Work Phone" value={application.parent2.workPhone} />
          <InfoRow label="Employer" value={application.parent2.employer} />
        </Section>
      )}

      {/* Documents */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
          <FileText className="w-5 h-5 text-primary" />
          Documents Uploaded
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.entries(application.fileNames).map(([key, name]) => {
            const url = fileUrls[key];
            const label = docLabels[key] || key;
            return (
              <React.Fragment key={key}>
                <div className="flex items-center gap-3 bg-muted/50 rounded-lg p-3 border border-border">
                  <div className="p-2 rounded-md bg-primary/10">
                    <FileText className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground truncate">{name || "Not uploaded"}</p>
                  </div>
                  {name && (
                    <div className="flex gap-1">
                      {url ? (
                        <>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setPreviewDoc({ name: label, url })} title="Preview">
                            <Eye className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => handleAnalyzeDocument(key, url)} disabled={analyzing === key} title="AI Analyze">
                            {analyzing === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
                          </Button>
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Open in new tab">
                              <ExternalLink className="w-4 h-4" />
                            </Button>
                          </a>
                        </>
                      ) : (
                        <Badge variant="outline" className="text-xs">Mock</Badge>
                      )}
                    </div>
                  )}
                </div>
                {analysisResults[key] && (
                  <div className="col-span-full bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm space-y-1">
                    <p className="font-semibold text-blue-800 flex items-center gap-1">
                      <Brain className="w-3.5 h-3.5" /> AI Analysis
                    </p>
                    <p><span className="text-muted-foreground">Type:</span> {analysisResults[key].documentType || "Unknown"}</p>
                    <p><span className="text-muted-foreground">Certification Date:</span>{" "}
                      <span className={analysisResults[key].isWithin6Months === false ? "text-red-600 font-bold" : "text-emerald-700 font-bold"}>
                        {analysisResults[key].certificationDate || "Not found"}
                        {analysisResults[key].isWithin6Months === true && " ✓ Within 6 months"}
                        {analysisResults[key].isWithin6Months === false && " ✗ OLDER THAN 6 MONTHS"}
                      </span>
                    </p>
                    {analysisResults[key].extractedNames?.length > 0 && (
                      <p><span className="text-muted-foreground">Names:</span> {analysisResults[key].extractedNames.join(", ")}</p>
                    )}
                    {analysisResults[key].notes && (
                      <p><span className="text-muted-foreground">Notes:</span> {analysisResults[key].notes}</p>
                    )}
                    <p className="text-xs text-blue-600">Confidence: {analysisResults[key].confidence || "N/A"}</p>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
        {Object.keys(application.filePaths || {}).length === 0 && (
          <p className="text-xs text-muted-foreground mt-3 italic">
            Document files are listed but not viewable for mock data. Real submissions will have viewable previews.
          </p>
        )}
      </div>

      {/* Human Verification Checkpoints */}
      <div className="bg-card border border-border rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2 font-bold text-lg">
          <Shield className="w-5 h-5 text-primary" />
          Human Verification Checkpoints
        </div>
        <p className="text-sm text-muted-foreground">
          Even if digitally approved, the administrator must verify the following:
        </p>

        <div className="space-y-3">
          <VerifyCheck
            id="dates"
            checked={vc.datesVerified}
            onChange={(v) => updateVerification(application.id, "datesVerified", v)}
            label="Verify Dates"
            description="Certified documents provided are not older than 6 months."
          />
          <VerifyCheck
            id="auth"
            checked={vc.authenticityVerified}
            onChange={(v) => updateVerification(application.id, "authenticityVerified", v)}
            label="Verify Authenticity"
            description="Unabridged Birth Certificate matches the ID numbers entered in the form."
          />
          <VerifyCheck
            id="fees"
            checked={vc.feesAcknowledged}
            onChange={(v) => updateVerification(application.id, "feesAcknowledged", v)}
            label="Confirm Fees Awareness"
            description={`Parent acknowledged school fees (${SCHOOL.feeAmount}) and hostel fees may increase in ${SCHOOL.academicYear}.`}
          />
        </div>

        {vc.datesVerified && vc.authenticityVerified && vc.feesAcknowledged && (
          <div className="space-y-3 mt-2">
            <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-3">
              <FileCheck className="w-4 h-4" />
              <span className="text-sm font-medium">All verification checkpoints cleared.</span>
            </div>
            {application.status === "rejected" && (
              <p className="text-xs text-muted-foreground">
                This application was rejected. Verifying it will move it to the Verified list.
              </p>
            )}
            {application.status !== "verified" && application.status !== "approved" && (
              <Button
                className="gap-2 w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => {
                  resolveFlag(application.id, "All verification checkpoints passed.");
                  toast.success("Application verified successfully.");
                }}
              >
                <CheckCircle className="w-4 h-4" /> Verify Application
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Send SMS Dialog */}
      <Dialog open={showSms} onOpenChange={setShowSms}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send SMS to Parent</DialogTitle>
            <DialogDescription>
              Sent to <span className="font-mono">{application.parent1.cellPhone || "no phone on file"}</span> for{" "}
              {application.referenceNumber}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="text-sm font-medium">Message type</label>
            <Select value={smsType} onValueChange={setSmsType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SMS_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {smsType === "duplicate_notice" && (
              <p className="text-xs text-muted-foreground">
                Includes this application's reference as the one taken into account and the earlier application
                reference(s) that have been set aside.
              </p>
            )}
            <label className="text-sm font-medium">Test phone number (optional)</label>
            <Input
              placeholder="e.g. 072 123 4567 — overrides the parent's number"
              value={smsTestNumber}
              onChange={(e) => setSmsTestNumber(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Leave blank to send to the parent's phone on file ({application.parent1.cellPhone || "none"}).
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSms(false)}>Cancel</Button>
            <Button onClick={handleSendSms} disabled={sendingSms} className="gap-2">
              {sendingSms ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
              {sendingSms ? "Sending..." : "Send SMS"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resolve Dialog */}
      <Dialog open={showResolve} onOpenChange={setShowResolve}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve Flag</DialogTitle>
            <DialogDescription>
              Add a note explaining why this flag is resolved. The application will be moved to the Verified list.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="e.g. Parent confirmed isiZulu instead"
            value={resolveNote}
            onChange={(e) => setResolveNote(e.target.value)}
            className="min-h-[100px]"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResolve(false)}>Cancel</Button>
            <Button onClick={handleResolve} className="gap-2">
              <CheckCircle className="w-4 h-4" /> Resolve & Verify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve/Reject Decision Dialog */}
      <Dialog open={!!showDecision} onOpenChange={() => { setShowDecision(null); setDecisionNote(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {showDecision === "approve" ? "Provisionally Approve Application" : "Reject Application"}
            </DialogTitle>
            <DialogDescription>
              {showDecision === "approve" 
                ? `Provisionally approve ${application.referenceNumber}. An SMS will be sent to the parent notifying them of the provisional approval.`
                : `Reject ${application.referenceNumber}. An SMS will be sent to the parent notifying them of the rejection. Please provide a reason.`
              }
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder={showDecision === "approve" 
              ? "e.g. All documents verified, learner meets criteria."
              : "e.g. Application does not meet admission criteria."
            }
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            className="min-h-[100px]"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowDecision(null); setDecisionNote(""); }}>Cancel</Button>
            <Button 
              onClick={handleDecision} 
              disabled={deciding}
              className={`gap-2 ${showDecision === "approve" ? "bg-green-600 hover:bg-green-700 text-white" : ""}`}
              variant={showDecision === "reject" ? "destructive" : "default"}
            >
              {deciding ? <Loader2 className="w-4 h-4 animate-spin" /> : showDecision === "approve" ? <ThumbsUp className="w-4 h-4" /> : <ThumbsDown className="w-4 h-4" />}
              {deciding ? "Processing..." : showDecision === "approve" ? "Confirm Provisional Approval" : "Confirm Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Document Preview Dialog */}
      <Dialog open={!!previewDoc} onOpenChange={() => setPreviewDoc(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh]">
          <DialogHeader>
            <DialogTitle>{previewDoc?.name}</DialogTitle>
            <DialogDescription>Document preview</DialogDescription>
          </DialogHeader>
          {previewDoc && (
            <div className="flex-1 min-h-[60vh]">
              {previewDoc.url.includes(".pdf") || previewDoc.name.toLowerCase().includes("pdf") ? (
                <iframe src={previewDoc.url} className="w-full h-[60vh] rounded border" />
              ) : (
                <img src={previewDoc.url} alt={previewDoc.name} className="max-w-full max-h-[60vh] mx-auto rounded" />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="bg-card border border-border rounded-lg p-5">
    <h3 className="font-bold text-lg mb-3">{title}</h3>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{children}</div>
  </div>
);

const InfoRow = ({ label, value }: { label: string; value?: string }) => (
  <div className="text-sm">
    <span className="text-muted-foreground">{label}:</span>{" "}
    <span className="font-medium">{value || "—"}</span>
  </div>
);

const VerifyCheck = ({
  id,
  checked,
  onChange,
  label,
  description,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description: string;
}) => (
  <div className="flex items-start gap-3">
    <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
    <label htmlFor={id} className="cursor-pointer">
      <span className="text-sm font-medium">{label}</span>
      <p className="text-xs text-muted-foreground">{description}</p>
    </label>
  </div>
);

export default ApplicationDetail;
