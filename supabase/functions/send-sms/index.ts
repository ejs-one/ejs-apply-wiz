import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SMSWORX_API_URL = "https://rest.smsportal.com";

function getSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

// ── Who is calling ──
// The public form, the status page and the CES referral screen send their own
// SMS with no login, so this function cannot simply require a JWT. What it must
// not do is let an anonymous caller reach the office-only machinery: the test
// console, bulk sends, delivery checks, a caller-chosen phone number, or any
// template outside the submission family.
const STAFF_ROLES = ["admin", "ces", "super_admin"];

const ANON_ALLOWED_TYPES = new Set([
  "submission",
  "reapp_submission",
  "late_submission",
  "resubmitted",
  "referral_submission",
]);

const PRIVILEGED_ACTIONS = new Set(["test", "bulk", "bulk-custom", "check-delivery"]);

// One application should not be able to generate an unbounded stream of
// messages from the anonymous path. Staff are not held to this cap.
const ANON_MAX_PER_HOUR_PER_APPLICATION = 5;

type CallerKind = "staff" | "user" | "anon";

/**
 * "staff"  -> a JWT we could verify that carries admin/ces/super_admin
 * "user"   -> a verified JWT with some other role (e.g. a parent session
 *             shared with the other Sunnydale app in the same browser)
 * "anon"   -> no token, or a token we could not verify (treated as anonymous
 *             so a garbage token never unlocks anything)
 */
async function classifyCaller(req: Request): Promise<CallerKind> {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return "anon";
  const token = authHeader.slice(7).trim();
  if (!token) return "anon";

  try {
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!anonKey) return "anon";
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user?.id) return "anon";

    const { data: roles, error: rolesErr } = await getSupabase()
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .in("role", STAFF_ROLES);
    if (rolesErr) {
      console.error("role lookup failed:", rolesErr.message);
      return "user";
    }
    return roles && roles.length > 0 ? "staff" : "user";
  } catch (e) {
    console.error("caller classification failed:", e);
    return "anon";
  }
}

/** Returns a 401/403 response when the caller is not staff, null when they are. */
function callerDenied(caller: CallerKind): Response | null {
  if (caller === "staff") return null;
  const status = caller === "user" ? 403 : 401;
  const error = caller === "user" ? "Forbidden" : "Unauthorized";
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Fails open: a broken log query must never block a real parent's SMS. */
async function anonSendLimitReached(
  supabase: ReturnType<typeof getSupabase>,
  applicationId: unknown
): Promise<boolean> {
  if (typeof applicationId !== "string" || !applicationId) return false;
  try {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error } = await supabase
      .from("sms_log")
      .select("id", { count: "exact", head: true })
      .eq("application_id", applicationId)
      .gte("created_at", oneHourAgo);
    if (error) {
      console.error("rate limit check failed:", error.message);
      return false;
    }
    return (count ?? 0) >= ANON_MAX_PER_HOUR_PER_APPLICATION;
  } catch (e) {
    console.error("rate limit check error:", e);
    return false;
  }
}

function formatPhone(cellPhone: string): string {
  let phone = cellPhone.replace(/[\s\-()]/g, "");
  if (phone.startsWith("0")) phone = "27" + phone.substring(1);
  else if (!phone.startsWith("27") && !phone.startsWith("+27")) phone = "27" + phone;
  return phone.replace(/^\+/, "");
}

