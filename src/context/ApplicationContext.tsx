import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { Sibling } from "@/components/steps/SiblingHistory";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface ApplicationData {
  id: string;
  referenceNumber: string;
  submittedAt: string;
  status: "standard" | "flagged" | "verified" | "approved" | "rejected";
  applicationType: "new" | "reapplication" | "late" | "referred";
  flagReasons: string[];
  resolveNote?: string;
  resolvedAt?: string;
  decisionNote?: string;
  verificationChecklist: {
    datesVerified: boolean;
    authenticityVerified: boolean;
    feesAcknowledged: boolean;
  };
  learner: Record<string, string>;
  siblings: Sibling[];
  parent1: Record<string, string>;
  parent2: Record<string, string>;
  referral?: Record<string, string>;
  fileNames: Record<string, string>;
  fileUrls: Record<string, string>;
  filePaths: Record<string, string>;
  declaration: boolean;
  deletedAt?: string;
  resubmissionCount: number;
}

interface SubmitPayload {
  learner: Record<string, string>;
  siblings: Sibling[];
  parent1: Record<string, string>;
  parent2: Record<string, string>;
  files: Record<string, File | null>;
  declaration: boolean;
  applicationType?: "new" | "reapplication" | "late" | "referred";
  existingFilePaths?: Record<string, string>;
}

interface ApplicationContextType {
  applications: ApplicationData[];
  deletedApplications: ApplicationData[];
  loading: boolean;
  addApplication: (payload: SubmitPayload) => Promise<{ referenceNumber: string } | null>;
  continueApplication: (appId: string, payload: SubmitPayload) => Promise<{ referenceNumber: string } | null>;
  resolveFlag: (id: string, note: string) => Promise<void>;
  updateVerification: (id: string, field: keyof ApplicationData["verificationChecklist"], value: boolean) => Promise<void>;
  approveApplication: (id: string, note: string) => Promise<void>;
  rejectApplication: (id: string, note: string) => Promise<void>;
  batchApproveApplications: (ids: string[], note: string, sendSms?: boolean) => Promise<number>;
  deleteApplication: (id: string) => Promise<boolean>;
  restoreApplication: (id: string) => Promise<boolean>;
  permanentDeleteApplication: (id: string) => Promise<boolean>;
  refreshApplications: () => Promise<void>;
  loadFileUrls: (app: ApplicationData) => Promise<Record<string, string>>;
}

const ApplicationContext = createContext<ApplicationContextType | null>(null);

export const useApplications = () => {
  const ctx = useContext(ApplicationContext);
  if (!ctx) throw new Error("useApplications must be used within ApplicationProvider");
  return ctx;
};

function siftApplication(learner: Record<string, string>): { status: "standard" | "flagged"; reasons: string[] } {
  const reasons: string[] = [];
  if (learner.previousLanguage && learner.previousLanguage !== "english_home") {
    reasons.push("Previous language is not English Home Language");
  }
  if (learner.afrikaansRequested === "yes") {
    reasons.push("Afrikaans FAL requested (not offered)");
  }
  return { status: reasons.length > 0 ? "flagged" : "standard", reasons };
}

async function dbRowToApp(row: any): Promise<ApplicationData> {
  const learner = (row.learner || {}) as Record<string, string>;
  const filePaths = (row.file_paths || {}) as Record<string, string>;

  // Only extract file names (no signed URL generation — those are created on-demand in ApplicationDetail)
  const fileNames: Record<string, string> = {};
  for (const [key, path] of Object.entries(filePaths)) {
    if (path) {
      fileNames[key] = path.split("/").pop() || path;
    }
  }

  return {
    id: row.id,
    referenceNumber: row.reference_number || "",
    submittedAt: row.submitted_at,
    status: row.status,
    applicationType: (row.application_type as ApplicationData["applicationType"]) || "new",
    flagReasons: row.flag_reasons || [],
    resolveNote: row.resolve_note || undefined,
    resolvedAt: row.resolved_at || undefined,
    decisionNote: row.decision_note || undefined,
    verificationChecklist: (row.verification_checklist || {
      datesVerified: false,
      authenticityVerified: false,
      feesAcknowledged: false,
    }) as ApplicationData["verificationChecklist"],
    learner,
    siblings: (row.siblings || []) as Sibling[],
    parent1: (row.parent1 || {}) as Record<string, string>,
    parent2: (row.parent2 || {}) as Record<string, string>,
    referral: (row.referral || undefined) as ApplicationData["referral"],
    fileNames,
    fileUrls: {} as Record<string, string>,
    filePaths,
    declaration: row.declaration,
    deletedAt: row.deleted_at || undefined,
    resubmissionCount: row.resubmission_count || 0,
  };
}

