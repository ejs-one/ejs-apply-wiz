import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, LogOut } from "lucide-react";

interface InactivityWarningProps {
  open: boolean;
  secondsLeft: number;
  onStayLoggedIn: () => void;
}

const InactivityWarning = ({ open, secondsLeft, onStayLoggedIn }: InactivityWarningProps) => {
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const display = `${minutes}:${seconds.toString().padStart(2, "0")}`;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onStayLoggedIn(); }}>
      <DialogContent className="max-w-sm" onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-500" />
            Session Timeout Warning
          </DialogTitle>
          <DialogDescription>
            You will be logged out due to inactivity in{" "}
            <span className="font-bold text-foreground">{display}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 pt-2">
          <Button onClick={onStayLoggedIn} className="w-full h-11">
            Stay Logged In
          </Button>
          <Button variant="outline" onClick={async () => { window.location.href = "/admin/login"; }} className="w-full h-11 gap-2">
            <LogOut className="w-4 h-4" /> Log Out Now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default InactivityWarning;
