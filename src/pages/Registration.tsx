import { useState, useEffect } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Send, CheckCircle2, Copy, Loader2, Search, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import StepIndicator from "@/components/StepIndicator";
import RegistrationLearnerDetails from "@/components/registration/RegistrationLearnerDetails";
import RegistrationMedicalSocial from "@/components/registration/RegistrationMedicalSocial";
import RegistrationParentDetails from "@/components/registration/RegistrationParentDetails";
import RegistrationReview from "@/components/registration/RegistrationReview";
import { createClient } from "@supabase/supabase-js";
import { SCHOOL } from "@/lib/school.config";

const STEPS = ["Learner Details", "Medical & Social", "Parent / Guardian", "Declaration"];

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

interface Sibling {
  name: string;
  grade: string;
  years: string;
}

export default function Registration() {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [loadingApp, setLoadingApp] = useState(false);
  const [prefillRef, setPrefillRef] = useState<string | null>(null);

  // Access gate: only approved applicants may fill the registration form
  const [accessVerified, setAccessVerified] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [gateInput, setGateInput] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Learner state
  const [learner, setLearner] = useState<Record<string, any>>({});
  // Medical/social state
  const [medical, setMedical] = useState<Record<string, any>>({});
  const [siblings, setSiblings] = useState<Sibling[]>([]);
  // Parent 1 + 2 state
  const [parent1, setParent1] = useState<Record<string, any>>({});
  const [parent2, setParent2] = useState<Record<string, any>>({});
  // Review state
  const [review, setReview] = useState<Record<string, any>>({});

  // ---------- Access gate: only approved applicants may fill this form ----------
  async function verifyAccess(refValue: string) {
    const ref = refValue.trim().toUpperCase();
    if (!ref) { toast.error("Please enter your reference number."); return; }

    setVerifying(true);
    setAccessDenied(false);
    setLoadingApp(true);
    setPrefillRef(ref);
    setGateInput(ref);

    try {
      // This SECURITY DEFINER function returns data ONLY for approved applications.
      const { data, error } = await supabase.rpc(
        "lookup_application_for_registration",
        { p_ref: ref }
      );

      if (error || !data) {
        setAccessVerified(false);
        setAccessDenied(true);
        return;
      }

      const app = data as any;
      const learnerData = app.learner || {};
      const p1 = app.parent1 || {};
      const p2 = app.parent2 || {};
      const sibs = app.siblings || [];

      // Pre-fill learner
      setLearner({
        learnerSurname: learnerData.learnerSurname || "",
        learnerFirstNames: learnerData.learnerFirstNames || "",
        learnerInitials: learnerData.learnerInitials || "",
        learnerSecondName: learnerData.learnerSecondName || "",
        learnerThirdName: learnerData.learnerThirdName || "",
        gradeAppliedFor: learnerData.gradeAppliedFor || "",
        learnerDobYear: learnerData.learnerDobYear || "",
        learnerDobMonth: learnerData.learnerDobMonth || "",
        learnerDobDay: learnerData.learnerDobDay || "",
        gender: learnerData.gender || "",
        learnerIdNumber: learnerData.learnerIdNumber || "",
        saCitizen: learnerData.saCitizen,
        countryOfOrigin: learnerData.countryOfOrigin || "",
        populationGroup: learnerData.populationGroup || "",
        learnerProvince: learnerData.learnerProvince || "",
        learnerAddress: learnerData.learnerAddress || "",
        learnerCitySuburb: learnerData.learnerCitySuburb || "",
        learnerPostalCode: learnerData.learnerPostalCode || "",
        homeTel: learnerData.homeTel || "",
        emergencyTel: learnerData.emergencyTel || "",
        learnerCellPhone: learnerData.learnerCellPhone || "",
        learnerEmail: learnerData.learnerEmail || "",
        emergencyContactName: learnerData.emergencyContactName || "",
        emergencyContactRelation: learnerData.emergencyContactRelation || "",
        homeLanguage: learnerData.homeLanguage || "",
        modeOfTransport: learnerData.modeOfTransport || "",
        learnerReligion: learnerData.learnerReligion || "",
        currentSchoolName: learnerData.currentSchoolName || "",
        currentSchoolAddress: learnerData.currentSchoolAddress || "",
        dayScholar: learnerData.dayScholar,
        boarder: learnerData.boarder,
      });

      // Pre-fill siblings
      if (Array.isArray(sibs)) {
        setSiblings(sibs.map((s: any) => ({
          name: s.name || "",
          grade: s.grade || "",
          years: s.years || "",
        })));
      }

      // Pre-fill parent 1
      setParent1({
        title: p1.title || "",
        firstNames: p1.firstNames || p1.first_names || "",
        surname: p1.surname || "",
        initials: p1.initials || "",
        secondName: p1.secondName || "",
        homeLanguage: p1.homeLanguage || "",
        race: p1.race || "",
        dobYear: p1.dobYear || "",
        dobMonth: p1.dobMonth || "",
        dobDay: p1.dobDay || "",
        idNumber: p1.idNumber || "",
        address: p1.address || "",
        citySuburb: p1.citySuburb || "",
        postalCode: p1.postalCode || "",
        province: p1.province || "",
        postalAddress: p1.postalAddress || "",
        occupation: p1.occupation || "",
        employer: p1.employer || "",
        religion: p1.religion || "",
        telHome: p1.telHome || "",
        telWork: p1.telWork || "",
        cellPhone: p1.cellPhone || "",
        email: p1.email || "",
        relationship: p1.relationship || "",
        maritalStatus: p1.maritalStatus || "",
        learnerLivesWith: p1.learnerLivesWith,
      });

      // Pre-fill parent 2
      setParent2({
        title: p2.title || "",
        firstNames: p2.firstNames || p2.first_names || "",
        surname: p2.surname || "",
        initials: p2.initials || "",
        secondName: p2.secondName || "",
        homeLanguage: p2.homeLanguage || "",
        race: p2.race || "",
        dobYear: p2.dobYear || "",
        dobMonth: p2.dobMonth || "",
        dobDay: p2.dobDay || "",
        idNumber: p2.idNumber || "",
        address: p2.address || "",
        citySuburb: p2.citySuburb || "",
        postalCode: p2.postalCode || "",
        province: p2.province || "",
        postalAddress: p2.postalAddress || "",
        occupation: p2.occupation || "",
        employer: p2.employer || "",
        religion: p2.religion || "",
        telHome: p2.telHome || "",
        telWork: p2.telWork || "",
        cellPhone: p2.cellPhone || "",
        email: p2.email || "",
        relationship: p2.relationship || "",
        maritalStatus: p2.maritalStatus || "",
        learnerLivesWith: p2.learnerLivesWith,
      });

      setAccessVerified(true);
      setAccessDenied(false);
      toast.success(`Access granted for ${ref}. Please review and complete the form.`);
    } catch (err) {
      console.error("Verification error:", err);
      setAccessVerified(false);
      setAccessDenied(true);
    } finally {
      setLoadingApp(false);
      setVerifying(false);
    }
  }

  // Auto-verify when arriving via the approved-SMS link (?ref=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) {
      verifyAccess(ref);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalSteps = STEPS.length;

  const updateLearner = (field: string, value: any) => setLearner((prev) => ({ ...prev, [field]: value }));
  const updateMedical = (field: string, value: any) => setMedical((prev) => ({ ...prev, [field]: value }));
  const updateParent1 = (field: string, value: any) => setParent1((prev) => ({ ...prev, [field]: value }));
  const updateParent2 = (field: string, value: any) => setParent2((prev) => ({ ...prev, [field]: value }));
  const updateReview = (field: string, value: any) => setReview((prev) => ({ ...prev, [field]: value }));

  function validateStep1(): boolean {
    if (!learner.learnerSurname) { toast.error("Learner surname is required"); return false; }
    if (!learner.learnerFirstNames) { toast.error("Learner first names are required"); return false; }
    if (!learner.gradeAppliedFor) { toast.error("Please select a grade"); return false; }
    if (!learner.learnerDobYear || !learner.learnerDobMonth || !learner.learnerDobDay) { toast.error("Date of birth is required (YYYY, MM, DD)"); return false; }
    if (!learner.learnerIdNumber) { toast.error("ID or passport number is required"); return false; }
    if (learner.saCitizen === undefined) { toast.error("Please indicate SA citizenship"); return false; }
    if (!learner.learnerAddress) { toast.error("Physical address is required"); return false; }
    if (!learner.learnerCellPhone) { toast.error("Learner cell phone is required"); return false; }
    if (!learner.emergencyContactName) { toast.error("Emergency contact name is required"); return false; }
    if (!learner.homeLanguage) { toast.error("Home language is required"); return false; }
    return true;
  }

  function validateStep2(): boolean {
    // No strict required fields in medical, all optional
    return true;
  }

  function validateStep3(): boolean {
    if (!parent1.title) { toast.error("Parent 1 title is required"); return false; }
    if (!parent1.surname) { toast.error("Parent 1 surname is required"); return false; }
    if (!parent1.firstNames) { toast.error("Parent 1 first names are required"); return false; }
    if (!parent1.idNumber) { toast.error("Parent 1 ID number is required"); return false; }
    if (!parent1.relationship) { toast.error("Parent 1 relationship is required"); return false; }
    if (!parent1.cellPhone) { toast.error("Parent 1 cell phone is required"); return false; }
    if (!parent1.email) { toast.error("Parent 1 email is required"); return false; }
    return true;
  }

  function validateStep4(): boolean {
    if (!review.declarationAccepted) { toast.error("You must accept the declaration"); return false; }
    if (!review.parentSignature) { toast.error("Parent/guardian name (signature) is required"); return false; }
    return true;
  }

  function next() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    if (step === 3 && !validateStep3()) return;
    setStep((s) => Math.min(s + 1, totalSteps));
  }

  function prev() {
    setStep((s) => Math.max(s - 1, 1));
  }

  async function submit() {
    if (!validateStep4()) return;
    setSubmitting(true);
    try {
      const formData = {
        ...learner,
        ...medical,
        siblings,
        parent1Title: parent1.title,
        parent1Initials: parent1.initials,
        parent1Surname: parent1.surname,
        parent1FirstNames: parent1.firstNames,
        parent1SecondName: parent1.secondName,
        parent1HomeLanguage: parent1.homeLanguage,
        parent1Race: parent1.race,
        parent1DobYear: parent1.dobYear,
        parent1DobMonth: parent1.dobMonth,
        parent1DobDay: parent1.dobDay,
        parent1IdNumber: parent1.idNumber,
        parent1Address: parent1.address,
        parent1CitySuburb: parent1.citySuburb,
        parent1PostalCode: parent1.postalCode,
        parent1Province: parent1.province,
        parent1PostalAddress: parent1.postalAddress,
        parent1Occupation: parent1.occupation,
        parent1Employer: parent1.employer,
        parent1Religion: parent1.religion,
        parent1TelHome: parent1.telHome,
        parent1TelWork: parent1.telWork,
        parent1CellPhone: parent1.cellPhone,
        parent1Email: parent1.email,
        parent1Relationship: parent1.relationship,
        parent1MaritalStatus: parent1.maritalStatus,
        parent1LearnerLivesWith: parent1.learnerLivesWith,
        parent2Title: parent2.title,
        parent2Initials: parent2.initials,
        parent2Surname: parent2.surname,
        parent2FirstNames: parent2.firstNames,
        parent2SecondName: parent2.secondName,
        parent2HomeLanguage: parent2.homeLanguage,
        parent2Race: parent2.race,
        parent2DobYear: parent2.dobYear,
        parent2DobMonth: parent2.dobMonth,
        parent2DobDay: parent2.dobDay,
        parent2IdNumber: parent2.idNumber,
        parent2Address: parent2.address,
        parent2CitySuburb: parent2.citySuburb,
        parent2PostalCode: parent2.postalCode,
        parent2Province: parent2.province,
        parent2PostalAddress: parent2.postalAddress,
        parent2Occupation: parent2.occupation,
        parent2Employer: parent2.employer,
        parent2Religion: parent2.religion,
        parent2TelHome: parent2.telHome,
        parent2TelWork: parent2.telWork,
        parent2CellPhone: parent2.cellPhone,
        parent2Email: parent2.email,
        parent2Relationship: parent2.relationship,
        parent2MaritalStatus: parent2.maritalStatus,
        parent2LearnerLivesWith: parent2.learnerLivesWith,
        parentSignature: review.parentSignature,
        declarationDateYear: review.declarationDateYear,
        declarationDateMonth: review.declarationDateMonth,
        declarationDateDay: review.declarationDateDay,
      };

      const { data, error } = await supabase.functions.invoke("fill-registration", {
        body: { formData },
      });

      if (error) {
        console.error("Edge function error:", error);
        throw new Error((error as any)?.message || JSON.stringify(error) || "Edge function failed");
      }
      if (data?.error) throw new Error(data.error);

      setSubmittedRef(data.referenceNumber);
      toast.success(`Registration submitted! Reference: ${data.referenceNumber}`);
    } catch (err) {
      console.error("Registration submit error:", err);
      const msg = err instanceof Error ? err.message : "Submission failed. Please try again.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function copyRef() {
    if (submittedRef) {
      navigator.clipboard.writeText(submittedRef);
      toast.success("Reference copied!");
    }
  }

  if (submittedRef) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-emerald-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-lg text-center shadow-xl">
          <CardContent className="pt-10 pb-8 px-6">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold mb-2">Registration Submitted!</h2>
            <p className="text-muted-foreground mb-4">Your registration has been received and the form has been generated.</p>
            <div className="bg-muted rounded-lg p-4 mb-6">
              <p className="text-sm text-muted-foreground mb-1">Your Reference Number</p>
              <p className="text-2xl font-mono font-bold text-primary">{submittedRef}</p>
            </div>
            <p className="text-sm text-muted-foreground mb-4">Please save this reference number. You can use it to look up your registration status.</p>
            <div className="flex gap-3 justify-center">
              <Button onClick={copyRef} variant="outline" className="gap-2"><Copy className="w-4 h-4" /> Copy Reference</Button>
              <Button onClick={() => { setSubmittedRef(null); setStep(1); setLearner({}); setMedical({}); setSiblings([]); setParent1({}); setParent2({}); setReview({}); }}>New Registration</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!accessVerified) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-emerald-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-lg shadow-xl">
          <CardContent className="pt-10 pb-8 px-6">
            <div className="flex items-center justify-center mb-4">
              <div className="p-3 rounded-full bg-primary/10">
                <ShieldCheck className="w-10 h-10 text-primary" />
              </div>
            </div>
            <h2 className="text-2xl font-bold text-center mb-2">Registration Access</h2>
            <p className="text-center text-muted-foreground mb-6">
              Only applicants whose application has been <strong>approved</strong> may complete the Learner Registration Form.
              Enter the reference number you received in your <strong>Approval SMS</strong> to continue.
            </p>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                className="pl-9 font-mono"
                placeholder={`e.g. ${SCHOOL.referencePrefix}2026-0003`}
                value={gateInput}
                onChange={(e) => setGateInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") verifyAccess(gateInput); }}
                disabled={verifying}
              />
            </div>

            <Button className="w-full gap-2" onClick={() => verifyAccess(gateInput)} disabled={verifying}>
              {verifying ? <><Loader2 className="w-4 h-4 animate-spin" /> Verifying…</> : <><ShieldCheck className="w-4 h-4" /> Verify &amp; Continue</>}
            </Button>

            {loadingApp && !verifying && (
              <div className="flex items-center justify-center gap-2 mt-4 text-muted-foreground text-sm">
                <Loader2 className="w-4 h-4 animate-spin" /> Checking your approval…
              </div>
            )}

            {accessDenied && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <div className="flex items-center gap-2 font-semibold mb-1">
                  <XCircle className="w-4 h-4" /> Access Denied
                </div>
                <p>
                  The reference <span className="font-mono">{gateInput || "you entered"}</span> could not be verified as approved.
                  Please ensure you have received an Approval SMS and entered the correct reference number, or contact the
                  school office for assistance.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-emerald-50">
      <div className="container max-w-4xl mx-auto px-4 py-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-primary mb-2">Registration Form {SCHOOL.academicYear}</h1>
          {prefillRef ? (
            <p className="text-muted-foreground">Pre-filled from application <span className="font-mono font-semibold">{prefillRef}</span>. Please review and complete any missing fields.</p>
          ) : (
            <p className="text-muted-foreground">Complete all sections below to register your learner at {SCHOOL.shortName}.</p>
          )}
        </div>

        {loadingApp ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span>Loading your application data…</span>
          </div>
        ) : (
        <>
        <StepIndicator currentStep={step} steps={STEPS} />

        <Card className="mt-8 shadow-lg">
          <CardHeader>
            <CardTitle>{STEPS[step - 1]}</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            {step === 1 && <RegistrationLearnerDetails data={learner} onChange={updateLearner} />}
            {step === 2 && <RegistrationMedicalSocial data={medical} onChange={updateMedical} siblings={siblings} onSiblingsChange={setSiblings} />}
            {step === 3 && <RegistrationParentDetails parent1={parent1} parent2={parent2} onChange1={updateParent1} onChange2={updateParent2} />}
            {step === 4 && <RegistrationReview data={review} onChange={updateReview} />}
          </CardContent>
        </Card>

        <div className="flex justify-between mt-6">
          {step > 1 ? (
            <Button variant="outline" onClick={prev} className="gap-2"><ArrowLeft className="w-4 h-4" /> Previous</Button>
          ) : <div />}
          {step < totalSteps ? (
            <Button onClick={next} className="gap-2">Next <ArrowRight className="w-4 h-4" /></Button>
          ) : (
            <Button onClick={submit} disabled={submitting} className="gap-2 bg-emerald-600 hover:bg-emerald-700">
              {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Submitting...</> : <><Send className="w-4 h-4" /> Submit Registration</>}
            </Button>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}
