import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Upload } from "lucide-react";
import SignatureField from "@/components/SignatureField";
import { SCHOOL } from "@/lib/school.config";

interface Props {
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
}

const docs = [
  { key: "proofOfResidence", label: "Proof of Residence", required: true },
  { key: "proofOfPayment", label: `Proof of ${SCHOOL.depositAmount} Re-registration Deposit`, required: true },
];

const ReapplicationDocuments = ({
  files, onFileChange, declaration, onDeclarationChange,
  signature, onSignatureChange, signatureMode, onSignatureModeChange,
  uploadedFiles, existingFileNames,
}: Props) => {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Documents, Declaration & Consent</h2>
        <p className="text-muted-foreground text-sm">
          Upload the required documents. The {SCHOOL.depositAmount} re-registration deposit is payable via EFT to {SCHOOL.bankName}, Acc {SCHOOL.bankAccount}, reference: learner name.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {docs.map((doc) => (
          <div key={doc.key} className="space-y-2">
            <Label>{doc.label} {doc.required && "*"}</Label>
            <div className="relative">
              <Input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => onFileChange(doc.key, e.target.files?.[0] || null)}
                className="pl-10"
              />
              <Upload className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            </div>
            {files[doc.key] && <p className="text-xs text-emerald-600">✓ {files[doc.key]!.name}</p>}
            {!files[doc.key] && uploadedFiles?.[doc.key] && (
              <p className="text-xs text-amber-600">✓ {existingFileNames?.[doc.key] || "Previously uploaded"} — select a new file to replace</p>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-border pt-6 space-y-4">
        <h3 className="text-lg font-semibold">Declaration and Consent by Parents/Guardians</h3>
        <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground space-y-2 max-h-64 overflow-y-auto">
          <p>By submitting this re-application I declare that:</p>
          <ol className="list-decimal list-inside space-y-1">
            <li>The information provided is true. Misleading information may lead to my child's removal from the school.</li>
            <li>I understand school fees are payable in full, in advance unless an exemption/subsidy has been granted by the School Governing Body.</li>
            <li>Interest of 2% per month will be charged on overdue accounts.</li>
            <li>Parents unable to pay may apply for a partial or full exemption on the prescribed form.</li>
            <li>I will ensure regular attendance and notify the school in writing of any absence or infectious illness in the household.</li>
            <li>I will pay all costs incurred for damage or losses caused by my child to school or departmental property.</li>
            <li>I will purchase all textbooks, stationery and uniforms required.</li>
            <li>I will notify the school of any change in details provided.</li>
            <li>The principal (or designate) may act in loco parentis in the event of injury or accident.</li>
          </ol>
          <p className="pt-2"><strong>Consent / Indemnity:</strong> I consent to my child taking part in all school activities including sports, tours and excursions, at own risk, and indemnify the Department, the Governing Body, the Principal and staff against all claims arising from any loss or injury during such activities.</p>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id="reapp-declaration"
            checked={declaration}
            onCheckedChange={(v) => onDeclarationChange(v === true)}
            className="mt-1"
          />
          <label htmlFor="reapp-declaration" className="text-sm leading-relaxed cursor-pointer">
            I have read and accept the declaration and consent/indemnity above. *
          </label>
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

export default ReapplicationDocuments;