async function sendSmsNotification(applicationId: string, type: string) {
  try {
    const { data, error } = await supabase.functions.invoke("send-sms", {
      body: { type, applicationId },
    });
    if (error) {
      console.error("SMS send error:", error);
      toast.error("Application saved but SMS notification failed.");
    } else {
      console.log("SMS sent:", data);
    }
    return data;
  } catch (e) {
    console.error("SMS invoke error:", e);
  }
}

export const ApplicationProvider = ({ children }: { children: React.ReactNode }) => {
  const [applications, setApplications] = useState<ApplicationData[]>([]);
  const [deletedApplications, setDeletedApplications] = useState<ApplicationData[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshApplications = useCallback(async () => {
    const { data, error } = await supabase
      .from("applications")
      .select("*")
      .order("submitted_at", { ascending: false });

    if (error) {
      console.error("Failed to load applications:", error);
      return;
    }
    const apps = await Promise.all((data || []).map(dbRowToApp));
    setApplications(apps.filter((a) => !a.deletedAt));
    setDeletedApplications(apps.filter((a) => a.deletedAt));
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshApplications();
  }, [refreshApplications]);

  const addApplication = useCallback(
    async (payload: SubmitPayload): Promise<{ referenceNumber: string } | null> => {
      const { status, reasons } = siftApplication(payload.learner);
      const appId = crypto.randomUUID();

      // Upload files (handle both new files and files previously uploaded during draft)
      const filePaths: Record<string, string> = {};
      for (const [key, file] of Object.entries(payload.files)) {
        if (file) {
          const existingPath = payload.existingFilePaths?.[key];
          if (existingPath) {
            // File was previously uploaded during draft — copy to final app path
            const ext = (existingPath.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
            const newPath = `${appId}/${key}.${ext}`;
            try {
              const { data: { signedUrl } } = await supabase.storage
                .from("documents")
                .createSignedUrl(existingPath, 60);
              if (signedUrl) {
                const response = await fetch(signedUrl);
                const blob = await response.blob();
                const newFile = new File([blob], file.name, { type: file.type });
                const { error: copyError } = await supabase.storage
                  .from("documents")
                  .upload(newPath, newFile);
                if (!copyError) {
                  filePaths[key] = newPath;
                } else {
                  console.error(`Copy failed for ${key}, using draft path:`, copyError);
                  filePaths[key] = existingPath;
                }
              } else {
                filePaths[key] = existingPath;
              }
            } catch (e) {
              console.error(`Copy error for ${key}, using draft path:`, e);
              filePaths[key] = existingPath;
            }
          } else {
            // New file, upload directly to app path
            const ext = (file.name.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
            const storagePath = `${appId}/${key}.${ext}`;
            const { error: uploadError } = await supabase.storage
              .from("documents")
              .upload(storagePath, file);
            if (uploadError) {
              console.error(`Upload failed for ${key}:`, uploadError);
              toast.error(`Failed to upload ${key}: ${uploadError.message}`);
            } else {
              filePaths[key] = storagePath;
            }
          }
        }
      }

      // Insert without .select() since anonymous users can't read back due to RLS
      const { error } = await supabase.from("applications").insert({
        id: appId,
        learner: payload.learner as any,
        siblings: payload.siblings as any,
        parent1: payload.parent1 as any,
        parent2: payload.parent2 as any,
        file_paths: filePaths as any,
        declaration: payload.declaration,
        status,
        flag_reasons: reasons,
        application_type: (payload.applicationType || "new") as any,
      });

      if (error) {
        console.error("Insert failed:", error);
        toast.error("Failed to submit application.");
        return null;
      }

      // Fetch reference number using security definer RPC (bypasses RLS)
      const { data: refNumber } = await supabase.rpc("get_reference_number" as any, {
        _app_id: appId,
      });

      // Send SMS notification (don't await to avoid blocking)
      const submissionType = payload.applicationType === "reapplication"
        ? "reapp_submission"
        : payload.applicationType === "late"
          ? "late_submission"
          : "submission";
      sendSmsNotification(appId, submissionType as any);

      // Only refresh if user is authenticated (admin), otherwise skip
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        await refreshApplications();
      }
      return { referenceNumber: refNumber || "" };
    },
    [refreshApplications]
  );

  const continueApplication = useCallback(
    async (appId: string, payload: SubmitPayload): Promise<{ referenceNumber: string } | null> => {
      const { status, reasons } = siftApplication(payload.learner);

      // Upload new/replacement files
      const filePaths: Record<string, string> = { ...payload.existingFilePaths };
      for (const [key, file] of Object.entries(payload.files)) {
        if (file) {
          const existingPath = payload.existingFilePaths?.[key];
          if (existingPath && existingPath.startsWith(`${appId}/`)) {
            // File was already at the app path — keep it unless replaced
            if (file.name !== existingPath.split("/").pop()) {
              // Replace with a new file upload (timestamp to avoid conflict)
              const ext = (file.name.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
              const storagePath = `${appId}/${key}_${Date.now()}.${ext}`;
              const { error: uploadError } = await supabase.storage
                .from("documents")
                .upload(storagePath, file);
              if (uploadError) {
                console.error(`Upload failed for ${key}:`, uploadError);
                toast.error(`Failed to upload ${key}: ${uploadError.message}`);
              } else {
                filePaths[key] = storagePath;
              }
            }
          } else {
            // New file upload
            const ext = (file.name.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
            const storagePath = `${appId}/${key}_${Date.now()}.${ext}`;
            const { error: uploadError } = await supabase.storage
              .from("documents")
              .upload(storagePath, file);
            if (uploadError) {
              console.error(`Upload failed for ${key}:`, uploadError);
              toast.error(`Failed to upload ${key}: ${uploadError.message}`);
            } else {
              filePaths[key] = storagePath;
            }
          }
        }
      }

      // Update the existing application via security-definer RPC
      const { data, error } = await supabase.rpc("update_application_submission" as any, {
        _app_id: appId,
        _learner: { ...payload.learner } as any,
        _siblings: payload.siblings as any,
        _parent1: payload.parent1 as any,
        _parent2: payload.parent2 as any,
        _file_paths: filePaths as any,
        _declaration: payload.declaration,
        _status: status,
        _flag_reasons: reasons,
      });

      if (error || (data as any)?.error) {
        console.error("Update failed:", error || (data as any)?.error);
        toast.error("Failed to update application.");
        return null;
      }

      // Send SMS notification
      const submissionType = payload.applicationType === "reapplication" ? "reapp_submission" : "submission";
      sendSmsNotification(appId, submissionType as any);

      // Only refresh if user is authenticated
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        await refreshApplications();
      }
      return { referenceNumber: (data as any)?.reference_number || "" };
    },
    [refreshApplications]
  );

  const resolveFlag = useCallback(
    async (id: string, note: string) => {
      const { error } = await supabase
        .from("applications")
        .update({
          status: "verified" as any,
          resolve_note: note,
          resolved_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (error) {
        toast.error("Failed to resolve flag.");
        return;
      }
      await refreshApplications();
    },
    [refreshApplications]
  );

  const approveApplication = useCallback(
    async (id: string, note: string) => {
      const app = applications.find((a) => a.id === id) ?? deletedApplications.find((a) => a.id === id);
      const isReferral = app?.applicationType === "referred";
      const smsType = isReferral ? "referral_accepted" : app?.applicationType === "reapplication" ? "reapp_approved" : "approved";
      const { error } = await supabase
        .from("applications")
        .update({
          status: "approved" as any,
          decision_note: note,
          ...(isReferral ? { application_type: "late" as any } : {}),
        })
        .eq("id", id);

      if (error) {
        toast.error("Failed to approve application.");
        return;
      }

      sendSmsNotification(id, smsType);
      if (isReferral) {
        toast.success("Referral accepted. The application now falls under Late Applications and an SMS with the late-app link was sent to the parent.");
      } else {
        toast.success("Application provisionally approved. SMS notification sent to parent.");
      }
      await refreshApplications();
    },
    [refreshApplications, applications, deletedApplications]
  );

  const rejectApplication = useCallback(
    async (id: string, note: string) => {
      const app = applications.find((a) => a.id === id) ?? deletedApplications.find((a) => a.id === id);
      const smsType = app?.applicationType === "reapplication" ? "reapp_rejected" : "rejected";
      const { error } = await supabase
        .from("applications")
        .update({
          status: "rejected" as any,
          decision_note: note,
        })
        .eq("id", id);

      if (error) {
        toast.error("Failed to reject application.");
        return;
      }

      sendSmsNotification(id, smsType);
      toast.success("Application rejected. SMS notification sent to parent.");
      await refreshApplications();
    },
    [refreshApplications, applications, deletedApplications]
  );

  const updateVerification = useCallback(
    async (id: string, field: keyof ApplicationData["verificationChecklist"], value: boolean) => {
      const app = applications.find((a) => a.id === id) ?? deletedApplications.find((a) => a.id === id);
      if (!app) return;
      const newChecklist = { ...app.verificationChecklist, [field]: value };

      const { error } = await supabase
        .from("applications")
        .update({ verification_checklist: newChecklist as any })
        .eq("id", id);

      if (error) {
        toast.error("Failed to update verification.");
        return;
      }
      setApplications((prev) =>
        prev.map((a) => (a.id === id ? { ...a, verificationChecklist: newChecklist } : a))
      );
      setDeletedApplications((prev) =>
        prev.map((a) => (a.id === id ? { ...a, verificationChecklist: newChecklist } : a))
      );
    },
    [applications, deletedApplications]
  );

  const batchApproveApplications = useCallback(
    async (ids: string[], note: string, sendSms: boolean = true): Promise<number> => {
      let successCount = 0;
      for (const id of ids) {
        const app = applications.find((a) => a.id === id);
        const isReferral = app?.applicationType === "referred";
        const smsType = isReferral ? "referral_accepted" : app?.applicationType === "reapplication" ? "reapp_approved" : "approved";
        const { error } = await supabase
          .from("applications")
          .update({
            status: "approved" as any,
            decision_note: note,
            ...(isReferral ? { application_type: "late" as any } : {}),
          })
          .eq("id", id);

        if (error) {
          console.error(`Failed to approve ${id}:`, error);
          continue;
        }
        if (sendSms) {
          sendSmsNotification(id, smsType);
        }
        successCount++;
      }
      await refreshApplications();
      return successCount;
    },
    [refreshApplications, applications]
  );

  const deleteApplication = useCallback(
    async (id: string): Promise<boolean> => {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("applications")
        .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null } as any)
        .eq("id", id);

      if (error) {
        console.error("Delete failed:", error);
        toast.error("Failed to delete application.");
        return false;
      }
      await refreshApplications();
      return true;
    },
    [refreshApplications]
  );

  const restoreApplication = useCallback(
    async (id: string): Promise<boolean> => {
      const { error } = await supabase
        .from("applications")
        .update({ deleted_at: null, deleted_by: null } as any)
        .eq("id", id);

      if (error) {
        console.error("Restore failed:", error);
        toast.error("Failed to restore application.");
        return false;
      }
      await refreshApplications();
      return true;
    },
    [refreshApplications]
  );

  const permanentDeleteApplication = useCallback(
    async (id: string): Promise<boolean> => {
      // Delete stored files first
      const app = deletedApplications.find((a) => a.id === id);
      if (app?.filePaths) {
        const paths = Object.values(app.filePaths).filter(Boolean) as string[];
        if (paths.length) {
          await supabase.storage.from("documents").remove(paths);
        }
      }

      const { error } = await supabase
        .from("applications")
        .delete()
        .eq("id", id);

      if (error) {
        console.error("Permanent delete failed:", error);
        toast.error("Failed to permanently delete application.");
        return false;
      }
      toast.success("Application permanently deleted.");
      await refreshApplications();
      return true;
    },
    [refreshApplications, deletedApplications]
  );

  const loadFileUrls = useCallback(async (app: ApplicationData): Promise<Record<string, string>> => {
    const urls: Record<string, string> = {};
    for (const [key, path] of Object.entries(app.filePaths || {})) {
      if (path) {
        const { data } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
        urls[key] = data?.signedUrl || "";
      }
    }
    return urls;
  }, []);

  return (
    <ApplicationContext.Provider
      value={{ applications, deletedApplications, loading, addApplication, continueApplication, resolveFlag, updateVerification, approveApplication, rejectApplication, batchApproveApplications, deleteApplication, restoreApplication, permanentDeleteApplication, refreshApplications, loadFileUrls }}
    >
      {children}
    </ApplicationContext.Provider>
  );
};
