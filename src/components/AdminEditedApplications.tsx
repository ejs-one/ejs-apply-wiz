import { useState } from "react";
import { useApplications, type ApplicationData } from "@/context/ApplicationContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Eye, ArrowLeft } from "lucide-react";
import ApplicationDetail from "@/components/ApplicationDetail";

const statusConfig: Record<string, { label: string; color: string }> = {
  standard: { label: "Standard", color: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  flagged: { label: "Flagged", color: "bg-amber-100 text-amber-800 border-amber-200" },
  verified: { label: "Verified", color: "bg-blue-100 text-blue-800 border-blue-200" },
  approved: { label: "Approved", color: "bg-green-100 text-green-800 border-green-200" },
  rejected: { label: "Rejected", color: "bg-red-100 text-red-800 border-red-200" },
};

const AdminEditedApplications = () => {
  const { applications } = useApplications();
  const [reviewId, setReviewId] = useState<string | null>(null);

  const editedApps = applications.filter((a) => (a.resubmissionCount ?? 0) > 0);
  const reviewedApp = reviewId ? editedApps.find((a) => a.id === reviewId) : null;

  if (reviewedApp) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Button variant="ghost" size="sm" className="gap-2" onClick={() => setReviewId(null)}>
            <ArrowLeft className="w-4 h-4" /> Back to Edited List
          </Button>
          <h2 className="text-xl font-bold">Review Edited Application</h2>
        </div>
        <ApplicationDetail application={reviewedApp} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <RefreshCw className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-bold">Edited Applications</h2>
        <Badge variant="secondary" className="ml-2">{editedApps.length}</Badge>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Applications that were rejected and then resubmitted by the parent after editing their documents. These are back
        under review and may need to be re-verified.
      </p>

      {editedApps.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <RefreshCw className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No edited applications.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {editedApps.map((app) => {
            const cfg = statusConfig[app.status] || statusConfig.standard;
            return (
              <div
                key={app.id}
                className="bg-card border border-border rounded-lg p-4 flex items-center gap-4"
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-semibold break-words">{app.learner.fullName || "Unnamed"}</p>
                  <div className="text-sm text-muted-foreground flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1 sm:gap-y-0">
                    <span className="font-mono font-bold text-primary break-all">{app.referenceNumber}</span>
                    <span className="hidden sm:inline">·</span>
                    <span>ID: {app.learner.idNumber || "N/A"}</span>
                    <span className="hidden sm:inline">·</span>
                    <span>Resubmitted {new Date(app.submittedAt).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 max-w-[50%] sm:max-w-none">
                  <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 border gap-1">
                    <RefreshCw className="w-3 h-3" />
                    Edited {app.resubmissionCount}x
                  </Badge>
                  <Badge variant="outline">
                    {app.applicationType === "reapplication"
                      ? "Re-Application"
                      : app.applicationType === "late"
                        ? "Late Application"
                        : "New Application"}
                  </Badge>
                  <Badge className={`${cfg.color} border`}>{cfg.label}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setReviewId(app.id)}
                  >
                    <Eye className="w-4 h-4" /> Review
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AdminEditedApplications;
