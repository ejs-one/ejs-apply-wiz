import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Upload } from "lucide-react";
import SignatureField from "@/components/SignatureField";
import { SCHOOL } from "@/lib/school.config";

interface DocumentUploadProps {
  files: Record<string, File | null>;
  onFileChange: (field: string, file: File | null) => void;
  declaration: boolean;
  onDeclarationChange: (v: boolean) => void;
  signature: string;
  onSignatureChange: (v: string) => void;
  signatureMode: "typed" | "drawn";
  onSignatureModeChange: (m: "typed" | "drawn") => void;
  uploadedFiles?: Record<string, string>;
  existingFileNames?: Record<string, string>;
  onlyReport?: boolean;
}

const docs = [
  { key: "birthCertificate", label: "Birth Certificate", required: true },
  { key: "term2Report", label: "Term 1 or 2 Report", required: true },
  { key: "proofOfResidence", label: "Proof of Residence", required: true },
  { key: "idDocuments", label: "Parent/Guardian ID Documents", required: true },
];

const DocumentUpload = ({ files, onFileChange, declaration, onDeclarationChange, signature, onSignatureChange, signatureMode, onSignatureModeChange, uploadedFiles, existingFileNames, onlyReport = false }: DocumentUploadProps) => {
  const visibleDocs = onlyReport ? docs.filter(d => d.key === "term2Report") : docs;
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Document Upload</h2>
        <p className="text-muted-foreground text-sm">
          {onlyReport
            ? "Upload the latest school report as a PDF (compressed automatically)."
            : "Upload certified copies of the required documents as PDFs. Files are compressed automatically."}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleDocs.map(doc => (
          <div key={doc.key} className="space-y-2">
            <Label>{doc.label} {doc.required && "*"}</Label>
            <div className="relative">
              <Input
                type="file"
                accept=".pdf,application/pdf"
                onChange={e => onFileChange(doc.key, e.target.files?.[0] || null)}
                className="pl-10"
              />
              <Upload className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            </div>
            {files[doc.key] && (
              <p className="text-xs text-emerald-600">✓ {files[doc.key]!.name}</p>
            )}
            {!files[doc.key] && uploadedFiles?.[doc.key] && (
              <p className="text-xs text-amber-600">✓ {existingFileNames?.[doc.key] || "Previously uploaded"} — select a new file to replace</p>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-border pt-6 space-y-5">
        <div className="flex items-start gap-3">
          <Checkbox
            id="declaration"
            checked={declaration}
            onCheckedChange={(v) => onDeclarationChange(v === true)}
            className="mt-1"
          />
          <label htmlFor="declaration" className="text-sm leading-relaxed cursor-pointer">
            I accept that if any information provided is inaccurate, this application will not be considered. *
          </label>
        </div>

        <div className="bg-muted rounded-lg p-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            <strong>Disclaimer:</strong> Completing this application form does not guarantee admission.
            Priority is given to learners who took <strong>English Home Language</strong>.
          </p>
          <p className="text-sm text-muted-foreground">
            <strong>Please note:</strong> {SCHOOL.name} only offers <strong>{SCHOOL.languageOffered}</strong> (First Additional Language). {SCHOOL.languageNotOffered} is not offered.
          </p>
        </div>

        <SignatureField
          signature={signature}
          onSignatureChange={onSignatureChange}
          mode={signatureMode}
          onModeChange={onSignatureModeChange}
        />
      </div>
    </div>
  );
};

export default DocumentUpload;
