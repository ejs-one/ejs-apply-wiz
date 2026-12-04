import { useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { CalendarIcon, Save } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const AdminSettings = () => {
  const { settings, updateSettings } = useSettings();
  const [deadline, setDeadline] = useState<Date>(settings.applicationDeadline);
  const [reappDeadline, setReappDeadline] = useState<Date>(settings.reapplicationDeadline);
  const [lateDeadline, setLateDeadline] = useState<Date>(settings.lateApplicationDeadline);
  const [newEnabled, setNewEnabled] = useState<boolean>(settings.newApplicationsEnabled);
  const [reappEnabled, setReappEnabled] = useState<boolean>(settings.reapplicationsEnabled);
  const [lateEnabled, setLateEnabled] = useState<boolean>(settings.lateApplicationsEnabled);
  const [schoolFees, setSchoolFees] = useState(settings.schoolFees);
  const [hostelFees, setHostelFees] = useState(settings.hostelFees);

  const setTimeOn = (base: Date, value: string) => {
    const [h, m] = value.split(":").map(Number);
    const d = new Date(base);
    d.setHours(h || 0, m || 0, 0, 0);
    return d;
  };
  const timeValue = (d: Date) =>
    `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  const handleSave = () => {
    updateSettings({
      applicationDeadline: deadline,
      reapplicationDeadline: reappDeadline,
      lateApplicationDeadline: lateDeadline,
      newApplicationsEnabled: newEnabled,
      reapplicationsEnabled: reappEnabled,
      lateApplicationsEnabled: lateEnabled,
      schoolFees,
      hostelFees,
    });
    toast.success("Settings saved successfully.");
  };

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h2 className="text-xl font-bold mb-1">Application Settings</h2>
        <p className="text-sm text-muted-foreground">Configure deadlines and fee display for the public form.</p>
      </div>

      <div className="space-y-6 bg-card border border-border rounded-lg p-6">
        {/* New Applications */}
        <div className="space-y-3 border-b border-border pb-6">
          <div className="flex items-center justify-between">
            <div>
              <Label className="font-semibold">New Applications</Label>
              <p className="text-xs text-muted-foreground">Toggle off to immediately close intake for brand-new learners.</p>
            </div>
            <Switch checked={newEnabled} onCheckedChange={setNewEnabled} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Deadline (auto-close date &amp; time)</Label>
            <div className="flex gap-2 items-center flex-wrap">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" disabled={!newEnabled} className={cn("w-full sm:w-[260px] justify-start text-left font-normal", !deadline && "text-muted-foreground")}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {deadline ? format(deadline, "PPP p") : "Pick a date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={deadline} onSelect={(d) => d && setDeadline(setTimeOn(d, timeValue(deadline)))} className={cn("p-3 pointer-events-auto")} />
              </PopoverContent>
            </Popover>
            <Input type="time" disabled={!newEnabled} className="w-[130px]" value={timeValue(deadline)} onChange={(e) => setDeadline(setTimeOn(deadline, e.target.value))} />
            </div>
          </div>
        </div>

        {/* Re-Applications */}
        <div className="space-y-3 border-b border-border pb-6">
          <div className="flex items-center justify-between">
            <div>
              <Label className="font-semibold">Re-Applications</Label>
              <p className="text-xs text-muted-foreground">Toggle off to close re-registration for currently enrolled learners.</p>
            </div>
            <Switch checked={reappEnabled} onCheckedChange={setReappEnabled} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Deadline (auto-close date &amp; time)</Label>
            <div className="flex gap-2 items-center flex-wrap">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" disabled={!reappEnabled} className={cn("w-full sm:w-[260px] justify-start text-left font-normal", !reappDeadline && "text-muted-foreground")}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {reappDeadline ? format(reappDeadline, "PPP p") : "Pick a date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={reappDeadline} onSelect={(d) => d && setReappDeadline(setTimeOn(d, timeValue(reappDeadline)))} className={cn("p-3 pointer-events-auto")} />
              </PopoverContent>
            </Popover>
            <Input type="time" disabled={!reappEnabled} className="w-[130px]" value={timeValue(reappDeadline)} onChange={(e) => setReappDeadline(setTimeOn(reappDeadline, e.target.value))} />
            </div>
          </div>
        </div>

        {/* Late Applications */}
        <div className="space-y-3 border-b border-border pb-6">
          <div className="flex items-center justify-between">
            <div>
              <Label className="font-semibold">Late Applications</Label>
              <p className="text-xs text-muted-foreground">Toggle off to close late applications for learners applying after the new-application deadline.</p>
            </div>
            <Switch checked={lateEnabled} onCheckedChange={setLateEnabled} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Deadline (auto-close date &amp; time)</Label>
            <div className="flex gap-2 items-center flex-wrap">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" disabled={!lateEnabled} className={cn("w-full sm:w-[260px] justify-start text-left font-normal", !lateDeadline && "text-muted-foreground")}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {lateDeadline ? format(lateDeadline, "PPP p") : "Pick a date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={lateDeadline} onSelect={(d) => d && setLateDeadline(setTimeOn(d, timeValue(lateDeadline)))} className={cn("p-3 pointer-events-auto")} />
              </PopoverContent>
            </Popover>
            <Input type="time" disabled={!lateEnabled} className="w-[130px]" value={timeValue(lateDeadline)} onChange={(e) => setLateDeadline(setTimeOn(lateDeadline, e.target.value))} />
            </div>
          </div>
        </div>

        {/* Fees */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="schoolFees" className="font-semibold">School Fees</Label>
            <Input id="schoolFees" value={schoolFees} onChange={(e) => setSchoolFees(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="hostelFees" className="font-semibold">Hostel Fees</Label>
            <Input id="hostelFees" value={hostelFees} onChange={(e) => setHostelFees(e.target.value)} />
          </div>
        </div>

        {/* Principal / Contact (display only) */}
        <div className="bg-muted/50 rounded p-4 text-sm space-y-1">
          <p><span className="font-semibold">Principal:</span> {settings.principalName}</p>
          <p><span className="font-semibold">School Tel:</span> {settings.schoolPhone}</p>
          <p className="text-xs text-muted-foreground mt-2">These details appear in all outgoing communications.</p>
        </div>

        <Button onClick={handleSave} className="gap-2">
          <Save className="w-4 h-4" /> Save Settings
        </Button>
      </div>
    </div>
  );
};

export default AdminSettings;
