import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import JSZip from "npm:jszip@3.10.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function getSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

// ── Input limits ──
// This endpoint is anonymous on purpose: it is the public registration form.
// So the protection is validation, not login. The body is capped, the shape is
// pinned to what the form actually sends, and prototype-polluting keys are
// dropped so nothing in the DOCX fill path can be turned into an injection.
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_KEYS = 200;
const MAX_STRING_CHARS = 4000;
const MAX_SIBLING_STRING_CHARS = 300;
const MAX_SIBLINGS = 6;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// Light per-IP throttle: a handful of registrations per ten minutes is plenty
// for a person filling in a school form, and stops one caller from filling the
// bucket with junk documents. Fails open when the platform sends no client IP.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_PER_WINDOW = 10;
const recentHitsByIp = new Map<string, number[]>();

function clientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }
  const real = req.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim();
  return null;
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (recentHitsByIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX_PER_WINDOW) {
    recentHitsByIp.set(ip, hits);
    return true;
  }
  hits.push(now);
  if (recentHitsByIp.size > 5000) {
    for (const [key, times] of recentHitsByIp) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) recentHitsByIp.delete(key);
    }
  }
  recentHitsByIp.set(ip, hits);
  return false;
}

/**
 * Returns the form data reduced to what the form actually sends -- primitives
 * plus a `siblings` array of flat objects -- or null when the payload does not
 * match that shape. Callers must reject null rather than store it.
 */
function sanitizeFormData(input: unknown): Record<string, unknown> | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;

  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return null;

  const clean: Record<string, unknown> = {};
  let siblings: unknown;

  for (const [key, value] of entries) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (key === "siblings") {
      siblings = value;
      continue;
    }
    if (value === null || value === undefined) {
      clean[key] = null;
      continue;
    }
    if (typeof value === "string") {
      clean[key] = value.slice(0, MAX_STRING_CHARS);
      continue;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
      continue;
    }
    // Anything else (nested objects, stray arrays) is not part of the form.
    return null;
  }

  if (siblings !== undefined && siblings !== null) {
    if (!Array.isArray(siblings) || siblings.length > MAX_SIBLINGS) return null;
    const cleanedSiblings: Array<Record<string, unknown>> = [];
    for (const sibling of siblings) {
      if (typeof sibling !== "object" || sibling === null || Array.isArray(sibling)) return null;
      const flat: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(sibling as Record<string, unknown>)) {
        if (FORBIDDEN_KEYS.has(key)) continue;
        if (value === null || value === undefined) {
          flat[key] = null;
        } else if (typeof value === "string") {
          flat[key] = value.slice(0, MAX_SIBLING_STRING_CHARS);
        } else if (typeof value === "number" || typeof value === "boolean") {
          flat[key] = value;
        } else {
          return null;
        }
      }
      cleanedSiblings.push(flat);
    }
    clean.siblings = cleanedSiblings;
  }

  return clean;
}

