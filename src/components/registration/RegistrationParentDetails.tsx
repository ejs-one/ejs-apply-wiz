import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

interface Props {
  parent1: Record<string, any>;
  parent2: Record<string, any>;
  onChange1: (field: string, value: any) => void;
  onChange2: (field: string, value: any) => void;
}

const TITLES = ["Mr", "Mrs", "Ms", "Dr", "Prof", "Mnr", "Mej"];
const HOME_LANGS = ["English", "isiZulu", "Afrikaans", "Sesotho", "Xitsonga", "Tshivenda", "Sepedi", "Setswana", "siSwati", "Xhosa", "Other"];
const RACES = ["Black", "White", "Indian", "Coloured", "Other"];
const RELATIONSHIPS = ["Father", "Mother", "Guardian", "Step-parent", "Other"];
const MARITAL = ["Single", "Married", "Divorced", "Widowed", "Separated", "Other"];

function ParentFields({
  label,
  data,
  onChange,
}: {
  label: string;
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
}) {
  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => onChange(field, e.target.value);
  const setSelect = (field: string) => (value: string) => onChange(field, value);
  const setCheck = (field: string) => (checked: boolean) => onChange(field, checked);
  const prefix = label === "Parent / Guardian 1" ? "p1" : "p2";

  return (
    <div className="space-y-4">
      <h4 className="font-semibold text-md border-b pb-1">{label}</h4>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="space-y-1">
          <Label>Title *</Label>
          <Select value={data.title || ""} onValueChange={setSelect("title")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{TITLES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefix}Surname`}>Surname *</Label>
          <Input id={`${prefix}Surname`} value={data.surname || ""} onChange={set("surname")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefix}FirstNames`}>First Names *</Label>
          <Input id={`${prefix}FirstNames`} value={data.firstNames || ""} onChange={set("firstNames")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefix}Initials`}>Initials</Label>
          <Input id={`${prefix}Initials`} value={data.initials || ""} onChange={set("initials")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}SecondName`}>Second Name</Label>
          <Input id={`${prefix}SecondName`} value={data.secondName || ""} onChange={set("secondName")} />
        </div>
        <div className="space-y-1">
          <Label>Home Language *</Label>
          <Select value={data.homeLanguage || ""} onValueChange={setSelect("homeLanguage")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{HOME_LANGS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Population Group</Label>
          <Select value={data.race || ""} onValueChange={setSelect("race")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{RACES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Date of Birth</Label>
          <div className="flex gap-2">
            <Input placeholder="YYYY" value={data.dobYear || ""} onChange={set("dobYear")} className="w-20" />
            <Input placeholder="MM" value={data.dobMonth || ""} onChange={set("dobMonth")} className="w-16" />
            <Input placeholder="DD" value={data.dobDay || ""} onChange={set("dobDay")} className="w-16" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}IdNumber`}>ID Number *</Label>
          <Input id={`${prefix}IdNumber`} value={data.idNumber || ""} onChange={set("idNumber")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${prefix}Address`}>Physical Address *</Label>
          <Input id={`${prefix}Address`} value={data.address || ""} onChange={set("address")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1"><Label>City / Suburb</Label><Input value={data.citySuburb || ""} onChange={set("citySuburb")} /></div>
        <div className="space-y-1"><Label>Postal Code</Label><Input value={data.postalCode || ""} onChange={set("postalCode")} /></div>
        <div className="space-y-1"><Label>Province</Label><Input value={data.province || ""} onChange={set("province")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Postal Address</Label><Input value={data.postalAddress || ""} onChange={set("postalAddress")} /></div>
        <div className="space-y-1"><Label>Occupation *</Label><Input value={data.occupation || ""} onChange={set("occupation")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Employer</Label><Input value={data.employer || ""} onChange={set("employer")} /></div>
        <div className="space-y-1"><Label>Religion</Label><Input value={data.religion || ""} onChange={set("religion")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="space-y-1"><Label>Home Tel</Label><Input value={data.telHome || ""} onChange={set("telHome")} /></div>
        <div className="space-y-1"><Label>Work Tel</Label><Input value={data.telWork || ""} onChange={set("telWork")} /></div>
        <div className="space-y-1"><Label>Cell Phone *</Label><Input value={data.cellPhone || ""} onChange={set("cellPhone")} /></div>
        <div className="space-y-1"><Label>Email *</Label><Input type="email" value={data.email || ""} onChange={set("email")} /></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label>Relationship *</Label>
          <Select value={data.relationship || ""} onValueChange={setSelect("relationship")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{RELATIONSHIPS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Marital Status</Label>
          <Select value={data.maritalStatus || ""} onValueChange={setSelect("maritalStatus")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{MARITAL.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Learner lives with?</Label>
          <div className="flex gap-4 pt-2">
            <div className="flex items-center gap-2"><Checkbox checked={data.learnerLivesWith === true} onCheckedChange={() => onChange("learnerLivesWith", true)} id={`${prefix}lwY`} /><Label htmlFor={`${prefix}lwY`}>Yes</Label></div>
            <div className="flex items-center gap-2"><Checkbox checked={data.learnerLivesWith === false} onCheckedChange={() => onChange("learnerLivesWith", false)} id={`${prefix}lwN`} /><Label htmlFor={`${prefix}lwN`}>No</Label></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegistrationParentDetails({ parent1, parent2, onChange1, onChange2 }: Props) {
  return (
    <div className="space-y-6">
      <ParentFields label="Parent / Guardian 1" data={parent1} onChange={onChange1} />
      <ParentFields label="Parent / Guardian 2" data={parent2} onChange={onChange2} />
    </div>
  );
}
