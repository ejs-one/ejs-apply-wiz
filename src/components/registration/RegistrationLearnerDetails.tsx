import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
}

const GRADES = ["8", "9", "10", "11", "12"];
const LANGUAGES = ["English", "isiZulu", "Afrikaans", "Sesotho", "Xitsonga", "Tshivenda", "Sepedi", "Setswana", "siSwati", "Xhosa", "Other"];
const PROVINCES = ["KwaZulu-Natal", "Gauteng", "Western Cape", "Eastern Cape", "Free State", "Limpopo", "Mpumalanga", "North West", "Northern Cape"];
const TRANSPORT = ["Parent drop-off", "School transport", "Public transport", "Walking", "Other"];
const POP_GROUPS = ["Black", "White", "Indian/Coloured", "SA Citizen"];
const COUNTRIES = ["South Africa", "Zimbabwe", "Mozambique", "Lesotho", "Eswatini", "Other"];
const RELIGIONS = ["Christian", "Muslim", "Hindu", "Jewish", "Buddhist", "Traditional", "None", "Other"];

export default function RegistrationLearnerDetails({ data, onChange }: Props) {
  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => onChange(field, e.target.value);
  const setSelect = (field: string) => (value: string) => onChange(field, value);
  const setCheck = (field: string) => (checked: boolean) => onChange(field, checked);

  return (
    <div className="space-y-6">
      {/* Day Scholar / Boarder */}
      <div className="flex gap-6">
        <div className="flex items-center gap-2">
          <Checkbox checked={!!data.dayScholar} onCheckedChange={(v) => { setCheck("dayScholar")(v === true); if (v) setCheck("boarder")(false); }} id="dayScholar" />
          <Label htmlFor="dayScholar">Day Scholar</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox checked={!!data.boarder} onCheckedChange={(v) => { setCheck("boarder")(v === true); if (v) setCheck("dayScholar")(false); }} id="boarder" />
          <Label htmlFor="boarder">Boarder</Label>
        </div>
      </div>

      {/* Application Date */}
      <div className="space-y-1">
        <Label>Application Date</Label>
        <div className="flex gap-2">
          <Input placeholder="YYYY" value={data.applicationDateYear || ""} onChange={set("applicationDateYear")} className="w-20" />
          <Input placeholder="MM" value={data.applicationDateMonth || ""} onChange={set("applicationDateMonth")} className="w-16" />
          <Input placeholder="DD" value={data.applicationDateDay || ""} onChange={set("applicationDateDay")} className="w-16" />
        </div>
      </div>

      {/* Grade */}
      <div className="space-y-1">
        <Label htmlFor="gradeAppliedFor">Grade Applied For *</Label>
        <Select value={data.gradeAppliedFor || ""} onValueChange={setSelect("gradeAppliedFor")}>
          <SelectTrigger id="gradeAppliedFor"><SelectValue placeholder="Select grade" /></SelectTrigger>
          <SelectContent>{GRADES.map((g) => <SelectItem key={g} value={g}>Grade {g}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {/* Names */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <Label htmlFor="learnerSurname">Surname *</Label>
          <Input id="learnerSurname" value={data.learnerSurname || ""} onChange={set("learnerSurname")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerFirstNames">First Names *</Label>
          <Input id="learnerFirstNames" value={data.learnerFirstNames || ""} onChange={set("learnerFirstNames")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerInitials">Initials</Label>
          <Input id="learnerInitials" value={data.learnerInitials || ""} onChange={set("learnerInitials")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="learnerSecondName">Second Name</Label>
          <Input id="learnerSecondName" value={data.learnerSecondName || ""} onChange={set("learnerSecondName")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerThirdName">Third Name</Label>
          <Input id="learnerThirdName" value={data.learnerThirdName || ""} onChange={set("learnerThirdName")} />
        </div>
      </div>

      {/* DOB + Gender */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="space-y-1 md:col-span-2">
          <Label>Date of Birth *</Label>
          <div className="flex gap-2">
            <Input placeholder="YYYY" value={data.learnerDobYear || ""} onChange={set("learnerDobYear")} className="w-20" />
            <Input placeholder="MM" value={data.learnerDobMonth || ""} onChange={set("learnerDobMonth")} className="w-16" />
            <Input placeholder="DD" value={data.learnerDobDay || ""} onChange={set("learnerDobDay")} className="w-16" />
          </div>
        </div>
        <div className="space-y-1">
          <Label>Gender *</Label>
          <div className="flex gap-4 pt-2">
            <div className="flex items-center gap-2"><Checkbox checked={data.gender === "M"} onCheckedChange={() => onChange("gender", "M")} id="gM" /><Label htmlFor="gM">Male</Label></div>
            <div className="flex items-center gap-2"><Checkbox checked={data.gender === "F"} onCheckedChange={() => onChange("gender", "F")} id="gF" /><Label htmlFor="gF">Female</Label></div>
          </div>
        </div>
        <div className="space-y-1">
          <Label>Population Group</Label>
          <Select value={data.populationGroup || ""} onValueChange={setSelect("populationGroup")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{POP_GROUPS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {/* SA Citizen */}
      <div className="space-y-1">
        <Label>SA Citizen? *</Label>
        <div className="flex gap-4">
          <div className="flex items-center gap-2"><Checkbox checked={data.saCitizen === true} onCheckedChange={() => onChange("saCitizen", true)} id="saY" /><Label htmlFor="saY">Yes</Label></div>
          <div className="flex items-center gap-2"><Checkbox checked={data.saCitizen === false} onCheckedChange={() => onChange("saCitizen", false)} id="saN" /><Label htmlFor="saN">No</Label></div>
        </div>
        {data.saCitizen === false && (
          <div className="mt-2 space-y-1">
            <Label>Country of Origin</Label>
            <Select value={data.countryOfOrigin || ""} onValueChange={setSelect("countryOfOrigin")}>
              <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
              <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* ID + Province + Address */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="learnerIdNumber">ID / Passport Number *</Label>
          <Input id="learnerIdNumber" value={data.learnerIdNumber || ""} onChange={set("learnerIdNumber")} />
        </div>
        <div className="space-y-1">
          <Label>Province of Residence</Label>
          <Select value={data.learnerProvince || ""} onValueChange={setSelect("learnerProvince")}>
            <SelectTrigger><SelectValue placeholder="Select province" /></SelectTrigger>
            <SelectContent>{PROVINCES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="learnerAddress">Physical Home Address *</Label>
        <Input id="learnerAddress" value={data.learnerAddress || ""} onChange={set("learnerAddress")} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <Label htmlFor="learnerCitySuburb">City / Suburb</Label>
          <Input id="learnerCitySuburb" value={data.learnerCitySuburb || ""} onChange={set("learnerCitySuburb")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerPostalCode">Postal Code</Label>
          <Input id="learnerPostalCode" value={data.learnerPostalCode || ""} onChange={set("learnerPostalCode")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerProvince">Province</Label>
          <Input value={data.learnerProvince || ""} onChange={set("learnerProvince")} />
        </div>
      </div>

      {/* Contact */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <Label htmlFor="homeTel">Home Tel</Label>
          <Input id="homeTel" value={data.homeTel || ""} onChange={set("homeTel")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="emergencyTel">Emergency Tel</Label>
          <Input id="emergencyTel" value={data.emergencyTel || ""} onChange={set("emergencyTel")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerCellPhone">Learner Cell Phone *</Label>
          <Input id="learnerCellPhone" value={data.learnerCellPhone || ""} onChange={set("learnerCellPhone")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="learnerEmail">Learner Email</Label>
          <Input id="learnerEmail" type="email" value={data.learnerEmail || ""} onChange={set("learnerEmail")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="emergencyContactName">Emergency Contact Name *</Label>
          <Input id="emergencyContactName" value={data.emergencyContactName || ""} onChange={set("emergencyContactName")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="emergencyContactRelation">Emergency Contact Relation</Label>
          <Input id="emergencyContactRelation" value={data.emergencyContactRelation || ""} onChange={set("emergencyContactRelation")} />
        </div>
        <div className="space-y-1">
          <Label>Home Language *</Label>
          <Select value={data.homeLanguage || ""} onValueChange={setSelect("homeLanguage")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{LANGUAGES.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {/* Transport + School */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label>Mode of Transport</Label>
          <Select value={data.modeOfTransport || ""} onValueChange={setSelect("modeOfTransport")}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{TRANSPORT.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="learnerReligion">Religion</Label>
          <Input id="learnerReligion" value={data.learnerReligion || ""} onChange={set("learnerReligion")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="currentSchoolName">Name of Current School</Label>
          <Input id="currentSchoolName" value={data.currentSchoolName || ""} onChange={set("currentSchoolName")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="currentSchoolAddress">School Address</Label>
          <Input id="currentSchoolAddress" value={data.currentSchoolAddress || ""} onChange={set("currentSchoolAddress")} />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="schoolTransportMode">School Transport Mode</Label>
          <Input id="schoolTransportMode" value={data.schoolTransportMode || ""} onChange={set("schoolTransportMode")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="driverContactNumber">Driver's Contact Number</Label>
          <Input id="driverContactNumber" value={data.driverContactNumber || ""} onChange={set("driverContactNumber")} />
        </div>
      </div>
    </div>
  );
}
