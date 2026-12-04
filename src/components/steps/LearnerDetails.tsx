import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SCHOOL } from "@/lib/school.config";

interface LearnerDetailsProps {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
  duplicateInfo?: Record<string, any> | null;
  onContinueExisting?: () => void;
  loadingExisting?: boolean;
  verifyPhone?: string;
  onVerifyPhoneChange?: (value: string) => void;
}

const LearnerDetails = ({ data, onChange, duplicateInfo, onContinueExisting, loadingExisting, verifyPhone, onVerifyPhoneChange }: LearnerDetailsProps) => {
  const isRejected = duplicateInfo?.status === "rejected";
  const canEditRejected = isRejected && duplicateInfo?.doc_complete === true;

  const dups = (duplicateInfo?.duplicates as Array<{ reference_number: string; submitted_at: string; status: string; is_most_recent: boolean }> | undefined) ?? [];
  const hasMultiple = dups.length > 1;
  const mostRecentDup = dups.find((d) => d.is_most_recent) || dups[0];
  const olderDups = dups.filter((d) => !d.is_most_recent);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Learner Details</h2>
        <p className="text-muted-foreground text-sm">Please provide the learner's personal information.</p>
      </div>

      {duplicateInfo?.exists && (
        <div className={`flex items-start gap-3 rounded-lg p-4 border ${isRejected && !canEditRejected ? "bg-red-50 border-red-300" : "bg-amber-50 border-amber-300"}`}>
          <AlertTriangle className={`w-5 h-5 ${isRejected && !canEditRejected ? "text-red-600" : "text-amber-600"} mt-0.5 shrink-0`} />
          <div className={`text-sm flex-1 ${isRejected && !canEditRejected ? "text-red-800" : "text-amber-800"}`}>
            <p className="font-semibold">An application for this learner already exists.</p>
            <p>Reference: <strong>{duplicateInfo.reference_number}</strong> &middot; Status: <strong>{duplicateInfo.status}</strong></p>
            {!isRejected && (
              <p className="mt-1">Only one application per learner is allowed. You can update your existing application below, or contact the school office for assistance.</p>
            )}
            {hasMultiple && (
              <div className="mt-2 space-y-1 border-t border-current/20 pt-2">
                <p className="font-medium">Multiple applications were found for this learner's ID number.</p>
                <p>
                  The most recent application{" "}
                  <strong>{mostRecentDup?.reference_number}</strong>
                  {mostRecentDup ? ` (submitted ${new Date(mostRecentDup.submitted_at).toLocaleDateString()})` : ""} is the
                  one being taken into account.
                </p>
                {olderDups.length > 0 && (
                  <p>
                    The earlier application{olderDups.length > 1 ? "s" : ""}{" "}
                    {olderDups.map((d) => d.reference_number).join(", ")}{" "}
                    {olderDups.length > 1 ? "have" : "has"} been set aside.
                  </p>
                )}
              </div>
            )}
            {isRejected && !canEditRejected ? (
              <p className="mt-1">
                This application was not successful and is missing required documents, so it cannot be edited.
                Please contact the school for assistance.
              </p>
            ) : (
              <>
                <p className="mt-1">
                  {isRejected
                    ? "You may update your uploaded documents and resubmit for reconsideration."
                    : "You can pick up where you left off and update your details before resubmitting."}
                </p>
                <div className="mt-3 space-y-1">
                  <Label htmlFor="continue-phone" className="text-amber-900">
                    Cell phone number on file *
                  </Label>
                  <Input
                    id="continue-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="e.g. 072 123 4567"
                    value={verifyPhone || ""}
                    onChange={(e) => onVerifyPhoneChange?.(e.target.value)}
                    className="max-w-xs bg-white"
                  />
                  <p className="text-xs">
                    Enter the parent or guardian cell phone number the school has on file for this application.
                    We use it to confirm it is really you before loading any of your saved details.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className={`mt-3 gap-2 border-amber-400 text-amber-800 hover:bg-amber-100 ${isRejected ? "border-orange-400 text-orange-800 hover:bg-orange-100" : ""}`}
                  onClick={onContinueExisting}
                  disabled={loadingExisting || !(verifyPhone || "").trim()}
                >
                  {loadingExisting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  Continue Existing Application
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2">
          <Label>Full Name & Surname *</Label>
          <Input placeholder="e.g. Thando Nkosi" value={data.fullName || ""} onChange={e => onChange("fullName", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Date of Birth *</Label>
          <Input type="date" value={data.dob || ""} onChange={e => onChange("dob", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Gender *</Label>
          <Select value={data.gender || ""} onValueChange={v => onChange("gender", v)}>
            <SelectTrigger><SelectValue placeholder="Select gender" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="male">Male</SelectItem>
              <SelectItem value="female">Female</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>ID Number / Passport *</Label>
          <Input placeholder="ID or Passport number" value={data.idNumber || ""} onChange={e => onChange("idNumber", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Citizenship Status *</Label>
          <Select value={data.citizenStatus || ""} onValueChange={v => onChange("citizenStatus", v)}>
            <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="sa_citizen">SA Citizen</SelectItem>
              <SelectItem value="permanent_resident">Permanent Resident</SelectItem>
              <SelectItem value="foreign_national">Foreign National</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Home Language *</Label>
          <Input placeholder="e.g. isiZulu" value={data.homeLanguage || ""} onChange={e => onChange("homeLanguage", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Grade Applying For *</Label>
          <Select value={data.gradeApplyingFor || ""} onValueChange={v => onChange("gradeApplyingFor", v)}>
            <SelectTrigger><SelectValue placeholder="Select grade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="8">Grade 8</SelectItem>
              <SelectItem value="9">Grade 9</SelectItem>
              <SelectItem value="10">Grade 10</SelectItem>
              <SelectItem value="11">Grade 11</SelectItem>
              <SelectItem value="12">Grade 12</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="md:col-span-2 space-y-2">
          <Label>Current School *</Label>
          <Input placeholder="Name of current school" value={data.currentSchool || ""} onChange={e => onChange("currentSchool", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Previous Language of Learning *</Label>
          <Select value={data.previousLanguage || ""} onValueChange={v => onChange("previousLanguage", v)}>
            <SelectTrigger><SelectValue placeholder="Select language" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="english_home">English Home Language</SelectItem>
              <SelectItem value="english_fal">English First Additional Language</SelectItem>
              <SelectItem value="isizulu_home">isiZulu Home Language</SelectItem>
              <SelectItem value="afrikaans_home">Afrikaans Home Language</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Requesting Afrikaans FAL?</Label>
          <Select value={data.afrikaansRequested || ""} onValueChange={v => onChange("afrikaansRequested", v)}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="yes">Yes</SelectItem>
              <SelectItem value="no">No</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Note: {SCHOOL.brandName} only offers {SCHOOL.languageOffered}, not {SCHOOL.languageNotOffered}.</p>
        </div>
      </div>

      <div className="border-t border-border pt-6">
        <h3 className="text-lg font-semibold mb-4">Medical Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <Label>Medical Aid Name</Label>
            <Input placeholder="e.g. Discovery Health" value={data.medicalAid || ""} onChange={e => onChange("medicalAid", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Medical Aid Number</Label>
            <Input placeholder="Membership number" value={data.medicalAidNumber || ""} onChange={e => onChange("medicalAidNumber", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Doctor's Name</Label>
            <Input placeholder="Dr. ..." value={data.doctorName || ""} onChange={e => onChange("doctorName", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Doctor's Contact Number</Label>
            <Input placeholder="Tel number" value={data.doctorContact || ""} onChange={e => onChange("doctorContact", e.target.value)} />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label>Known Medical Conditions / Allergies</Label>
            <Textarea placeholder="Please list any conditions, allergies, or medications..." value={data.medicalConditions || ""} onChange={e => onChange("medicalConditions", e.target.value)} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default LearnerDetails;
