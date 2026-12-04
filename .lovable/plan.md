
# Re-Applications for Enrolled Learners

Extend the existing admissions system so parents of currently enrolled learners can submit a re-application for the next academic year, using the same form flow with re-application-specific fields, verified against a school-maintained roll.

## 1. Public form — toggle at the top

On the home page, add a prominent choice at the very top of the form:

- **New Application** (existing flow, unchanged)
- **Re-Application (Current Learner)** (new flow)

The choice persists in the step indicator title so parents always see which track they're on.

### Re-application flow (4 steps, mirrors the new-application flow)

**Step 1 — Learner verification & details**
- Parent enters the learner's ID/Passport number and surname first.
- On blur, we look up the enrolled learners table. If not found → inline error: "This learner is not in our current enrolment records. Please contact the school."
- If found → pre-fill known fields (name, current grade) and let parent update contact/address, add re-application-specific fields from the DOCX: Day Scholar vs Boarder, grade applied for (next year), home language, mode of transport, religion, emergency contact, learner cellphone/email, medical aid, doctor, clinic, medical conditions, counselling needs, dexterity, social grant details.

**Step 2 — Siblings** (unchanged from new-application)

**Step 3 — Parent/guardian details** (unchanged; both parents optional as today)

**Step 4 — Documents, declaration, signature**
- Required uploads: latest report card (Term 1 or 2), proof of residence.
- Optional: proof of R2200 re-registration deposit (EFT/bank).
- Full declaration + consent/indemnity text from the DOCX rendered above the signature.
- Same typed/drawn signature component as new-application.

## 2. Enrolled learners table (admin-managed)

Admin gets a new **"Enrolled Learners"** tab in the sidebar to manage the roll used for verification. Rows: ID/Passport number, surname, first name, current grade. Admin can add one by one or bulk paste CSV. Only used for the verification lookup — no user accounts created for learners.

## 3. Admin dashboard — separate "Re-Applications" tab

New sidebar entry **"Re-Applications"** alongside the existing "Applications". Same list UI, filters, sort controls, detail drawer, and status workflow (standard/flagged/verified/approved/rejected) — but scoped to `application_type = 'reapplication'`. The docs-missing badge threshold adjusts to the re-application's required-doc count (2 required, 1 optional). Reference numbers use a distinct prefix: `SDS-R-YYYY-XXXX`.

## 4. SMS notifications

Reuse the existing SMS pipeline. Add new templates: `reapp_submission`, `reapp_approved`, `reapp_rejected`. Same triggers as new-application SMS.

---

## Technical section

**Database migration**
- New enum value: `application_type` text column on `applications` (`'new' | 'reapplication'`, default `'new'`) — keeps one table, one admin pipeline.
- Extend `learner` JSONB usage to hold re-application-specific fields (no schema change needed; it's already `jsonb`).
- New table `public.enrolled_learners` (id_number unique, surname, first_name, current_grade, created_at, updated_at). GRANTs: `SELECT, INSERT, UPDATE, DELETE` to `authenticated`; `ALL` to `service_role`. No `anon` grants.
- New security-definer RPC `public.verify_enrolled_learner(_id_number text, _surname text)` returning the matching row as JSON (or null) — lets the public form check enrolment without exposing the whole roll to `anon`.
- New sequence `reapplication_ref_seq` and update `generate_reference_number()` trigger to branch on `application_type` for the `SDS-R-YYYY-XXXX` prefix.
- Seed three new rows in `sms_templates`.

**Frontend**
- `src/pages/Index.tsx`: top-of-form radio toggle; conditionally renders `<ReapplicationFlow />` or existing steps.
- New `src/components/steps/ReapplicationLearnerDetails.tsx` covering the extra DOCX fields, with the ID-number verification call to the new RPC.
- New `src/components/steps/ReapplicationDocuments.tsx` (report card required, POR required, POP optional) + full declaration text.
- `ApplicationContext.addApplication` gains an `applicationType` param and passes it to the insert.
- `src/pages/Admin.tsx`: sidebar gets **Re-Applications** and **Enrolled Learners** entries; existing Applications list filters to `application_type = 'new'`; new `<ReapplicationsList />` mirrors the current list but filtered to `'reapplication'`.
- New `src/components/AdminEnrolledLearners.tsx` for roll CRUD and CSV paste.
- `src/pages/StatusLookup.tsx`: accepts both `SDS-` and `SDS-R-` prefixes (no change needed — RPC already looks up by exact reference).
- `send-sms` edge function: add cases for the three new `sms_type` values.

**Out of scope for this plan**
- Auto-import of the enrolled roll from an external SIS.
- Payment gateway integration (parents still pay via EFT/bank; system only stores proof).