async function getAuthToken(clientId: string, apiSecret: string): Promise<string> {
  const authString = btoa(`${clientId}:${apiSecret}`);
  const response = await fetch(`${SMSWORX_API_URL}/v1/Authentication`, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${authString}`,
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`SMSWorx auth failed [${response.status}]: ${err}`);
  }
  const data = await response.json();
  return data.token;
}

interface SmsResult {
  success: boolean;
  applicationId: string;
  referenceNumber?: string;
  messageId?: string | null;
  error?: string;
}

async function sendSmsToApplication(
  supabase: ReturnType<typeof getSupabase>,
  clientId: string,
  apiSecret: string,
  applicationId: string,
  type: string,
  overridePhone?: string
): Promise<SmsResult> {
  const { data: app, error: fetchError } = await supabase
    .from("applications")
    .select("*")
    .eq("id", applicationId)
    .single();

  if (fetchError || !app) {
    return { success: false, applicationId, error: "Application not found" };
  }

  const parent1 = app.parent1 as Record<string, string>;
  const learner = app.learner as Record<string, string>;
  const cellPhone = (overridePhone && overridePhone.trim()) || parent1?.cellPhone;

  if (!cellPhone) {
    return { success: false, applicationId, error: "No phone number found for parent" };
  }

  const formattedPhone = formatPhone(cellPhone);
  const refNumber = app.reference_number || "N/A";
  const learnerName = learner?.fullName || "your child";
  const decisionNote = app.decision_note ? "Reason: " + app.decision_note + ". " : "";

  // Detect duplicates on submission-type notifications and switch to a duplicate notice
  let smsType = type;
  let previousRefNumbers = "";
  let currentRefNumber = refNumber;
  if (type === "submission" || type === "reapp_submission" || type === "late_submission" || type === "duplicate_notice" || type === "resubmitted") {
    const idNumber = learner?.idNumber;
    if (idNumber) {
      const { data: siblings } = await supabase
        .from("applications")
        .select("reference_number, submitted_at")
        .filter("learner->>idNumber", "eq", idNumber)
        .neq("id", app.id)
        .is("deleted_at", null);

      if (siblings && siblings.length > 0) {
        // Determine which application is the most recent (the one taken into account)
        const all = [
          { id: app.id, reference_number: refNumber, submitted_at: app.submitted_at },
          ...(siblings as Array<{ reference_number: string; submitted_at: string }>),
        ];
        const mostRecent = all.reduce((max, a) => new Date(a.submitted_at) > new Date(max.submitted_at) ? a : max, all[0]);
        const setAside = all.filter((a) => a.id !== mostRecent.id);
        currentRefNumber = mostRecent.reference_number;
        previousRefNumbers = setAside.map((s) => s.reference_number).join(", ");
        // Use the duplicate notice template if one exists
        const { data: dupTpl } = await supabase
          .from("sms_templates")
          .select("template_text")
          .eq("sms_type", "duplicate_notice")
          .maybeSingle();
        if (dupTpl) {
          smsType = "duplicate_notice";
        }
      }
    }
  }

  // Fetch template from DB
  const { data: tplRow } = await supabase
    .from("sms_templates")
    .select("template_text")
    .eq("sms_type", smsType)
    .single();

  if (!tplRow) {
    return { success: false, applicationId, error: `No SMS template found for type: ${smsType}` };
  }

  const message = tplRow.template_text
    .replace(/\{\{learnerName\}\}/g, learnerName)
    .replace(/\{\{refNumber\}\}/g, currentRefNumber)
    .replace(/\{\{decisionNote\}\}/g, decisionNote)
    .replace(/\{\{previousRefNumber\}\}/g, previousRefNumbers || "N/A")
    .replace(/\{\{applicationLink\}\}/g, `https://admissions.sunnydalesecondary.co.za/status?ref=${encodeURIComponent(currentRefNumber)}`);

  // Log SMS as pending
  const { data: logEntry } = await supabase.from("sms_log").insert({
    application_id: applicationId,
    reference_number: refNumber,
    phone_number: formattedPhone,
    message,
    sms_type: smsType,
    status: "pending",
  }).select("id").single();

  const logId = logEntry?.id;

  try {
    const token = await getAuthToken(clientId, apiSecret);

    const sendResponse = await fetch(`${SMSWORX_API_URL}/v1/BulkMessages`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: [{ content: message, destination: formattedPhone }],
      }),
    });

    if (!sendResponse.ok) {
      const sendErr = await sendResponse.text();
      console.error("SMSWorx send failed:", sendErr);
      if (logId) {
        await supabase.from("sms_log").update({ status: "failed", error_details: sendErr }).eq("id", logId);
      }
      return { success: false, applicationId, referenceNumber: refNumber, error: sendErr };
    }

    const sendResult = await sendResponse.json();
    console.log("SMS sent:", JSON.stringify(sendResult));

    // Extract message ID for delivery tracking
    const externalId = sendResult?.costSummary?.eventId || sendResult?.eventId || sendResult?.id || null;

    if (logId) {
      await supabase.from("sms_log").update({
        status: "sent",
        external_message_id: externalId ? String(externalId) : null,
      }).eq("id", logId);
    }

    return { success: true, applicationId, referenceNumber: refNumber, messageId: externalId };
  } catch (sendError) {
    console.error("SMS send error:", sendError);
    if (logId) {
      await supabase.from("sms_log").update({
        status: "failed",
        error_details: sendError instanceof Error ? sendError.message : "Unknown send error",
      }).eq("id", logId);
    }
    return { success: false, applicationId, referenceNumber: refNumber, error: sendError instanceof Error ? sendError.message : "Unknown send error" };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { type, applicationId, action, to } = body;

    const supabase = getSupabase();

    // ── Office-only actions ──
    if (typeof action === "string" && PRIVILEGED_ACTIONS.has(action)) {
      const denied = callerDenied(await classifyCaller(req));
      if (denied) return denied;
    }

    // ── Check delivery status action ──
    if (action === "check-delivery") {
      const { messageId } = body;
      if (!messageId) {
        return new Response(
          JSON.stringify({ error: "Missing messageId" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
      const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
      if (!clientId || !apiSecret) {
        return new Response(
          JSON.stringify({ error: "SMS service not configured" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const token = await getAuthToken(clientId, apiSecret);

      // SMSWorx doesn't support delivery lookup by eventId via REST GET.
      // Use the /v1/bulkmessages/send endpoint's response data which was already stored.
      // For now, mark as "delivered" if the SMS was successfully accepted (status=sent).
      // For real-time delivery tracking, SMSWorx recommends using webhooks.
      
      // Try the message status endpoint
      const reportRes = await fetch(`${SMSWORX_API_URL}/v1/MessageStatus/${messageId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${token}` },
      });

      let deliveryStatus = "sent"; // Default: if we got here, SMS was accepted
      
      if (reportRes.ok) {
        const reportData = await reportRes.json();
        console.log("Delivery report:", JSON.stringify(reportData));
        
        // Try to extract status from response
        const status = (reportData?.status || reportData?.deliveryStatus || "").toLowerCase();
        if (status.includes("deliver")) deliveryStatus = "delivered";
        else if (status.includes("fail") || status.includes("reject") || status.includes("expired")) deliveryStatus = "failed";
      } else {
        const body = await reportRes.text();
        console.log("MessageStatus check returned", reportRes.status, body);
        // Not a fatal error - SMS was sent, delivery check just isn't available
      }

      console.log("Resolved delivery status:", deliveryStatus);

      // Update sms_log
      await supabase
        .from("sms_log")
        .update({ status: deliveryStatus })
        .eq("external_message_id", messageId);

      return new Response(
        JSON.stringify({ success: true, status: deliveryStatus }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
    const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
    if (!clientId || !apiSecret) {
      return new Response(
        JSON.stringify({ error: "SMS service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Test send action ──
    if (action === "test") {
      const { to, smsType, message } = body;
      if (!to || !String(to).trim()) {
        return new Response(
          JSON.stringify({ error: "Missing phone number" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      let content = (message || "").trim();
      if (!content) {
        if (!smsType) {
          return new Response(
            JSON.stringify({ error: "Provide a message or smsType" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        const { data: tplRow } = await supabase
          .from("sms_templates")
          .select("template_text")
          .eq("sms_type", smsType)
          .single();
        if (!tplRow) {
          return new Response(
            JSON.stringify({ error: `No SMS template found for type: ${smsType}` }),
            { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        content = tplRow.template_text
          .replace(/\{\{learnerName\}\}/g, "Test Learner")
          .replace(/\{\{refNumber\}\}/g, "SDS-TEST")
          .replace(/\{\{decisionNote\}\}/g, "")
          .replace(/\{\{previousRefNumber\}\}/g, "N/A")
          .replace(/\{\{applicationLink\}\}/g, "https://admissions.sunnydalesecondary.co.za/status?ref=SDS-TEST");
      }

      const formattedPhone = formatPhone(String(to).trim());

      const { data: logEntry } = await supabase.from("sms_log").insert({
        phone_number: formattedPhone,
        message: content,
        sms_type: "test",
        status: "pending",
      }).select("id").single();

      const logId = logEntry?.id;

      try {
        const token = await getAuthToken(clientId, apiSecret);

        const sendResponse = await fetch(`${SMSWORX_API_URL}/v1/BulkMessages`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messages: [{ content, destination: formattedPhone }],
          }),
        });

        if (!sendResponse.ok) {
          const sendErr = await sendResponse.text();
          console.error("SMSWorx test send failed:", sendErr);
          if (logId) {
            await supabase.from("sms_log").update({ status: "failed", error_details: sendErr }).eq("id", logId);
          }
          return new Response(
            JSON.stringify({ error: sendErr, details: sendErr }),
            { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const sendResult = await sendResponse.json();
        console.log("Test SMS sent:", JSON.stringify(sendResult));

        const externalId = sendResult?.costSummary?.eventId || sendResult?.eventId || sendResult?.id || null;

        if (logId) {
          await supabase.from("sms_log").update({
            status: "sent",
            external_message_id: externalId ? String(externalId) : null,
          }).eq("id", logId);
        }

        return new Response(
          JSON.stringify({ success: true, messageId: externalId }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (sendError) {
        console.error("Test SMS send error:", sendError);
        if (logId) {
          await supabase.from("sms_log").update({
            status: "failed",
            error_details: sendError instanceof Error ? sendError.message : "Unknown send error",
          }).eq("id", logId);
        }
        return new Response(
          JSON.stringify({ error: sendError instanceof Error ? sendError.message : "Unknown send error" }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // ── Bulk custom send action (staff-only) ──
    if (action === "bulk-custom") {
      const { recipients, message } = body;
      if (!Array.isArray(recipients) || recipients.length === 0 || typeof message !== "string" || !message.trim()) {
        return new Response(
          JSON.stringify({ error: "Missing recipients or message" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const content = message.trim();
      const results: Array<{ phone: string; success: boolean; error?: string; messageId?: string | null }> = [];
      let token: string;
      try {
        token = await getAuthToken(clientId, apiSecret);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "SMS authentication failed";
        return new Response(
          JSON.stringify({ error: msg }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      for (const recipient of recipients) {
        const rawPhone = typeof recipient?.phone === "string" ? recipient.phone.trim() : "";
        const label = typeof recipient?.name === "string" ? recipient.name.trim() : "";
        if (!rawPhone) {
          results.push({ phone: rawPhone, success: false, error: "Missing phone number" });
          continue;
        }

        const formattedPhone = formatPhone(rawPhone);
        const { data: logEntry } = await supabase.from("sms_log").insert({
          phone_number: formattedPhone,
          message: content,
          sms_type: "custom_bulk",
          status: "pending",
          reference_number: label || null,
        }).select("id").single();
        const logId = logEntry?.id;

        try {
          const sendResponse = await fetch(`${SMSWORX_API_URL}/v1/BulkMessages`, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ messages: [{ content, destination: formattedPhone }] }),
          });

          if (!sendResponse.ok) {
            const sendErr = await sendResponse.text();
            console.error("SMSWorx custom bulk send failed:", sendErr);
            if (logId) await supabase.from("sms_log").update({ status: "failed", error_details: sendErr }).eq("id", logId);
            results.push({ phone: formattedPhone, success: false, error: sendErr });
            continue;
          }

          const sendResult = await sendResponse.json();
          const externalId = sendResult?.costSummary?.eventId || sendResult?.eventId || sendResult?.id || null;
          if (logId) {
            await supabase.from("sms_log").update({
              status: "sent",
              external_message_id: externalId ? String(externalId) : null,
            }).eq("id", logId);
          }
          results.push({ phone: formattedPhone, success: true, messageId: externalId ? String(externalId) : null });
        } catch (sendError) {
          const msg = sendError instanceof Error ? sendError.message : "Unknown send error";
          if (logId) await supabase.from("sms_log").update({ status: "failed", error_details: msg }).eq("id", logId);
          results.push({ phone: formattedPhone, success: false, error: msg });
        }
      }

      const sent = results.filter((r) => r.success).length;
      return new Response(
        JSON.stringify({ success: true, sent, failed: results.length - sent, results }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Bulk send action ──
    if (action === "bulk") {
      const { applicationIds } = body;
      if (!type || !Array.isArray(applicationIds) || applicationIds.length === 0) {
        return new Response(
          JSON.stringify({ error: "Missing type or applicationIds" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const results: SmsResult[] = [];
      for (const id of applicationIds) {
        results.push(await sendSmsToApplication(supabase, clientId, apiSecret, id, type, to));
      }

      const sent = results.filter((r) => r.success).length;
      const failed = results.length - sent;

      return new Response(
        JSON.stringify({ success: true, sent, failed, results }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Single send action ──
    if (!type || !applicationId) {
      return new Response(
        JSON.stringify({ error: "Missing type or applicationId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Anonymous callers may only send the submission-family messages, and only
    // to the parent number already on the application -- no `to` override, no
    // other template. Anything else needs a staff JWT.
    const wantsPhoneOverride = typeof to === "string" && to.trim().length > 0;
    const typeIsAnonSafe = ANON_ALLOWED_TYPES.has(String(type));
    if (!typeIsAnonSafe || wantsPhoneOverride) {
      const denied = callerDenied(await classifyCaller(req));
      if (denied) return denied;
    } else if (await anonSendLimitReached(supabase, applicationId)) {
      return new Response(
        JSON.stringify({ error: "Too many messages have been sent for this application recently. Please try again later." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const result = await sendSmsToApplication(supabase, clientId, apiSecret, applicationId, type, to);

    if (!result.success) {
      const status = result.error === "Application not found" ? 404 : result.error === "No phone number found for parent" ? 400 : 502;
      return new Response(
        JSON.stringify({ error: result.error, details: result.error }),
        { status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ success: true, referenceNumber: result.referenceNumber, messageId: result.messageId }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("SMS edge function error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
