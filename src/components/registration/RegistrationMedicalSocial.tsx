import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
  siblings: Array<{ name: string; grade: string; years: string }>;
  onSiblingsChange: (siblings: Array<{ name: string; grade: string; years: string }>) => void;
}

export default function RegistrationMedicalSocial({ data, onChange, siblings, onSiblingsChange }: Props) {
  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(field, e.target.value);
  const setCheck = (field: string) => (checked: boolean) => onChange(field, checked);

  const addSibling = () => onSiblingsChange([...siblings, { name: "", grade: "", years: "" }]);
  const removeSibling = (idx: number) => onSiblingsChange(siblings.filter((_, i) => i !== idx));
  const updateSibling = (idx: number, field: string, value: string) => {
    const updated = [...siblings];
    updated[idx] = { ...updated[idx], [field]: value };
    onSiblingsChange(updated);
  };

  return (
    <div className="space-y-6">
      <h3 className="font-bold text-lg">Medical Information</h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1"><Label>Medical Aid Number</Label><Input value={data.medicalAidNumber || ""} onChange={set("medicalAidNumber")} /></div>
        <div className="space-y-1"><Label>Medical Aid Name</Label><Input value={data.medicalAidName || ""} onChange={set("medicalAidName")} /></div>
        <div className="space-y-1"><Label>Main Member Name</Label><Input value={data.mainMemberName || ""} onChange={set("mainMemberName")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1"><Label>Doctor's Name</Label><Input value={data.doctorsName || ""} onChange={set("doctorsName")} /></div>
        <div className="space-y-1"><Label>Doctor's Contact Number</Label><Input value={data.doctorContactNumber || ""} onChange={set("doctorContactNumber")} /></div>
        <div className="space-y-1"><Label>Doctor's Address</Label><Input value={data.doctorAddress || ""} onChange={set("doctorAddress")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1"><Label>Clinic / Hospital Name</Label><Input value={data.clinicHospitalName || ""} onChange={set("clinicHospitalName")} /></div>
        <div className="space-y-1"><Label>Account / File Number</Label><Input value={data.accountFileNumber || ""} onChange={set("accountFileNumber")} /></div>
      </div>
      <div className="space-y-1"><Label>Medical Conditions</Label><Textarea value={data.medicalConditions || ""} onChange={set("medicalConditions")} rows={2} /></div>
      <div className="space-y-1"><Label>Special Problems Requiring Counselling</Label><Textarea value={data.specialProblemsCounselling || ""} onChange={set("specialProblemsCounselling")} rows={2} /></div>

      {/* Dexterity */}
      <div className="space-y-1">
        <Label>Dexterity of Learner</Label>
        <div className="flex gap-4">
          {["Right-handed", "Left-handed", "Ambidextrous"].map((d) => (
            <div key={d} className="flex items-center gap-2">
              <Checkbox checked={data.dexterity === d} onCheckedChange={() => onChange("dexterity", d)} id={`dex-${d}`} />
              <Label htmlFor={`dex-${d}`}>{d}</Label>
            </div>
          ))}
        </div>
      </div>

      {/* Social Grant */}
      <div className="space-y-2">
        <Label>Does learner receive social grant?</Label>
        <div className="flex gap-4">
          <div className="flex items-center gap-2"><Checkbox checked={data.socialGrant === true} onCheckedChange={() => onChange("socialGrant", true)} id="sgY" /><Label htmlFor="sgY">Yes</Label></div>
          <div className="flex items-center gap-2"><Checkbox checked={data.socialGrant === false} onCheckedChange={() => onChange("socialGrant", false)} id="sgN" /><Label htmlFor="sgN">No</Label></div>
        </div>
        {data.socialGrant && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
            <div className="space-y-1"><Label>Grant Type</Label><Input value={data.socialGrantType || ""} onChange={set("socialGrantType")} placeholder="e.g. Child Support, Disability" /></div>
            <div className="space-y-1"><Label>Grant Number</Label><Input value={data.socialGrantNumber || ""} onChange={set("socialGrantNumber")} /></div>
          </div>
        )}
      </div>

      {/* Siblings */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-lg">Brothers &amp; Sisters at School</h3>
          <Button type="button" variant="outline" size="sm" onClick={addSibling} className="gap-1"><Plus className="w-3.5 h-3.5" /> Add</Button>
        </div>
        {siblings.length === 0 && <p className="text-sm text-muted-foreground">None added.</p>}
        {siblings.map((s, i) => (
          <div key={i} className="flex items-end gap-2 bg-muted/50 rounded p-3">
            <div className="flex-1 space-y-1"><Label>Name</Label><Input value={s.name} onChange={(e) => updateSibling(i, "name", e.target.value)} /></div>
            <div className="w-24 space-y-1"><Label>Grade</Label><Input value={s.grade} onChange={(e) => updateSibling(i, "grade", e.target.value)} /></div>
            <div className="w-32 space-y-1"><Label>Years</Label><Input value={s.years} onChange={(e) => updateSibling(i, "years", e.target.value)} placeholder="e.g. 2023-2024" /></div>
            <Button type="button" variant="ghost" size="icon" onClick={() => removeSibling(i)} className="text-destructive"><Trash2 className="w-4 h-4" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
