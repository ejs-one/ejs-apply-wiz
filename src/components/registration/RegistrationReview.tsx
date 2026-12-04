import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
}

export default function RegistrationReview({ data, onChange }: Props) {
  return (
    <div className="space-y-6">
      <h3 className="font-bold text-lg">Declaration</h3>
      <p className="text-sm text-muted-foreground leading-relaxed">
        I, the undersigned, hereby confirm that the particulars and information provided in this form are correct and complete to the best of my knowledge. I understand that any false or misleading information may result in my child's admission being revoked or other appropriate action being taken. I understand that this registration does not guarantee placement and that final enrolment is subject to the school's admissions policy and available capacity.
      </p>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Checkbox
            checked={!!data.declarationAccepted}
            onCheckedChange={(v) => onChange("declarationAccepted", v === true)}
            id="declarationAccepted"
          />
          <Label htmlFor="declarationAccepted" className="font-semibold">
            I accept the declaration *
          </Label>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="parentSignature">Parent / Guardian Full Name *</Label>
          <Input
            id="parentSignature"
            value={data.parentSignature || ""}
            onChange={(e) => onChange("parentSignature", e.target.value)}
            placeholder="Type your full name as signature"
          />
        </div>
        <div className="space-y-1">
          <Label>Date</Label>
          <div className="flex gap-2">
            <Input placeholder="YYYY" value={data.declarationDateYear || ""} onChange={(e) => onChange("declarationDateYear", e.target.value)} className="w-20" />
            <Input placeholder="MM" value={data.declarationDateMonth || ""} onChange={(e) => onChange("declarationDateMonth", e.target.value)} className="w-16" />
            <Input placeholder="DD" value={data.declarationDateDay || ""} onChange={(e) => onChange("declarationDateDay", e.target.value)} className="w-16" />
          </div>
        </div>
      </div>
    </div>
  );
}