async function generateReferenceNumber(supabase: ReturnType<typeof getSupabase>): Promise<string> {
  const { data } = await supabase
    .from("registrations")
    .select("reference_number")
    .like("reference_number", "SDR-2027-%")
    .order("reference_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let nextNum = 1;
  if (data?.reference_number) {
    const match = data.reference_number.match(/SDR-2027-(\d+)/);
    if (match) nextNum = parseInt(match[1], 10) + 1;
  }
  return `SDR-2027-${String(nextNum).padStart(4, "0")}`;
}

function extractSdts(xml: string): Array<{ start: number; end: number; raw: string }> {
  const sdts: Array<{ start: number; end: number; raw: string }> = [];
  let searchFrom = 0;
  while (true) {
    const start = xml.indexOf("<w:sdt>", searchFrom);
    if (start === -1) break;
    let depth = 1;
    let pos = start + 7;
    while (depth > 0 && pos < xml.length) {
      const nextOpen = xml.indexOf("<w:sdt>", pos);
      const nextClose = xml.indexOf("</w:sdt>", pos);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        pos = nextOpen + 7;
      } else {
        depth--;
        if (depth === 0) {
          sdts.push({ start, end: nextClose + 8, raw: xml.substring(start, nextClose + 8) });
        }
        pos = nextClose + 8;
      }
    }
    searchFrom = start + 7;
  }
  return sdts;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fillByTag(xml: string, fd: any, refNumber: string): string {
  const tagValues: Record<string, string> = {
    Ref: refNumber,
    ApplicationDate_Year: fd.applicationDateYear || "",
    ApplicationDate_Month: fd.applicationDateMonth || "",
    ApplicationDate_Day: fd.applicationDateDay || "",
    GradeAppliedFor: fd.gradeAppliedFor || "",
    Learner_Surname: fd.learnerSurname || "",
    Learner_Initials: fd.learnerInitials || "",
    Learner_FirstNames: fd.learnerFirstNames || "",
    Learner_DOB_Year: fd.learnerDobYear || "",
    Learner_DOB_Month: fd.learnerDobMonth || "",
    Learner_DOB_Day: fd.learnerDobDay || "",
    Learner_SecondName: fd.learnerSecondName || "",
    Learner_ThirdName: fd.learnerThirdName || "",
    Learner_CountryOfOrigin: fd.countryOfOrigin || "",
    Learner_IDPassportNumber: fd.learnerIdNumber || "",
    Learner_ProvinceOfResidence: fd.learnerProvince || "",
    Learner_PhysicalAddress_Line1: fd.learnerAddress || "",
    Learner_PhysicalAddress_Line2: "",
    Learner_PhysicalAddress_Line3: "",
    Learner_HomeTel: fd.homeTel || "",
    Learner_EmergencyTel: fd.emergencyTel || "",
    Learner_CellPhone: fd.learnerCellPhone || "",
    Learner_CitySuburb: fd.learnerCitySuburb || "",
    Learner_Email: fd.learnerEmail || "",
    Learner_PostalCode: fd.learnerPostalCode || "",
    EmergencyContact_NameSurname: fd.emergencyContactName || "",
    EmergencyContact_Relation: fd.emergencyContactRelation || "",
    Learner_HomeLanguage: fd.homeLanguage || "",
    Learner_ModeOfTransport: fd.modeOfTransport || "",
    Learner_Religion: fd.learnerReligion || "",
    CurrentSchool_Name: fd.currentSchoolName || "",
    CurrentSchool_Address: fd.currentSchoolAddress || "",
    Transport_Mode: fd.schoolTransportMode || "",
    Transport_DriverContactNumber: fd.driverContactNumber || "",
    MedicalAid_Number: fd.medicalAidNumber || "",
    MedicalAid_Name: fd.medicalAidName || "",
    MedicalAid_MainMemberName: fd.mainMemberName || "",
    Doctor_Name: fd.doctorsName || "",
    Doctor_ContactNumber: fd.doctorContactNumber || "",
    Doctor_Address: fd.doctorAddress || "",
    ClinicHospital_Name: fd.clinicHospitalName || "",
    ClinicHospital_AccountFileNumber: fd.accountFileNumber || "",
    Learner_MedicalConditions: fd.medicalConditions || "",
    Learner_CounsellingNeeds: fd.specialProblemsCounselling || "",
    SocialGrant_Number: fd.socialGrantNumber || "",
    Sibling1_Name: "", Sibling1_Grade: "", Sibling1_YearsStudied: "",
    Sibling2_Name: "", Sibling2_Grade: "", Sibling2_YearsStudied: "",
    Parent1_Title: fd.parent1Title || "",
    Parent2_Title: fd.parent2Title || "",
    Parent1_Initials: fd.parent1Initials || "",
    Parent2_Initials: fd.parent2Initials || "",
    Parent1_Surname: fd.parent1Surname || "",
    Parent2_Surname: fd.parent2Surname || "",
    Parent1_FirstName: fd.parent1FirstNames || "",
    Parent2_FirstName: fd.parent2FirstNames || "",
    Parent1_HomeLanguage: fd.parent1HomeLanguage || "",
    Parent2_HomeLanguage: fd.parent2HomeLanguage || "",
    Parents_Race: fd.parent1Race || "",
    Parent1_DOB_Year: fd.parent1DobYear || "",
    Parent1_DOB_Month: fd.parent1DobMonth || "",
    Parent1_DOB_Day: fd.parent1DobDay || "",
    Parent2_DOB_Year: fd.parent2DobYear || "",
    Parent2_DOB_Month: fd.parent2DobMonth || "",
    Parent2_DOB_Day: fd.parent2DobDay || "",
    Parent1_IDPassportNumber: fd.parent1IdNumber || "",
    Parent2_IDPassportNumber: fd.parent2IdNumber || "",
    Parent1_ResidentialAddress_Line1: fd.parent1Address || "",
    Parent2_ResidentialAddress_Line1: fd.parent2Address || "",
    Parent1_ResidentialAddress_Line2: "",
    Parent1_ResidentialAddress_Line3: "",
    Parent1_CitySuburb: fd.parent1CitySuburb || "",
    Parent2_CitySuburb: fd.parent2CitySuburb || "",
    Parent1_PostalCode: fd.parent1PostalCode || "",
    Parent2_PostalCode: fd.parent2PostalCode || "",
    Parent1_PostalAddress: fd.parent1PostalAddress || "",
    Parent2_PostalAddress: fd.parent2PostalAddress || "",
    Parent1_PostalCitySuburb: fd.parent1PostalCitySuburb || "",
    Parent2_PostalCitySuburb: fd.parent2PostalCitySuburb || "",
    Parent1_PostalCode2: fd.parent1PostalCode2 || "",
    Parent2_PostalCode2: fd.parent2PostalCode2 || "",
    Parent1_Occupation: fd.parent1Occupation || "",
    Parent2_Occupation: fd.parent2Occupation || "",
    Parent1_Employer: fd.parent1Employer || "",
    Parent2_Employer: fd.parent2Employer || "",
    Parent1_Religion: fd.parent1Religion || "",
    Parent2_Religion: fd.parent2Religion || "",
    Parent1_TelHome: fd.parent1TelHome || "",
    Parent2_TelHome: fd.parent2TelHome || "",
    Parent1_TelWork: fd.parent1TelWork || "",
    Parent2_TelWork: fd.parent2TelWork || "",
    Parent1_CellPhone: fd.parent1CellPhone || "",
    Parent2_CellPhone: fd.parent2CellPhone || "",
    Parent1_Email: fd.parent1Email || "",
    Parent2_Email: fd.parent2Email || "",
    Parent1_RelationshipToLearner: fd.parent1Relationship || "",
    Parent2_RelationshipToLearner: fd.parent2Relationship || "",
    Parent1_MaritalStatus: fd.parent1MaritalStatus || "",
    Parent2_MaritalStatus: fd.parent2MaritalStatus || "",
  };

  const sibs = fd.siblings || [];
  if (sibs[0]) {
    tagValues.Sibling1_Name = sibs[0].name || "";
    tagValues.Sibling1_Grade = sibs[0].grade || "";
    tagValues.Sibling1_YearsStudied = sibs[0].years || "";
  }
  if (sibs[1]) {
    tagValues.Sibling2_Name = sibs[1].name || "";
    tagValues.Sibling2_Grade = sibs[1].grade || "";
    tagValues.Sibling2_YearsStudied = sibs[1].years || "";
  }

  const cbTags: Record<string, boolean> = {
    SchoolType_DayScholar: !!fd.dayScholar,
    SchoolType_Boarder: !!fd.boarder,
    Learner_Gender_Male: fd.gender === "M",
    Learner_Gender_Female: fd.gender === "F",
    Learner_PopulationGroup_Black: fd.learnerRace === "Black",
    Learner_PopulationGroup_White: fd.learnerRace === "White",
    Learner_PopulationGroup_Indian: fd.learnerRace === "Indian",
    Learner_PopulationGroup_Coloured: fd.learnerRace === "Coloured",
    Learner_SACitizen_Yes: !!fd.saCitizen,
    Learner_SACitizen_No: !fd.saCitizen,
    DeceasedParent_Mother: fd.parentDeceased === "Mother",
    DeceasedParent_Father: fd.parentDeceased === "Father",
    DeceasedParent_Both: fd.parentDeceased === "Both",
    Learner_Dexterity_RightHanded: fd.dexterity === "Right-handed",
    Learner_Dexterity_LeftHanded: fd.dexterity === "Left-handed",
    Learner_Dexterity_Ambidextrous: fd.dexterity === "Ambidextrous",
    SocialGrant_Received_Yes: !!fd.socialGrant,
    SocialGrant_Received_No: !fd.socialGrant,
    SocialGrant_Type_ChildSupport: fd.socialGrantType === "Child Support",
    SocialGrant_Type_Disability: fd.socialGrantType === "Disability",
    SocialGrant_Type_FosterChild: fd.socialGrantType === "Foster Child",
    SocialGrant_Type_CareDependency: fd.socialGrantType === "Care Dependency",
    Parent1_Gender_Male: fd.parent1Gender === "M",
    Parent1_Gender_Female: fd.parent1Gender === "F",
    Parent2_Gender_Male: fd.parent2Gender === "M",
    Parent2_Gender_Female: fd.parent2Gender === "F",
    Parent1_LivesWithLearner_Yes: !!fd.parent1LearnerLivesWith,
    Parent1_LivesWithLearner_No: !fd.parent1LearnerLivesWith,
    Parent2_LivesWithLearner_Yes: !!fd.parent2LearnerLivesWith,
    Parent2_LivesWithLearner_No: !fd.parent2LearnerLivesWith,
  };

  const sdts = extractSdts(xml);
  let filled = xml;

  for (let i = sdts.length - 1; i >= 0; i--) {
    const sdt = sdts[i];
    const tagMatch = sdt.raw.match(/<w:tag[^>]*w:val="([^"]*)"/);
    if (!tagMatch) continue;
    const tag = tagMatch[1];

    const textVal = tagValues[tag] ?? null;
    const cbVal = cbTags[tag] ?? undefined;
    if (textVal === null && cbVal === undefined) continue;

    const val = textVal !== null ? textVal : "";
    const isCb = cbVal !== undefined;
    const escaped = isCb ? (cbVal ? "\u2611" : "\u2610") : escapeXml(val);

    let newRaw: string;
    if (/<w:t[\s>]/.test(sdt.raw)) {
      newRaw = sdt.raw.replace(/(<w:t[^>]*>)[^<]*(<\/w:t>)/g, `$1${escaped}$2`);
    } else if (sdt.raw.includes("<w:sdtContent/>")) {
      newRaw = sdt.raw.replace(/<w:sdtContent\/>/, `<w:sdtContent><w:r><w:t xml:space="preserve">${escaped}</w:t></w:r></w:sdtContent>`);
    } else {
      newRaw = sdt.raw.replace(/(<\/w:sdtContent>)/, `<w:r><w:t xml:space="preserve">${escaped}</w:t></w:r>$1`);
    }

    filled = filled.substring(0, sdt.start) + newRaw + filled.substring(sdt.end);
  }

  return filled;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: "Request body is too large" }),
        { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const ip = clientIp(req);
    if (ip && rateLimited(ip)) {
      return new Response(
        JSON.stringify({ error: "Too many registration requests. Please wait a few minutes and try again." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: "Request body is too large" }),
        { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid JSON body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rawFormData =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>).formData
        : undefined;
    if (rawFormData === undefined || rawFormData === null) {
      return new Response(
        JSON.stringify({ error: "Missing formData" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const formData = sanitizeFormData(rawFormData);
    if (!formData) {
      return new Response(
        JSON.stringify({ error: "formData has an unsupported shape" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = getSupabase();
    const refNumber = await generateReferenceNumber(supabase);

    const { data: templateData, error: dlError } = await supabase
      .storage
      .from("documents")
      .download("registration-template.docx");

    if (dlError || !templateData) {
      console.error("Template download failed:", dlError);
      return new Response(
        JSON.stringify({ error: "Failed to download template" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const arrayBuffer = await templateData.arrayBuffer();
    const templateBytes = new Uint8Array(arrayBuffer);

    const zip = await JSZip.loadAsync(templateBytes);

    let docXmlFile = zip.file("word/document.xml");
    if (!docXmlFile) {
      const allFiles = Object.keys(zip.files);
      const docKey = allFiles.find(k => k.replace(/\\/g, "/").endsWith("word/document.xml"));
      if (docKey) docXmlFile = zip.file(docKey);
    }
    if (!docXmlFile) {
      return new Response(
        JSON.stringify({ error: "Invalid DOCX template" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let docXml = await docXmlFile.async("string");
    docXml = fillByTag(docXml, formData, refNumber);
    zip.file(docXmlFile.name, docXml);

    const filledBytes = await zip.generateAsync({ type: "uint8array" });

    const docxPath = `registrations/${refNumber}.docx`;
    const { error: uploadError } = await supabase
      .storage
      .from("documents")
      .upload(docxPath, filledBytes, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        upsert: true,
      });

    if (uploadError) {
      console.error("Upload failed:", uploadError);
      return new Response(
        JSON.stringify({ error: "Failed to save filled form" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { error: insertError } = await supabase
      .from("registrations")
      .insert({
        reference_number: refNumber,
        form_data: formData,
        docx_path: docxPath,
        status: "submitted",
      });

    if (insertError) {
      console.error("Insert failed:", insertError);
      return new Response(
        JSON.stringify({ error: "Failed to create registration record" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ success: true, referenceNumber: refNumber, docxPath }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("fill-registration error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
