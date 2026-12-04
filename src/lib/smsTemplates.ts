import { SCHOOL } from "@/lib/school.config";

export const SMS_TYPE_LABELS: Record<string, string> = {
  submission: "Submission Confirmation",
  late_submission: "Late Application Confirmation",
  reapp_submission: "Re-application Confirmation",
  duplicate_notice: "Duplicate Application Notice",
  resubmitted: "Application Resubmitted",
  approved: "Application Provisionally Approved",
  rejected: "Application Rejected",
  reapp_approved: "Re-application Provisionally Approved",
  reapp_rejected: "Re-application Rejected",
  referral_submission: "Referral Submission Confirmation",
  referral_accepted: "Referral Accepted - Submit Late Application",
  payment_required: `Upload Proof of Payment (${SCHOOL.depositAmount} Registration Fee)`,
};
