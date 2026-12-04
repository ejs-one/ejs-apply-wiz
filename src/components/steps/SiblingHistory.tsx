import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { SCHOOL } from "@/lib/school.config";

export interface Sibling {
  name: string;
  grade: string;
  year: string;
  status: string;
}

interface SiblingHistoryProps {
  siblings: Sibling[];
  onChange: (siblings: Sibling[]) => void;
}

const SiblingHistory = ({ siblings, onChange }: SiblingHistoryProps) => {
  const addSibling = () => {
    onChange([...siblings, { name: "", grade: "", year: "", status: "current" }]);
  };

  const removeSibling = (index: number) => {
    onChange(siblings.filter((_, i) => i !== index));
  };

  const updateSibling = (index: number, field: keyof Sibling, value: string) => {
    const updated = [...siblings];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-1">Sibling History</h2>
        <p className="text-muted-foreground text-sm">
          List any brothers or sisters who are currently attending or have previously attended {SCHOOL.name}.
        </p>
      </div>

      {siblings.length === 0 && (
        <div className="text-center py-10 border-2 border-dashed border-border rounded-lg">
          <p className="text-muted-foreground mb-3">No siblings added yet.</p>
          <Button onClick={addSibling} variant="outline" className="gap-2">
            <Plus className="w-4 h-4" /> Add Sibling
          </Button>
        </div>
      )}

      {siblings.map((sib, i) => (
        <div key={i} className="bg-muted/50 border border-border rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <Label className="font-semibold">Sibling {i + 1}</Label>
            <Button variant="ghost" size="sm" onClick={() => removeSibling(i)} className="text-destructive hover:text-destructive">
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Full Name</Label>
              <Input value={sib.name} onChange={e => updateSibling(i, "name", e.target.value)} placeholder="Name & Surname" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Grade</Label>
              <Input value={sib.grade} onChange={e => updateSibling(i, "grade", e.target.value)} placeholder="e.g. Grade 10" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Year</Label>
              <Input value={sib.year} onChange={e => updateSibling(i, "year", e.target.value)} placeholder="e.g. 2026" />
            </div>
          </div>
        </div>
      ))}

      {siblings.length > 0 && (
        <Button onClick={addSibling} variant="outline" className="gap-2">
          <Plus className="w-4 h-4" /> Add Another Sibling
        </Button>
      )}
    </div>
  );
};

export default SiblingHistory;
