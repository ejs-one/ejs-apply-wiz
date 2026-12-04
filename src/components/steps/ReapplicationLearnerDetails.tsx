import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle2, AlertCircle, Loader2, Wallet } from "lucide-react";
import { SCHOOL } from "@/lib/school.config";

interface Props {
  data: Record<string, string>;
  onChange: (field: string, value: string) => void;
  verified: boolean;
  onVerifiedChange: (v: boolean) => void;
  onFeeBlockedChange: (blocked: boolean) => void;
}

const ReapplicationLearnerDetails = ({ data, onChange, verified, onVerifiedChange, onFeeBlockedChange }: Props) => {
  const [checking, setChecking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [feeBalance, setFeeBalance] = useState<{ balance: number; totalOwing: number; totalPaid: number; asOf: string } | null>(null);
  const [overrideFeeBlock, setOverrideFeeBlock] = useState(false);
  const [enrolledLearnerId, setEnrolledLearnerId] = useState<string | null>(null);
  const [noFeeRecord, setNoFeeRecord] = useState(false);

  const runVerify = async () => {
    const id = (data.idNumber || "").trim();
    const surname = (data.surname || "").trim();
    if (!id || !surname) return;
    setChecking(true);
    setLookupError(null);
    try {
      const { data: result, error } = await supabase.rpc("verify_enrolled_learner" as any, {
        _id_number: id,
        _surname: surname,
      });
      if (error) throw error;
      if (!result) {
        onVerifiedChange(false);
        setLookupError(`This learner is not in our current enrolment records. Please contact the school on ${SCHOOL.phone}.`);
        return;
      }
      const r = result as Record<string, string>;
      const balance = Number(r.balance) || 0;
      const hasOverride = r.override_fee_block === true;
      const hasFeeData = r.balance !== null && r.balance !== undefined;

      setEnrolledLearnerId(r.enrolled_learner_id || null);
      setOverrideFeeBlock(hasOverride);
      setNoFeeRecord(!hasFeeData);
      setFeeBalance({
        balance,
        totalOwing: Number(r.balance_total_owing) || 0,
        totalPaid: Number(r.balance_total_paid) || 0,
        asOf: r.balance_as_of || "",
      });

      // Fee gate: block if (balance > 0 OR no fee data) AND no override
      const isBlocked = !hasOverride && (balance > 0 || !hasFeeData);
      onFeeBlockedChange(isBlocked);

      if (hasOverride) {
        onVerifiedChange(true);
      } else if (isBlocked) {
        // Still mark as "verified" for display purposes, but block is handled by Index.tsx
        onVerifiedChange(true);
      } else {
        onVerifiedChange(true);
      }
      // Autofill every field the school has on record. Only fill blanks so
      // any edits the parent has already made are preserved.
      const setIfBlank = (field: string, value: unknown) => {
        if (value == null || value === "") return;
        if (!data[field]) onChange(field, String(value));
      };
      setIfBlank("firstName", r.first_name);
      setIfBlank("currentGrade", r.current_grade);
      setIfBlank("dob", r.dob);
      setIfBlank("gender", r.gender);
      setIfBlank("homeLanguage", r.home_language);
      setIfBlank("religion", r.religion);
      setIfBlank("boardingStatus", r.boarding_status);
      setIfBlank("transport", r.transport);
      setIfBlank("learnerCell", r.learner_cell);
      setIfBlank("learnerEmail", r.learner_email);
      setIfBlank("address", r.address);
      setIfBlank("emergencyName", r.emergency_name);
      setIfBlank("emergencyPhone", r.emergency_phone);
      setIfBlank("medicalAid", r.medical_aid);
      setIfBlank("medicalAidNumber", r.medical_aid_number);
      setIfBlank("doctorName", r.doctor_name);
      setIfBlank("doctorContact", r.doctor_contact);
      setIfBlank("medicalConditions", r.medical_conditions);
      setIfBlank("dexterity", r.dexterity);
      setIfBlank("socialGrant", r.social_grant);
      onChange("fullName", `${r.first_name} ${r.surname}`);
    } catch (e: any) {
      setLookupError(e?.message || "Verification failed. Please try again.");
      onVerifiedChange(false);
      onFeeBlockedChange(false);
      setFeeBalance(null);
      setNoFeeRecord(false);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Learner Verification & Details</h2>
        <p className="text-muted-foreground text-sm">
          We need to confirm the learner is currently enrolled at {SCHOOL.brandName}. Enter the ID number and surname exactly as on file.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 bg-primary/5 border border-primary/20 rounded-lg p-5">
        <div className="space-y-2">
          <Label>Learner ID / Passport Number *</Label>
          <Input
            value={data.idNumber || ""}
            onChange={(e) => { onChange("idNumber", e.target.value); onVerifiedChange(false); onFeeBlockedChange(false); setFeeBalance(null); setOverrideFeeBlock(false); setNoFeeRecord(false); }}
            onBlur={runVerify}
            placeholder="e.g. 1109205800083"
          />
        </div>
        <div className="space-y-2">
          <Label>Surname *</Label>
          <Input
            value={data.surname || ""}
            onChange={(e) => { onChange("surname", e.target.value); onVerifiedChange(false); onFeeBlockedChange(false); setFeeBalance(null); setOverrideFeeBlock(false); setNoFeeRecord(false); }}
            onBlur={runVerify}
            placeholder="e.g. Nkosi"
          />
        </div>
        <div className="md:col-span-2">
          {checking && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Verifying enrolment...
            </div>
          )}
          {verified && !checking && (
            <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2">
              <CheckCircle2 className="w-4 h-4" /> Learner verified — details below have been pre-filled from our records. Please review and update where needed.
            </div>
          )}
          {feeBalance && !checking && feeBalance.balance > 0 && (
            <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded p-2">
              <Wallet className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                <strong>Reapplication blocked</strong> — outstanding balance of{" "}
                <strong>R {feeBalance.balance.toLocaleString("en-ZA", { minimumFractionDigits: 2 })}</strong>.
                Please settle at the school fee office ({SCHOOL.phone}) before reapplying.
                {overrideFeeBlock && (
                  <span className="block text-xs mt-1 text-blue-600">
                    Admin override is active — you may proceed.
                  </span>
                )}
              </span>
            </div>
          )}
          {noFeeRecord && !checking && !overrideFeeBlock && (
            <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded p-2">
              <Wallet className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                <strong>No fee record found</strong> for this learner. Please contact the school to resolve this before reapplying.
              </span>
            </div>
          )}
          {feeBalance && !checking && feeBalance.balance <= 0 && !noFeeRecord && (
            <div className="flex items-start gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded p-2">
              <Wallet className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                Your account is on record as up to date — no outstanding school fees as of {feeBalance.asOf || "the latest fee statement"}.
              </span>
            </div>
          )}
          {lookupError && !checking && (
            <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded p-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{lookupError}</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2">
          <Label>First Name(s) *</Label>
          <Input value={data.firstName || ""} onChange={(e) => onChange("firstName", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Date of Birth *</Label>
          <Input type="date" value={data.dob || ""} onChange={(e) => onChange("dob", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Gender *</Label>
          <Select value={data.gender || ""} onValueChange={(v) => onChange("gender", v)}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="male">Male</SelectItem>
              <SelectItem value="female">Female</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Current Grade (2026)</Label>
          <Input value={data.currentGrade || ""} onChange={(e) => onChange("currentGrade", e.target.value)} placeholder="e.g. 9" />
        </div>
        <div className="space-y-2">
          <Label>Grade Applying For ({SCHOOL.academicYear}) *</Label>
          <Select value={data.gradeApplyingFor || ""} onValueChange={(v) => onChange("gradeApplyingFor", v)}>
            <SelectTrigger><SelectValue placeholder="Select grade" /></SelectTrigger>
            <SelectContent>
              {["8","9","10","11","12"].map(g => <SelectItem key={g} value={g}>Grade {g}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Boarding Status *</Label>
          <Select value={data.boardingStatus || ""} onValueChange={(v) => onChange("boardingStatus", v)}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="day_scholar">Day Scholar</SelectItem>
              <SelectItem value="boarder">Boarder</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Home Language</Label>
          <Input value={data.homeLanguage || ""} onChange={(e) => onChange("homeLanguage", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Religion</Label>
          <Input value={data.religion || ""} onChange={(e) => onChange("religion", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Mode of Transport</Label>
          <Input value={data.transport || ""} onChange={(e) => onChange("transport", e.target.value)} placeholder="e.g. school bus, private" />
        </div>
        <div className="space-y-2">
          <Label>Learner Cellphone</Label>
          <Input value={data.learnerCell || ""} onChange={(e) => onChange("learnerCell", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Learner Email</Label>
          <Input type="email" value={data.learnerEmail || ""} onChange={(e) => onChange("learnerEmail", e.target.value)} />
        </div>
        <div className="md:col-span-2 space-y-2">
          <Label>Physical Home Address</Label>
          <Textarea rows={2} value={data.address || ""} onChange={(e) => onChange("address", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Emergency Contact Name</Label>
          <Input value={data.emergencyName || ""} onChange={(e) => onChange("emergencyName", e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Emergency Contact Number</Label>
          <Input value={data.emergencyPhone || ""} onChange={(e) => onChange("emergencyPhone", e.target.value)} />
        </div>
      </div>

      <div className="border-t border-border pt-6">
        <h3 className="text-lg font-semibold mb-4">Medical Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <Label>Medical Aid Name</Label>
            <Input value={data.medicalAid || ""} onChange={(e) => onChange("medicalAid", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Medical Aid Number</Label>
            <Input value={data.medicalAidNumber || ""} onChange={(e) => onChange("medicalAidNumber", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Doctor's Name</Label>
            <Input value={data.doctorName || ""} onChange={(e) => onChange("doctorName", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Doctor's Contact Number</Label>
            <Input value={data.doctorContact || ""} onChange={(e) => onChange("doctorContact", e.target.value)} />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label>Known Medical Conditions / Allergies</Label>
            <Textarea value={data.medicalConditions || ""} onChange={(e) => onChange("medicalConditions", e.target.value)} />
          </div>
          <div className="md:col-span-2 space-y-2">
            <Label>Special problems requiring counselling</Label>
            <Textarea value={data.counsellingNeeds || ""} onChange={(e) => onChange("counsellingNeeds", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Dexterity</Label>
            <Select value={data.dexterity || ""} onValueChange={(v) => onChange("dexterity", v)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="right">Right-handed</SelectItem>
                <SelectItem value="left">Left-handed</SelectItem>
                <SelectItem value="ambidextrous">Ambidextrous</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Receives a social grant?</Label>
            <Select value={data.socialGrant || ""} onValueChange={(v) => onChange("socialGrant", v)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No</SelectItem>
                <SelectItem value="child_support">Child Support</SelectItem>
                <SelectItem value="disability">Disability</SelectItem>
                <SelectItem value="foster">Foster Child</SelectItem>
                <SelectItem value="care_dependency">Care Dependency</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReapplicationLearnerDetails;
