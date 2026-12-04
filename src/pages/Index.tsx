import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

import AdmissionHeader from "@/components/AdmissionHeader";
import StepIndicator from "@/components/StepIndicator";
import LearnerDetails from "@/components/steps/LearnerDetails";
import SiblingHistory, { type Sibling } from "@/components/steps/SiblingHistory";
import ParentDetails from "@/components/steps/ParentDetails";
import DocumentUpload from "@/components/steps/DocumentUpload";
import ReapplicationLearnerDetails from "@/components/steps/ReapplicationLearnerDetails";
import ReapplicationDocuments from "@/components/steps/ReapplicationDocuments";
import DocumentUploadPortal from "@/components/DocumentUploadPortal";
import { useApplications } from "@/context/ApplicationContext";
import { useSettings } from "@/context/SettingsContext";
import { ArrowLeft, ArrowRight, Send, AlertCircle, CheckCircle2, Copy, Download, Cloud, Smartphone, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { exportApplicationPdf } from "@/lib/exportPdf";
import { processDocument } from "@/lib/processDocument";
import { APP_VERSION } from "@/lib/version";
import type { ApplicationData } from "@/context/ApplicationContext";
import { SCHOOL } from "@/lib/school.config";

const emptyParent = { title: "", fullName: "", employer: "", workPhone: "", cellPhone: "", email: "" };

const DRAFT_ID_KEY = "sunnydale.draft.id";
const DRAFT_TOKEN_KEY = "sunnydale.draft.token";

const NEW_STEPS = ["Learner Details", "Sibling History", "Parent/Guardian", "Documents"];
const REAPP_STEPS = ["Learner Details", "Parent/Guardian", "Documents"];

type Mode = "new" | "reapplication" | "late";

const Index = () => {
  const { addApplication, continueApplication } = useApplications();
  const { settings, isNewClosed, isReappClosed, isLateClosed } = useSettings();
  const [searchParams] = useSearchParams();
  const modeParam = searchParams.get("mode");
  const initialMode: Mode = modeParam === "reapplication" ? "reapplication" : modeParam === "late" ? "late" : "new";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [reappVerified, setReappVerified] = useState(false);
  const [hasOutstandingFees, setHasOutstandingFees] = useState(false);
  const [step, setStep] = useState(1);
  const [learner, setLearner] = useState<Record<string, string>>({});
  const [siblings, setSiblings] = useState<Sibling[]>([]);
  const [parent1, setParent1] = useState({ ...emptyParent });
  const [parent2, setParent2] = useState({ ...emptyParent });
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [uploadedFilePaths, setUploadedFilePaths] = useState<Record<string, string>>({});
  const [existingFileNames, setExistingFileNames] = useState<Record<string, string>>({});
  const [declaration, setDeclaration] = useState(false);
  const [signature, setSignature] = useState("");
  const [signatureMode, setSignatureMode] = useState<"typed" | "drawn">("typed");
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<ApplicationData | null>(null);
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<Record<string, any> | null>(null);
  const [continuePhone, setContinuePhone] = useState("");
  const [existingApplicationId, setExistingApplicationId] = useState<string | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const draftIdRef = useRef<string | null>(null);
  const draftTokenRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duplicateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const steps = mode === "reapplication" ? REAPP_STEPS : NEW_STEPS;
  const totalSteps = steps.length;
  const currentIsClosed = mode === "reapplication" ? isReappClosed : mode === "late" ? isLateClosed : isNewClosed;
  const closedLabel = mode === "reapplication" ? "Re-Applications Closed" : mode === "late" ? "Late Applications Closed" : "Applications Closed";
  const closedDeadline = mode === "reapplication" ? settings.reapplicationDeadline : mode === "late" ? settings.lateApplicationDeadline : settings.applicationDeadline;

  const updateLearner = (field: string, value: string) => {
    setLearner(prev => ({ ...prev, [field]: value }));
    if (field === "idNumber") {
      setDuplicateInfo(null);
      setContinuePhone("");
      if (duplicateTimerRef.current) clearTimeout(duplicateTimerRef.current);
      if (value.trim().length >= 6) {
        duplicateTimerRef.current = setTimeout(async () => {
          try {
            const { data } = await supabase.rpc("check_duplicate_application" as any, {
              _id_number: value.trim(),
            });
            if (data) {
              const d = data as any;
              if (d.exists) setDuplicateInfo(d);
            }
          } catch { /* ignore */ }
        }, 800);
      }
    }
  };

  const updateParent1 = (field: string, value: string) => setParent1(prev => ({ ...prev, [field]: value }));
  const updateParent2 = (field: string, value: string) => setParent2(prev => ({ ...prev, [field]: value }));

  const updateFile = async (key: string, file: File | null) => {
    if (!file) {
      setFiles(prev => ({ ...prev, [key]: null }));
      setUploadedFilePaths(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    let processed = file;
    try {
      const result = await processDocument(file);
      if (result.compressed) {
        toast.info(`Document ${key} was compressed to keep file sizes small.`);
      }
      processed = result.file;
    } catch (e: any) {
      toast.error(e?.message || "This file could not be processed. Please upload a PDF.");
      return;
    }

    setFiles(prev => ({ ...prev, [key]: processed }));
    const draftId = draftIdRef.current;
    if (!draftId) return;
    const ext = (processed.name.split(".").pop() || "dat").replace(/[^A-Za-z0-9]/g, "");
    const storagePath = `drafts/${draftId}/${key}-${Date.now()}.${ext}`;
    supabase.storage.from("documents").upload(storagePath, processed)
      .then(({ error }) => {
        if (error) { console.warn("Draft file upload failed:", error); return; }
        setUploadedFilePaths(prev => ({ ...prev, [key]: storagePath }));
      });
  };

  const onContinueExisting = async () => {
    const idNumber = (duplicateInfo?.idNumber as string) || learner.idNumber;
    if (!idNumber) return;
    const phone = continuePhone.trim();
    if (!phone) {
      toast.error("Please enter the cell phone number the school has on file for this application.");
      return;
    }
    setLoadingExisting(true);
    try {
      const { data, error } = await supabase.rpc("get_application_by_id_number" as any, {
        _id_number: idNumber.trim(),
        _phone: phone,
      });
      if (error) {
        console.error("Existing application lookup failed:", error);
        toast.error("Could not load existing application.");
        return;
      }
      const loaded = data as { found?: boolean; verify_failed?: boolean } | null;
      if (!loaded || loaded.found !== true) {
        if (loaded?.verify_failed) {
          toast.error(
            "That cell phone number does not match the number on file for this application. Please check the number, or contact the school office."
          );
        } else {
          toast.error("Could not load existing application.");
        }
        return;
      }
      const app = (data as any) as Record<string, any>;
      if (app.status === "rejected" && app.doc_complete !== true) {
        toast.error("This application was rejected and is missing required documents, so it cannot be edited. Please contact the school.");
        return;
      }
      const appLearner = (app.learner || {}) as Record<string, string>;
      const appSiblings = (app.siblings || []) as Sibling[];
      const appParent1 = (app.parent1 || {}) as Record<string, string>;
      const appParent2 = (app.parent2 || {}) as Record<string, string>;
      const appFilePaths = (app.file_paths || {}) as Record<string, string>;
      const sig = appLearner.signature || "";
      const sigMode = (appLearner.signatureMode as "typed" | "drawn") || "typed";

      setLearner(appLearner);
      setSiblings(appSiblings);
      setParent1({ ...emptyParent, ...appParent1 });
      setParent2({ ...emptyParent, ...appParent2 });
      setUploadedFilePaths(appFilePaths);
      setExistingFileNames(
        Object.fromEntries(
          Object.entries(appFilePaths).map(([k, p]) => [k, p.split("/").pop() || p])
        )
      );
      setDeclaration(!!app.declaration);
      setSignature(sig);
      setSignatureMode(sigMode);
      setExistingApplicationId(app.id);
      setStep(1);
      setDuplicateInfo(null);
      toast.success("Loaded existing application. Review and update as needed.");
    } catch (e) {
      console.error("Failed to load existing application:", e);
      toast.error("Failed to load existing application.");
    } finally {
      setLoadingExisting(false);
    }
  };

  // ---------- Cloud draft: load once on mount ----------
  useEffect(() => {
    (async () => {
      let existingId = typeof window !== "undefined" ? localStorage.getItem(DRAFT_ID_KEY) : null;
      let existingToken = typeof window !== "undefined" ? localStorage.getItem(DRAFT_TOKEN_KEY) : null;
      if (!existingId || !existingToken) {
        existingId = crypto.randomUUID();
        existingToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
        localStorage.setItem(DRAFT_ID_KEY, existingId);
        localStorage.setItem(DRAFT_TOKEN_KEY, existingToken);
      }
      draftIdRef.current = existingId;
      draftTokenRef.current = existingToken;
      try {
        const { data: draft, error } = await supabase.rpc("load_application_draft" as any, {
          _id: existingId,
          _token: existingToken,
        });
        if (error) throw error;
        const data = draft as { mode?: string; payload?: any } | null;
        if (data && data.payload) {
          const p = data.payload as any;
          if (!searchParams.get("mode") && (data.mode === "reapplication" || data.mode === "new" || data.mode === "late")) setMode(data.mode as Mode);
          if (p.learner) setLearner(p.learner);
          if (p.siblings) setSiblings(p.siblings);
          if (p.parent1) setParent1({ ...emptyParent, ...p.parent1 });
          if (p.parent2) setParent2({ ...emptyParent, ...p.parent2 });
          if (p.declaration != null) setDeclaration(!!p.declaration);
          if (p.signature) setSignature(p.signature);
          if (p.signatureMode) setSignatureMode(p.signatureMode);
          if (p.reappVerified) setReappVerified(!!p.reappVerified);
          if (p.hasOutstandingFees != null) setHasOutstandingFees(!!p.hasOutstandingFees);
          if (typeof p.step === "number") setStep(Math.min(p.step, 4));
          if (p.uploadedFilePaths) setUploadedFilePaths(p.uploadedFilePaths as Record<string, string>);
          if (p.existingApplicationId) setExistingApplicationId(p.existingApplicationId);
          toast.success("We restored your saved progress.", { duration: 2500 });
        }
      } catch (e) {
        console.warn("Draft load failed", e);
      } finally {
        setDraftLoaded(true);
      }
    })();
  }, []);

  // ---------- Cloud draft: debounced auto-save on any change ----------
  useEffect(() => {
    if (!draftLoaded || submittedRef) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setDraftStatus("saving");
    saveTimerRef.current = setTimeout(async () => {
      try {
        let id = draftIdRef.current;
        let token = draftTokenRef.current;
        const payload = { learner, siblings, parent1, parent2, declaration, signature, signatureMode, reappVerified, hasOutstandingFees, step, uploadedFilePaths, existingApplicationId };
        if (!id || !token) {
          id = crypto.randomUUID();
          token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
          draftIdRef.current = id;
          draftTokenRef.current = token;
          localStorage.setItem(DRAFT_ID_KEY, id);
          localStorage.setItem(DRAFT_TOKEN_KEY, token);
        }
        const { data: saved, error } = await supabase.rpc("save_application_draft" as any, {
          _id: id,
          _token: token,
          _mode: mode,
          _payload: payload as any,
        });
        if (error) throw error;
        if ((saved as any)?.error) throw new Error((saved as any).error);
        setDraftStatus("saved");
      } catch (e) {
        console.warn("Draft save failed", e);
        setDraftStatus("error");
      }
    }, 1200);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [learner, siblings, parent1, parent2, declaration, signature, signatureMode, reappVerified, hasOutstandingFees, step, mode, draftLoaded, submittedRef, uploadedFilePaths, existingApplicationId]);

  const clearCloudDraft = async () => {
    const id = draftIdRef.current;
    const token = draftTokenRef.current;
    if (!id || !token) return;
    try { await supabase.rpc("delete_application_draft" as any, { _id: id, _token: token }); } catch { /* ignore */ }
    localStorage.removeItem(DRAFT_ID_KEY);
    localStorage.removeItem(DRAFT_TOKEN_KEY);
    draftIdRef.current = null;
    draftTokenRef.current = null;
  };

  const next = () => {
    if (step === 1) {
      if (mode === "reapplication") {
        if (!reappVerified) {
          toast.error("Please verify the learner's enrolment (ID number + surname).");
          return;
        }
        if (hasOutstandingFees) {
          toast.error("Cannot proceed — outstanding school fees must be settled first.");
          return;
        }
        if (!learner.firstName || !learner.dob || !learner.gender || !learner.gradeApplyingFor || !learner.boardingStatus) {
          toast.error("Please fill in all required learner fields.");
          return;
        }
      } else {
        if (!learner.fullName || !learner.dob || !learner.gender || !learner.idNumber) {
          toast.error("Please fill in all required learner fields.");
          return;
        }
      }
    }
    const parentStep = mode === "reapplication" ? 2 : 3;
    if (step === parentStep) {
      const hasParent1 = Boolean(parent1.fullName.trim() && parent1.cellPhone.trim() && parent1.email.trim());
      const hasParent2 = Boolean(parent2.fullName.trim() && parent2.cellPhone.trim() && parent2.email.trim());

      if (!hasParent1 && !hasParent2) {
        toast.error("Please fill in the required fields for at least one parent/guardian.");
        return;
      }
    }
    setStep(s => Math.min(s + 1, totalSteps));
  };

  const prev = () => setStep(s => Math.max(s - 1, 1));

  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (mode === "late") {
      if (!files.term2Report && !uploadedFilePaths.term2Report) {
        toast.error("Please upload the learner's latest school report.");
        return;
      }
    }
    if (mode === "reapplication") {
      if (!files.proofOfPayment && !uploadedFilePaths.proofOfPayment) {
        toast.error(`Please upload proof of payment of the ${SCHOOL.depositAmount} re-registration deposit.`);
        return;
      }
    }
    if (!declaration) {
      toast.error("Please accept the declaration before submitting.");
      return;
    }
    if (!signature.trim()) {
      toast.error("Please provide your signature before submitting.");
      return;
    }

    if (learner.idNumber && !existingApplicationId) {
      try {
        const { data: dup } = await supabase.rpc("check_duplicate_application" as any, {
          _id_number: learner.idNumber.trim(),
        });
        if (dup && (dup as any).exists) {
          const d = dup as any;
          if (d.status !== "rejected") {
            toast.error(
              `An application for this learner already exists (Ref: ${d.reference_number}, Status: ${d.status}). Only one application per learner is allowed. Please contact the school office if you need to update your existing application.`
            );
            return;
          }
        }
      } catch { /* ignore */ }
    }

    setSubmitting(true);
    try {
      const submission = {
        learner: { ...learner, signature, signatureMode },
        siblings,
        parent1,
        parent2,
        files,
        declaration,
        applicationType: mode,
        existingFilePaths: uploadedFilePaths,
      };

      const result = existingApplicationId
        ? await continueApplication(existingApplicationId, submission)
        : await addApplication(submission);

      if (result) {
        setSubmittedRef(result.referenceNumber);
        setSubmittedApp({
          id: existingApplicationId || crypto.randomUUID(),
          referenceNumber: result.referenceNumber,
          submittedAt: new Date().toISOString(),
          status: "standard",
          applicationType: mode,
          flagReasons: [],
          verificationChecklist: { datesVerified: false, authenticityVerified: false, feesAcknowledged: false },
          learner: { ...learner, signature, signatureMode },
          siblings,
          parent1,
          parent2,
          fileNames: Object.fromEntries(Object.entries(files).filter(([, f]) => f).map(([k, f]) => [k, (f as File).name])),
          fileUrls: {},
          declaration,
        });
        await clearCloudDraft();
        toast.success("Application submitted successfully!");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewApplication = () => {
    setSubmittedRef(null);
    setSubmittedApp(null);
    setStep(1);
    setLearner({});
    setSiblings([]);
    setParent1({ ...emptyParent });
    setParent2({ ...emptyParent });
    setFiles({});
    setUploadedFilePaths({});
    setExistingFileNames({});
    setDeclaration(false);
    setSignature("");
    setSignatureMode("typed");
    setReappVerified(false);
    setDuplicateInfo(null);
    setExistingApplicationId(null);
  };

  const copyRef = () => {
    if (submittedRef) {
      navigator.clipboard.writeText(submittedRef);
      toast.success("Reference number copied!");
    }
  };

  const downloadPdf = () => {
    if (!submittedApp) return;
    try { exportApplicationPdf(submittedApp); }
    catch (e) { console.error(e); toast.error("Could not generate PDF."); }
  };

  // Success screen after submission
  if (submittedRef) {
    return (
      <div className="min-h-screen bg-background">
        <AdmissionHeader />
        <main className="container max-w-4xl mx-auto px-4 py-12">
          <div className="bg-card border border-border rounded-xl shadow-sm p-8 md:p-12 text-center space-y-6">
            <div className="mx-auto w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">
              {existingApplicationId ? "Application Updated Successfully!" : "Application Submitted Successfully!"}
            </h2>
            <p className="text-muted-foreground">
              {existingApplicationId
                ? "Your existing application has been updated. An SMS confirmation has been sent."
                : "Your application has been received. An SMS with your reference number has been sent to the parent/guardian's cellphone."}
            </p>

            <div className="bg-primary/5 border-2 border-primary/20 rounded-xl p-6 space-y-2">
              <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Your Reference Number</p>
              <div className="flex items-center justify-center gap-3">
                <span className="text-3xl md:text-4xl font-bold text-primary tracking-widest">{submittedRef}</span>
                <Button variant="ghost" size="sm" onClick={copyRef} className="gap-1">
                  <Copy className="w-4 h-4" /> Copy
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Please save this number. You will need it for all future enquiries about this application.
              </p>
            </div>

            <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-5 space-y-3 text-left">
              <div className="flex items-start gap-3">
                <Smartphone className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-amber-900">Save a copy on your phone</p>
                  <p className="text-sm text-amber-800 mt-1">
                    We strongly recommend downloading your completed form now. If you're ever asked to produce it at the school, you'll have it on hand.
                  </p>
                </div>
              </div>
              <Button onClick={downloadPdf} className="w-full gap-2 bg-amber-600 hover:bg-amber-700 text-white">
                <Download className="w-4 h-4" /> Download my form (PDF)
              </Button>
            </div>

            <div className="bg-secondary/50 rounded-lg p-4 text-sm text-muted-foreground space-y-1">
              <p>📋 Feedback will be communicated from <strong>1 August 2026</strong>.</p>
              <p>📞 For enquiries, call <strong>{settings.schoolPhone}</strong> and quote your reference number.</p>
              <p>🔍 You can check your application status anytime at{" "}
                <Link to="/status" className="text-primary underline font-medium">Status Lookup</Link>.
              </p>
            </div>

            <Button onClick={handleNewApplication} className="gap-2 mt-4">
              Submit Another Application
            </Button>
          </div>
          <footer className="text-center text-xs text-muted-foreground py-6">
            <p>© 2026 {SCHOOL.name}. All rights reserved.</p>
            <p className="mt-1">v{APP_VERSION}</p>
          </footer>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdmissionHeader />

      {/* Provisional Disclaimer */}
      <div className="bg-secondary border-b-2 border-primary">
        <div className="container max-w-4xl mx-auto px-4 py-4">
          <p className="text-center font-bold text-primary text-base md:text-lg">
            ⚠ This is a Provisional Application. Successful applicants will receive a hardcopy final form.
          </p>
        </div>
      </div>

      <main className="container max-w-4xl mx-auto px-4 py-6">
        {currentIsClosed ? (
          <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-8 text-center space-y-3">
            <AlertCircle className="w-12 h-12 mx-auto text-destructive" />
            <h2 className="text-xl font-bold text-destructive">{closedLabel}</h2>
            <p className="text-muted-foreground">
              {mode === "reapplication" ? "Re-application" : mode === "late" ? "Late application" : "Application"} intake is currently closed
              {` (deadline: ${format(closedDeadline, "d MMMM yyyy")}).`}
            </p>
            <p className="text-sm text-muted-foreground">
              For enquiries, contact the school at Tel: {settings.schoolPhone}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => setMode(mode === "reapplication" ? "new" : "reapplication")}
              >
                Switch to {mode === "reapplication" ? "New Application" : "Re-Application"}
              </Button>
              {!isLateClosed && mode !== "new" && (
                <Button onClick={() => { setMode("late"); setStep(1); }}>
                  Submit a Late Application
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6 bg-card border border-border rounded-xl p-4">
              <p className="text-sm font-medium text-foreground mb-3">Are you applying for a new learner, re-registering a currently enrolled learner, or submitting a late application?</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => { setMode("new"); setStep(1); }}
                  disabled={isNewClosed}
                  className={`p-4 rounded-lg border-2 text-left transition disabled:opacity-50 disabled:cursor-not-allowed ${mode === "new" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
                >
                  <p className="font-semibold text-foreground">New Application</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isNewClosed ? "Currently closed." : `For learners applying to ${SCHOOL.brandName} for the first time.`}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => { setMode("reapplication"); setStep(1); }}
                  disabled={isReappClosed}
                  className={`p-4 rounded-lg border-2 text-left transition disabled:opacity-50 disabled:cursor-not-allowed ${mode === "reapplication" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
                >
                  <p className="font-semibold text-foreground">Re-Application ({SCHOOL.academicYear})</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isReappClosed ? "Currently closed." : "For currently enrolled learners re-registering for the next year."}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => { setMode("late"); setStep(1); }}
                  className={`p-4 rounded-lg border-2 text-left transition ${mode === "late" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
                >
                  <p className="font-semibold text-foreground">Late Application</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    For learners applying after the deadline — waiting list, subject to space.
                  </p>
                </button>
              </div>
            </div>

            <div className="mb-6">
              <DocumentUploadPortal />
            </div>
            <StepIndicator currentStep={step} steps={steps} />
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground -mt-2 mb-4">
              <Cloud className="w-3.5 h-3.5" />
              {draftStatus === "saving" && <span>Saving your progress…</span>}
              {draftStatus === "saved" && <span>Progress saved — you can safely close this page and come back later on any device.</span>}
              {draftStatus === "error" && <span className="text-destructive">Could not save progress to the cloud.</span>}
              {draftStatus === "idle" && <span>Your progress will be auto-saved as you type.</span>}
            </div>
            <div className="bg-card border border-border rounded-xl shadow-sm p-6 md:p-8">
              {mode === "reapplication" ? (
                <>
                  {step === 1 && <ReapplicationLearnerDetails data={learner} onChange={updateLearner} verified={reappVerified} onVerifiedChange={setReappVerified} onFeeBlockedChange={setHasOutstandingFees} />}
                  {step === 2 && <ParentDetails parent1={parent1} parent2={parent2} onChangeParent1={updateParent1} onChangeParent2={updateParent2} />}
                  {step === 3 && <ReapplicationDocuments files={files} onFileChange={updateFile} declaration={declaration} onDeclarationChange={setDeclaration} signature={signature} onSignatureChange={setSignature} signatureMode={signatureMode} onSignatureModeChange={setSignatureMode} uploadedFiles={uploadedFilePaths} existingFileNames={existingFileNames} />}
                </>
              ) : (
                <>
                  {step === 1 && <LearnerDetails data={learner} onChange={updateLearner} duplicateInfo={duplicateInfo} onContinueExisting={onContinueExisting} loadingExisting={loadingExisting} verifyPhone={continuePhone} onVerifyPhoneChange={setContinuePhone} />}
                  {step === 2 && <SiblingHistory siblings={siblings} onChange={setSiblings} />}
                  {step === 3 && <ParentDetails parent1={parent1} parent2={parent2} onChangeParent1={updateParent1} onChangeParent2={updateParent2} />}
                  {step === 4 && <DocumentUpload files={files} onFileChange={updateFile} declaration={declaration} onDeclarationChange={setDeclaration} signature={signature} onSignatureChange={setSignature} signatureMode={signatureMode} onSignatureModeChange={setSignatureMode} uploadedFiles={uploadedFilePaths} existingFileNames={existingFileNames} onlyReport={mode === "late"} />}
                </>
              )}

              <div className="flex justify-between mt-8 pt-6 border-t border-border">
                <Button variant="outline" onClick={prev} disabled={step === 1} className="gap-2">
                  <ArrowLeft className="w-4 h-4" /> Previous
                </Button>
                {step < totalSteps ? (
                  <Button onClick={next} className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90">
                    Next <ArrowRight className="w-4 h-4" />
                  </Button>
                ) : (
                  <Button onClick={submit} disabled={submitting} className="gap-2 bg-secondary text-secondary-foreground hover:bg-secondary/90">
                    <Send className="w-4 h-4" /> {submitting ? (mode === "late" ? "Requesting..." : "Submitting...") : existingApplicationId ? "Update Application" : mode === "late" ? "Request Application" : "Submit Application"}
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
        <footer className="text-center text-xs text-muted-foreground py-6">
          <p>© 2026 {SCHOOL.name}. All rights reserved.</p>
          <p className="mt-1">v{APP_VERSION}</p>
        </footer>
      </main>
    </div>
  );
};

export default Index;
