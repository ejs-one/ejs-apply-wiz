import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface ParentData {
  title: string;
  fullName: string;
  employer: string;
  workPhone: string;
  cellPhone: string;
  email: string;
}

interface ParentDetailsProps {
  parent1: ParentData;
  parent2: ParentData;
  onChangeParent1: (field: string, value: string) => void;
  onChangeParent2: (field: string, value: string) => void;
}

const ParentForm = ({ label, data, onChange }: { label: string; data: ParentData; onChange: (f: string, v: string) => void }) => (
  <div className="space-y-4">
    <h3 className="text-lg font-semibold border-b border-border pb-2">{label}</h3>
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Title</Label>
        <Select value={data.title || ""} onValueChange={v => onChange("title", v)}>
          <SelectTrigger><SelectValue placeholder="Select title" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="mr">Mr</SelectItem>
            <SelectItem value="mrs">Mrs</SelectItem>
            <SelectItem value="ms">Ms</SelectItem>
            <SelectItem value="dr">Dr</SelectItem>
            <SelectItem value="rev">Rev</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>Full Name & Surname *</Label>
        <Input value={data.fullName || ""} onChange={e => onChange("fullName", e.target.value)} placeholder="Full name" />
      </div>
      <div className="space-y-2">
        <Label>Employer</Label>
        <Input value={data.employer || ""} onChange={e => onChange("employer", e.target.value)} placeholder="Company / Organisation" />
      </div>
      <div className="space-y-2">
        <Label>Work Phone</Label>
        <Input value={data.workPhone || ""} onChange={e => onChange("workPhone", e.target.value)} placeholder="Work tel" />
      </div>
      <div className="space-y-2">
        <Label>Cell Phone *</Label>
        <Input value={data.cellPhone || ""} onChange={e => onChange("cellPhone", e.target.value)} placeholder="Cell number" />
      </div>
      <div className="space-y-2">
        <Label>Email Address *</Label>
        <Input type="email" value={data.email || ""} onChange={e => onChange("email", e.target.value)} placeholder="email@example.com" />
      </div>
    </div>
  </div>
);

const ParentDetails = ({ parent1, parent2, onChangeParent1, onChangeParent2 }: ParentDetailsProps) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Parent / Guardian Details</h2>
        <p className="text-muted-foreground text-sm">Provide contact details for at least one parent or guardian.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <ParentForm label="Parent / Guardian 1" data={parent1} onChange={onChangeParent1} />
        <ParentForm label="Parent / Guardian 2" data={parent2} onChange={onChangeParent2} />
      </div>
    </div>
  );
};

export default ParentDetails;
