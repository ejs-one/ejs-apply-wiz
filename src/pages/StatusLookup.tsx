import { useEffect, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import AdmissionHeader from "@/components/AdmissionHeader";
import { Search, Loader2, CheckCircle2, XCircle, Clock, AlertTriangle, ArrowLeft, RefreshCw, Upload, FileCheck2, Send } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { APP_VERSION } from "@/lib/version";
import { invokeSendSms } from "@/lib/sendSms";
import { processDocument } from "@/lib/processDocument";
import { SCHOOL } from "@/lib/school.config";

interface LookupResult {
  id: string;
  referenceNumber: string;
  learnerName: string;
  status: string;
  submittedAt: string;
  decisionNote?: string;
  applicationType?: string;
  isDeleted?: boolean;
  documents?: Record<string, boolean>;
  referral?: Record<string, string>;
  hasReferral?: boolean;
  duplicates?: { referenceNumber: string; submittedAt: string; status: string; isMostRecent: boolean }[];
}

const DOC_LABELS: Record<string, string> = {
  birthCertificate: "Birth Certificate",
  term2Report: "Term 1 or 2 Report",
  proofOfResidence: "Proof of Residence",
  idDocuments: "Parent/Guardian ID Documents",
  proofOfPayment: `Proof of ${SCHOOL.depositAmount} Re-registration Deposit`,
};

const requiredDocsFor = (type?: string): string[] => {
  if (type === "reapplication") return ["proofOfResidence"];
  if (type === "late") return ["term2Report", "birthCertificate", "proofOfResidence", "idDocuments"];
  return ["birthCertificate", "term2Report", "proofOfResidence", "idDocuments"];
};

const statusDisplay: Record<string, { label: string; color: string; icon: any; description: string }> = {
  standard: { label: "Under Review", color: "bg-blue-100 text-blue-800 border-blue-200", icon: Clock, description: "Your application has been received and is currently being reviewed." },
  flagged: { label: "Under Review", color: "bg-amber-100 text-amber-800 border-amber-200", icon: AlertTriangle, description: "Your application is being reviewed and may require additional information." },
  verified: { label: "Under Review", color: "bg-blue-100 text-blue-800 border-blue-200", icon: Clock, description: "Your application is being reviewed. A final decision will be communicated soon." },
  approved: { label: "Approved", color: "bg-green-100 text-green-800 border-green-200", icon: CheckCircle2, description: "Congratulations! Your application has been approved. Please visit the school to collect the final registration form." },
  rejected: { label: "Not Successful", color: "bg-red-100 text-red-800 border-red-200", icon: XCircle, description: "Unfortunately, your application was not successful." },
};

const StatusLookup = () => {
  const [searchParams] = useSearchParams();
  const [refInput, setRefInput] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [resubmitting, setResubmitting] = useState(false);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const lookup = async (value?: string) => {
    const trimmed = (value ?? refInput).trim().toUpperCase();
    if (!trimmed) return;

    setLoading(true);
    setNotFound(false);
    setResult(null);

    const { data, error } = await supabase.rpc("lookup_application_status", {
      _reference_number: trimmed,
    });

    setLoading(false);

    if (error || !data) {
      setNotFound(true);
      return;
    }

    const record = data as any;
    setResult({
      id: record.id ?? "",
      referenceNumber: record.reference_number ?? "",
      learnerName: record.learner_name || "N/A",
      status: record.status,
      submittedAt: record.submitted_at,
      decisionNote: record.decision_note ?? undefined,
      applicationType: record.application_type ?? "new",
      isDeleted: record.is_deleted === true,
      documents: (record.documents ?? {}) as Record<string, boolean>,
      referral: (record.referral ?? {}) as Record<string, string>,
      hasReferral: record.has_referral === true,
      duplicates: ((record.duplicates ?? []) as any[]).map((d) => ({
        referenceNumber: d.reference_number ?? "",
        submittedAt: d.submitted_at,
        status: d.status,
        isMostRecent: d.is_most_recent === true,
      })),
    });
  };

  const handleLookup = () => lookup();

  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) {
      setRefInput(ref.toUpperCase());
      lookup(ref);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpload = async (docKey: string, file: File | null) => {
    if (!file || !result) return;
    setUploadingKey(docKey);
    try {
      let processed = file;
      try {
        const res = await processDocument(file);
        if (res.compressed) {
          toast.info(`${DOC_LABELS[docKey] || docKey} was compressed to keep file sizes small.`);
        }
        processed = res.file;
      } catch (e: any) {
        toast.error(e?.message || "This file could not be processed. Please upload a PDF.");
        return;
      }

      const ext = (processed.name.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
      const path = `status-uploads/${result.referenceNumber}/${docKey}-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(path, processed);
      if (uploadError) throw new Error(uploadError.message);

      const { data, error } = await supabase.rpc("attach_application_document" as any, {
        _reference_number: result.referenceNumber,
        _doc_key: docKey,
        _storage_path: path,
      });
      const res = data as any;
      if (error || res?.error) throw new Error(res?.error || error?.message);

      setResult((prev) => (prev ? { ...prev, documents: { ...(prev.documents || {}), [docKey]: true } } : prev));
      toast.success(`${DOC_LABELS[docKey]} uploaded successfully.`);
    } catch (e: any) {
      toast.error(e?.message || "Upload failed. Please try again.");
    } finally {
      setUploadingKey(null);
      const input = fileInputs.current[docKey];
      if (input) input.value = "";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleLookup();
  };

  const handleResubmit = async () => {
    if (!result) return;
    setResubmitting(true);
    try {
      const { data, error } = await supabase.rpc("resubmit_application_by_reference" as any, {
        _reference_number: result.referenceNumber,
      });
      const res = data as any;
      if (error || res?.error) throw new Error(res?.error || error?.message);

      setResult((prev) => (prev ? { ...prev, status: "standard", decisionNote: undefined } : prev));
      toast.success("Application resubmitted and is now under review again.");

      if (result.id) {
        invokeSendSms({ type: "resubmitted", applicationId: result.id }).catch((e) => {
          console.error("Resubmit SMS error:", e);
          toast.warning("Application resubmitted, but the SMS notification could not be sent.");
        });
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to resubmit. Please try again.");
    } finally {
      setResubmitting(false);
    }
  };

  const statusInfo = result ? statusDisplay[result.status] || statusDisplay.standard : null;
  const StatusIcon = statusInfo?.icon || Clock;
  const reapplyHref = result?.applicationType === "reapplication" ? "/?mode=reapplication" : "/?mode=new";
  const requiredDocs = requiredDocsFor(result?.applicationType);
  const missingDocs = result ? requiredDocs.filter((k) => !result.documents?.[k]) : [];
  const referralAwaitingDocs = !!result && !!result.hasReferral && result.status === "approved" && missingDocs.length > 0;
  const canUpload = !!result && !result.isDeleted && (result.status !== "approved" || missingDocs.length > 0);

  return (
    <div className="min-h-screen bg-background">
      <AdmissionHeader />

      <main className="container max-w-2xl mx-auto px-4 py-10">
        <Link to="/">
          <Button variant="ghost" size="sm" className="gap-2 mb-6">
            <ArrowLeft className="w-4 h-4" /> Back to Application Form
          </Button>
        </Link>

        <div className="bg-card border border-border rounded-xl shadow-sm p-6 md:p-8 space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-2xl font-bold text-foreground">Application Status Lookup</h1>
            <p className="text-muted-foreground">
              Enter your reference number (e.g. {SCHOOL.referencePrefix}2026-0001) to check your application status.
            </p>
          </div>

          <div className="flex gap-2">
            <Input
              placeholder={`e.g. ${SCHOOL.referencePrefix}2026-0001`}
              value={refInput}
              onChange={(e) => setRefInput(e.target.value)}
              onKeyDown={handleKeyDown}
              className="font-mono text-lg tracking-wider uppercase"
            />
            <Button onClick={handleLookup} disabled={loading || !refInput.trim()} className="gap-2 px-6">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Search
            </Button>
          </div>

          {notFound && (
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-5 text-center space-y-2">
              <XCircle className="w-8 h-8 mx-auto text-destructive" />
              <p className="font-semibold text-destructive">Application Not Found</p>
              <p className="text-sm text-muted-foreground">
                No application was found with reference number <strong className="font-mono">{refInput.trim().toUpperCase()}</strong>. Please check the number and try again.
              </p>
            </div>
          )}

          {result && result.isDeleted && (
            <div className="space-y-4 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
              <div className="rounded-xl p-6 border bg-amber-100 text-amber-900 border-amber-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5" />
                    <span className="font-bold text-lg">Application Removed</span>
                  </div>
                  <Badge className="bg-amber-100 text-amber-900 border-amber-200 border text-sm">
                    {result.referenceNumber}
                  </Badge>
                </div>
                <p className="text-sm">
                  This application for <strong>{result.learnerName}</strong> is no longer on file and can no longer be
                  processed. You are welcome to submit a new one.
                </p>
                <Link to={reapplyHref}>
                  <Button className="w-full gap-2 mt-1">
                    <RefreshCw className="w-4 h-4" />
                    {result.applicationType === "reapplication" ? "Start a new re-application" : "Apply again"}
                  </Button>
                </Link>
              </div>
              <p className="text-xs text-muted-foreground text-center">
                For further enquiries, contact the school at <strong>{SCHOOL.phone}</strong> and quote your reference number.
              </p>
            </div>
          )}

          {result && !result.isDeleted && statusInfo && (
            <div className="space-y-4 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
              <div className={`rounded-xl p-6 border ${statusInfo.color} space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <StatusIcon className="w-5 h-5" />
                    <span className="font-bold text-lg">{statusInfo.label}</span>
                  </div>
                  <Badge className={`${statusInfo.color} border text-sm`}>
                    {result.referenceNumber}
                  </Badge>
                </div>
                <p className="text-sm">
                  {referralAwaitingDocs
                    ? "Your referral has been accepted. Please upload the required documents below to complete your late application."
                    : statusInfo?.description}
                </p>
                {result.decisionNote && (result.status === "approved" || result.status === "rejected") && (
                  <div className="bg-background/50 rounded-lg p-3 text-sm">
                    <strong>Note:</strong> {result.decisionNote}
                  </div>
                )}
              </div>

              {result.duplicates && result.duplicates.length > 1 && (() => {
                const mostRecent = result.duplicates!.find((d) => d.isMostRecent);
                const older = result.duplicates!.filter((d) => !d.isMostRecent);
                return (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800 space-y-1">
                    <p className="font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" /> Multiple applications found
                    </p>
                    <p>
                      Multiple applications are on file for this learner. The most recent one{" "}
                      <strong>{mostRecent?.referenceNumber}</strong>
                      {mostRecent ? ` (submitted ${new Date(mostRecent.submittedAt).toLocaleDateString()})` : ""} is the one
                      being taken into account.
                    </p>
                    {older.length > 0 && (
                      <p>
                        The earlier application{older.length > 1 ? "s" : ""} — {older.map((d) => d.referenceNumber).join(", ")}{" "}
                        {older.length > 1 ? "have" : "has"} been set aside.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Learner Name:</span>
                  <span className="font-medium">{result.learnerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Date Submitted:</span>
                  <span className="font-medium">{new Date(result.submittedAt).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}</span>
                </div>
              </div>

              {referralAwaitingDocs && (
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 text-sm text-purple-800 flex items-start gap-2">
                  <Send className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Referral accepted!</p>
                    <p>
                      Complete your late application by uploading the required documents below
                      {missingDocs.length === requiredDocs.length
                        ? ". All 4 required documents are still missing."
                        : ` — ${missingDocs.length} document${missingDocs.length !== 1 ? "s" : ""} still to upload.`}
                    </p>
                    {result.referral?.referringOfficial && (
                      <p className="text-xs text-purple-600">
                        Referred by {result.referral.referringOfficial}.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {canUpload && (
                <div className="border border-border rounded-xl p-5 space-y-4">
                  <div className="flex items-start gap-2">
                    <FileCheck2 className="w-5 h-5 text-primary mt-0.5" />
                    <div>
                      <p className="font-semibold text-foreground">Manage Uploaded Documents</p>
                      <p className="text-sm text-muted-foreground">
                        Uploaded the wrong document or made a mistake? You can replace any document below.
                      </p>
                    </div>
                  </div>

                  {missingDocs.length > 0 && (
                    <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
                      <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                      <p className="text-sm text-amber-800">
                        {missingDocs.length} document{missingDocs.length > 1 ? "s" : ""} still missing — your application cannot be finalised without them.
                      </p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {requiredDocs.map((key) => {
                      const uploaded = !!result.documents?.[key];
                      return (
                        <div key={key} className={`rounded-lg border p-3 ${uploaded ? "border-emerald-200 bg-emerald-50/30" : "border-amber-200 bg-amber-50/30"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-sm font-medium">{DOC_LABELS[key] || key}</label>
                            {uploaded ? (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 border text-xs gap-1">
                                <FileCheck2 className="w-3 h-3" /> On file
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-100 text-amber-800 border-amber-200 border text-xs">Missing</Badge>
                            )}
                          </div>
                          <div className="relative mt-2">
                            <Input
                              ref={(el) => { fileInputs.current[key] = el; }}
                              type="file"
                              accept=".pdf,application/pdf"
                              disabled={uploadingKey !== null}
                              onChange={(e) => handleUpload(key, e.target.files?.[0] || null)}
                              className="pl-10"
                            />
                            {uploadingKey === key ? (
                              <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
                            ) : (
                              <Upload className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                            )}
                          </div>
                          <p className={`text-xs mt-1 ${uploaded ? "text-emerald-700" : "text-amber-700"}`}>
                            {uploaded ? "Select a new file to replace the current one." : "Upload this document."}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {result.status === "rejected" && (
                    <Button
                      onClick={handleResubmit}
                      disabled={resubmitting || missingDocs.length > 0}
                      className="w-full gap-2"
                    >
                      {resubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4" />
                      )}
                      {missingDocs.length > 0
                        ? "Upload all required documents to resubmit"
                        : "Submit for Reconsideration"}
                    </Button>
                  )}
                  {result.status === "rejected" && missingDocs.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center">
                      All required documents are on file. Submit to have your application reviewed again.
                    </p>
                  )}
                </div>
              )}

              <p className="text-xs text-muted-foreground text-center">
                For further enquiries, contact the school at <strong>{SCHOOL.phone}</strong> and quote your reference number.
              </p>
            </div>
          )}
        </div>

        <footer className="text-center text-xs text-muted-foreground py-6">
          <p>© 2026 {SCHOOL.name}. All rights reserved.</p>
          <p className="mt-1">v{APP_VERSION}</p>
        </footer>
      </main>
    </div>
  );
};

export default StatusLookup;
