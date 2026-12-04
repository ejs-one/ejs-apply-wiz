import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Loader2, FileCheck2, Upload, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { processDocument } from "@/lib/processDocument";
import { SCHOOL } from "@/lib/school.config";

interface PortalResult {
  referenceNumber: string;
  learnerName: string;
  applicationType?: string;
  isDeleted?: boolean;
  documents?: Record<string, boolean>;
}

const DOC_LABELS: Record<string, string> = {
  birthCertificate: "Birth Certificate",
  term2Report: "Term 1 or 2 Report",
  proofOfResidence: "Proof of Residence",
  idDocuments: "Parent/Guardian ID Documents",
  proofOfPayment: `Proof of ${SCHOOL.depositAmount} Re-registration Deposit`,
};

const requiredDocsFor = (): string[] => ["term2Report"];

const DocumentUploadPortal = () => {
  const [refInput, setRefInput] = useState("");
  const [result, setResult] = useState<PortalResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleLookup = async () => {
    const trimmed = refInput.trim().toUpperCase();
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
      referenceNumber: record.reference_number ?? "",
      learnerName: record.learner_name || "N/A",
      applicationType: record.application_type ?? "new",
      isDeleted: record.is_deleted === true,
      documents: (record.documents ?? {}) as Record<string, boolean>,
    });
  };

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

  const requiredDocs = requiredDocsFor();
  const missingDocs = result ? requiredDocs.filter((k) => !result.documents?.[k]) : [];

  const canUpload = !!result && !result.isDeleted;

  return (
    <div className="bg-card border border-border rounded-xl shadow-sm p-6 space-y-4">
      <div>
        <h2 className="text-xl font-bold text-foreground">Upload Your School Report</h2>
        <p className="text-sm text-muted-foreground">
          Already submitted an application? Enter your reference number (e.g. {SCHOOL.referencePrefix}2026-0001) to upload the latest school
          report if you haven't provided it yet. Only PDFs are accepted and files are compressed automatically. All
          other documents (birth certificate, proof of residence, ID) must be submitted directly at the school.
        </p>
      </div>

      <div className="flex gap-2">
        <Input
          placeholder={`e.g. ${SCHOOL.referencePrefix}2026-0001`}
          value={refInput}
          onChange={(e) => setRefInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleLookup()}
          className="font-mono uppercase"
        />
        <Button onClick={handleLookup} disabled={loading || !refInput.trim()} className="gap-2 px-5">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Search
        </Button>
      </div>

      {notFound && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4 text-center space-y-1">
          <XCircle className="w-7 h-7 mx-auto text-destructive" />
          <p className="font-semibold text-destructive">Application Not Found</p>
          <p className="text-sm text-muted-foreground">
            No application found with reference number <strong className="font-mono">{refInput.trim().toUpperCase()}</strong>.
          </p>
        </div>
      )}

      {result && (
        <div className="border border-border rounded-lg p-4 space-y-4">
          <div className="flex items-center gap-2">
            <div>
              <p className="font-medium">{result.learnerName}</p>
              <p className="text-xs text-muted-foreground font-mono">{result.referenceNumber}</p>
            </div>
          </div>

          {missingDocs.length > 0 ? (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-sm text-amber-800">
                {missingDocs.length} document{missingDocs.length > 1 ? "s" : ""} missing — please upload them below.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
              <p className="text-sm text-emerald-800">All required documents are on file. Thank you!</p>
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
                      disabled={uploadingKey !== null || uploaded}
                      onChange={(e) => handleUpload(key, e.target.files?.[0] || null)}
                      className="pl-10"
                    />
                    {uploadingKey === key ? (
                      <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Upload className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    )}
                  </div>
                  <p className="text-xs mt-1">
                    {uploaded ? "Document already uploaded." : "Upload as PDF (compressed automatically)."}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentUploadPortal;
