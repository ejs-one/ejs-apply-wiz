import schoolCrest from "@/assets/school-crest.png";
import { useSettings } from "@/context/SettingsContext";
import { format } from "date-fns";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Search } from "lucide-react";
import { SCHOOL } from "@/lib/school.config";

const AdmissionHeader = () => {
  const { settings } = useSettings();
  return (
    <header className="bg-secondary text-secondary-foreground py-8">
      <div className="container max-w-4xl mx-auto px-4 flex flex-col items-center text-center gap-4">
        <img src={schoolCrest} alt={`${SCHOOL.name} Crest`} width={120} height={120} className="drop-shadow-lg" />
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
            {SCHOOL.name}
          </h1>
          <p className="text-primary font-semibold mt-1 text-lg">
            Application for Admission — {SCHOOL.academicYear} Academic Year
          </p>
          <p className="text-secondary-foreground/70 text-sm mt-2">
            {SCHOOL.address} · Tel: {settings.schoolPhone}
          </p>
        </div>
        <Link to="/status" className="w-full max-w-xl">
          <Button
            size="lg"
            className="w-full gap-2 text-base font-bold shadow-lg bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Search className="w-5 h-5" />
            Check Application Status
          </Button>
        </Link>
        <div className="bg-primary/15 border border-primary/30 rounded-lg p-4 mt-2 max-w-xl w-full">
          <p className="text-sm font-medium text-primary">
            📅 Applications must be submitted by <strong>{format(settings.applicationDeadline, "d MMMM yyyy 'at' h:mm a")}</strong>.
          </p>
          <p className="text-sm text-secondary-foreground/70 mt-1">
            Feedback will be sent via SMS/Email from <strong>1 August 2026</strong>.
          </p>
          <p className="text-sm text-secondary-foreground/70 mt-1">
            School Fees: <strong>{settings.schoolFees}</strong> · Hostel Fees: <strong>{settings.hostelFees}</strong>
          </p>
        </div>
      </div>
    </header>
  );
};

export default AdmissionHeader;
