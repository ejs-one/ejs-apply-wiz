import jsPDF from "jspdf";
import type { ApplicationData } from "@/context/ApplicationContext";
import { SCHOOL } from "@/lib/school.config";

const languageLabels: Record<string, string> = {
  english_home: "English Home Language",
  english_fal: "English First Additional Language",
  isizulu_home: "isiZulu Home Language",
  afrikaans_home: "Afrikaans Home Language",
  other: "Other",
};

export function exportApplicationPdf(app: ApplicationData) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 20;

  const checkPage = (needed: number) => {
    if (y + needed > 275) {
      doc.addPage();
      y = 20;
    }
  };

  const heading = (text: string) => {
    checkPage(14);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 64, 120);
    doc.text(text, 14, y);
    y += 2;
    doc.setDrawColor(30, 64, 120);
    doc.line(14, y, pageWidth - 14, y);
    y += 7;
  };

  const row = (label: string, value?: string) => {
    checkPage(8);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(60, 60, 60);
    doc.text(`${label}:`, 16, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(0, 0, 0);
    doc.text(value || "—", 70, y);
    y += 6;
  };

  // Title
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 64, 120);
  doc.text(SCHOOL.name, pageWidth / 2, y, { align: "center" });
  y += 8;
  doc.setFontSize(12);
  doc.setTextColor(80, 80, 80);
  doc.text("Provisional Application Summary", pageWidth / 2, y, { align: "center" });
  y += 10;

  // Reference number
  if (app.referenceNumber) {
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 64, 120);
    doc.text(`Reference: ${app.referenceNumber}`, pageWidth / 2, y, { align: "center" });
    y += 8;
  }

  // Status badge
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  const statusText = app.status.charAt(0).toUpperCase() + app.status.slice(1);
  const statusColor: Record<string, [number, number, number]> = {
    standard: [16, 150, 72],
    flagged: [180, 120, 20],
    verified: [30, 100, 180],
    approved: [22, 128, 57],
    rejected: [190, 40, 40],
  };
  doc.setTextColor(...(statusColor[app.status] || [0, 0, 0]));
  doc.text(`Status: ${statusText}`, 14, y);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(120, 120, 120);
  doc.text(`Submitted: ${new Date(app.submittedAt).toLocaleString()}`, pageWidth - 14, y, { align: "right" });
  y += 10;

  // Flag reasons
  if (app.flagReasons.length > 0) {
    heading("Sifting Flags");
    app.flagReasons.forEach((r) => {
      checkPage(6);
      doc.setFontSize(10);
      doc.setTextColor(180, 100, 0);
      doc.text(`• ${r}`, 16, y);
      y += 6;
    });
    if (app.resolveNote) {
      checkPage(12);
      doc.setTextColor(30, 100, 180);
      doc.text(`Resolution: ${app.resolveNote}`, 16, y);
      y += 6;
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(`Resolved: ${new Date(app.resolvedAt!).toLocaleString()}`, 16, y);
      y += 6;
    }
    y += 4;
  }

  // Learner
  heading("Learner Details");
  row("Full Name", app.learner.fullName);
  row("ID/Passport", app.learner.idNumber);
  row("Date of Birth", app.learner.dob);
  row("Gender", app.learner.gender);
  row("Citizenship", app.learner.citizenStatus);
  row("Home Language", app.learner.homeLanguage);
  row("Current School", app.learner.currentSchool);
  row("Previous Language", languageLabels[app.learner.previousLanguage] || app.learner.previousLanguage);
  row("Afrikaans Requested", app.learner.afrikaansRequested === "yes" ? "Yes" : "No");
  y += 4;

  // Medical
  if (app.learner.medicalAid || app.learner.doctorName || app.learner.conditions) {
    heading("Medical Information");
    row("Medical Aid", app.learner.medicalAid);
    row("Doctor", app.learner.doctorName);
    row("Doctor Phone", app.learner.doctorPhone);
    row("Conditions", app.learner.conditions || "None");
    y += 4;
  }

  // Siblings
  if (app.siblings.length > 0) {
    heading("Sibling History");
    app.siblings.forEach((s) => {
      row(s.name, `${s.grade} (${s.year}) — ${s.status}`);
    });
    y += 4;
  }

  // Parent 1
  heading("Parent/Guardian 1");
  row("Title", app.parent1.title);
  row("Full Name", app.parent1.fullName);
  row("Cell Phone", app.parent1.cellPhone);
  row("Email", app.parent1.email);
  row("Work Phone", app.parent1.workPhone);
  row("Employer", app.parent1.employer);
  y += 4;

  // Parent 2
  if (app.parent2?.fullName) {
    heading("Parent/Guardian 2");
    row("Title", app.parent2.title);
    row("Full Name", app.parent2.fullName);
    row("Cell Phone", app.parent2.cellPhone);
    row("Email", app.parent2.email);
    row("Work Phone", app.parent2.workPhone);
    row("Employer", app.parent2.employer);
    y += 4;
  }

  // Documents
  const docLabels: Record<string, string> = {
    birthCertificate: "Birth Certificate",
    term2Report: "Term 2 Report",
    proofOfResidence: "Proof of Residence",
    idDocument: "ID Document",
    idDocuments: "ID Documents",
  };
  const docKeys = Object.keys(app.fileNames);
  if (docKeys.length > 0) {
    heading("Documents Uploaded");
    docKeys.forEach((key) => {
      row(docLabels[key] || key, app.fileNames[key] || "Not uploaded");
    });
    y += 4;
  }

  // Verification
  heading("Verification Checklist");
  const vc = app.verificationChecklist;
  row("Dates Verified", vc.datesVerified ? "✓ Yes" : "✗ No");
  row("Authenticity Verified", vc.authenticityVerified ? "✓ Yes" : "✗ No");
  row("Fees Acknowledged", vc.feesAcknowledged ? "✓ Yes" : "✗ No");
  y += 4;

  // Footer
  checkPage(16);
  doc.setDrawColor(180, 180, 180);
  doc.line(14, y, pageWidth - 14, y);
  y += 6;
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  doc.text(`${SCHOOL.name} · Tel: ${SCHOOL.phone} · Principal: ${SCHOOL.principalName}`, pageWidth / 2, y, { align: "center" });
  y += 4;
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth / 2, y, { align: "center" });

  const safeName = (app.learner.fullName || "application").replace(/\s+/g, "_");
  doc.save(`${safeName}_application.pdf`);
}
