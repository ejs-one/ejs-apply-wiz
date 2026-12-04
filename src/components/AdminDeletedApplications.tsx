import { useState } from "react";
import { useApplications } from "@/context/ApplicationContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Trash2, RotateCcw, Loader2, Eye, ArrowLeft, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import ApplicationDetail from "@/components/ApplicationDetail";

const AdminDeletedApplications = () => {
  const { deletedApplications, restoreApplication, permanentDeleteApplication } = useApplications();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const handleRestore = async (id: string) => {
    setBusyId(id);
    const ok = await restoreApplication(id);
    if (ok) {
      toast.success("Application restored.");
      if (reviewId === id) setReviewId(null);
    }
    setBusyId(null);
  };

  const handlePermanentDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete);
    const ok = await permanentDeleteApplication(confirmDelete);
    if (ok && reviewId === confirmDelete) setReviewId(null);
    setConfirmDelete(null);
    setBusyId(null);
  };

  const reviewedApp = reviewId ? deletedApplications.find((a) => a.id === reviewId) : null;

  if (reviewedApp) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Button variant="ghost" size="sm" className="gap-2" onClick={() => setReviewId(null)}>
            <ArrowLeft className="w-4 h-4" /> Back to Deleted List
          </Button>
          <h2 className="text-xl font-bold">Review Deleted Application</h2>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 ml-auto"
            disabled={busyId === reviewedApp.id}
            onClick={() => handleRestore(reviewedApp.id)}
          >
            {busyId === reviewedApp.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
            Restore
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-destructive border-destructive/30 hover:bg-destructive/10"
            disabled={busyId === reviewedApp.id}
            onClick={() => setConfirmDelete(reviewedApp.id)}
          >
            <Trash2 className="w-4 h-4" /> Delete
          </Button>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Verification checkpoints can be updated and the application verified, approved, or rejected while deleted.
        </p>
        <ApplicationDetail application={reviewedApp} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Trash2 className="w-5 h-5 text-destructive" />
        <h2 className="text-xl font-bold">Deleted Applications</h2>
        <Badge variant="secondary" className="ml-2">{deletedApplications.length}</Badge>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Deleted applications are kept here for record-keeping. They can be reviewed, verified, and restored.
      </p>

      {deletedApplications.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Trash2 className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No deleted applications.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {deletedApplications.map((app) => (
            <div
              key={app.id}
              className="bg-card border border-border rounded-lg p-4 flex items-center gap-4 opacity-90"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <p className="font-semibold break-words">{app.learner.fullName || "Unnamed"}</p>
                <div className="text-sm text-muted-foreground flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1 sm:gap-y-0">
                  <span className="font-mono font-bold text-primary break-all">{app.referenceNumber}</span>
                  <span className="hidden sm:inline">·</span>
                  <span>ID: {app.learner.idNumber || "N/A"}</span>
                  <span className="hidden sm:inline">·</span>
                  <span>Deleted {app.deletedAt ? new Date(app.deletedAt).toLocaleString() : "—"}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-[50%] sm:max-w-none">
                <Badge variant="outline">
                  {app.applicationType === "reapplication" ? "Re-Application" : "New Application"}
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setReviewId(app.id)}
                >
                  <Eye className="w-4 h-4" /> Review
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={busyId === app.id}
                  onClick={() => handleRestore(app.id)}
                >
                  {busyId === app.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                  Restore
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                  disabled={busyId === app.id}
                  onClick={() => setConfirmDelete(app.id)}
                >
                  <Trash2 className="w-4 h-4" /> Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!confirmDelete} onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-destructive" /> Permanent Delete
            </DialogTitle>
            <DialogDescription>
              This will <strong>permanently remove</strong> this application and all its uploaded files from the database.
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handlePermanentDelete}
              disabled={!!busyId}
              className="gap-2"
            >
              {busyId === confirmDelete ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Permanently Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminDeletedApplications;
