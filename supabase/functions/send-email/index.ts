import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_URL = "https://api.resend.com/emails";
const EMAIL_TYPE = "approved_notice";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getServiceClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

// Escaping matters here: the body is rendered by the admin UI and forwarded
// verbatim to parents. Without this a stray < or & in the template would break
// the HTML part of the message.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toHtml(text: string): string {
  return (
    '<div style="font-family:Georgia,\'Times New Roman\',serif;font-size:15px;' +
    'line-height:1.6;color:#111;white-space:pre-wrap">' +
    escapeHtml(text) +
    "</div>"
  );
}

interface AuthResult {
  ok: boolean;
  message?: string;
}

// send-sms has no caller check at all, so anyone who knows the URL can trigger
// sends. Email is admin-only: the caller's own JWT is verified against GoTrue,
// then is_admin() decides. Recipients are never taken from the request body.
async function requireAdmin(req: Request): Promise<AuthResult> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { ok: false, message: "Missing Authorization header" };

  const supabase = getServiceClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return { ok: false, message: "Invalid or expired session" };

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin", {
    _user_id: data.user.id,
  });
  if (roleError) return { ok: false, message: "Unable to verify permissions" };
  if (!isAdmin) return { ok: false, message: "Administrator access required" };

  return { ok: true };
}

interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

async function sendViaResend(
  apiKey: string,
  from: string,
  to: string[],
  subject: string,
  text: string
): Promise<SendResult> {
  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to, subject, text, html: toHtml(text) }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    // Resend returns { name, message } on failure, e.g. "validation_error"
    // or "application_id_invalid" when the sending domain is unverified.
    const message =
      payload?.message || payload?.name || JSON.stringify(payload) || `HTTP ${response.status}`;
    console.error("Resend send failed:", response.status, JSON.stringify(payload));
    return { ok: false, error: String(message) };
  }

  return { ok: true, id: payload?.id };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) {
      return json({ error: auth.message }, 403);
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("EMAIL_FROM");
    if (!apiKey || !from) {
      return json(
        { error: "Email service not configured (set RESEND_API_KEY and EMAIL_FROM)" },
        500
      );
    }

    const supabase = getServiceClient();
    const body = await req.json().catch(() => ({}));
    const action = body.action;

    // ── Test send: verify Resend + domain verification before a real batch ──
    if (action === "test") {
      const to = String(body.to ?? "").trim().toLowerCase();
      const subject = String(body.subject ?? "").trim() || "Sunnydale email test";
      const message =
        String(body.message ?? "").trim() ||
        "Test email from Sunnydale Admissions. If you received this, sending is working.";

      if (!EMAIL_RE.test(to)) {
        return json({ error: "Missing or invalid recipient address" }, 400);
      }

      const { data: logEntry } = await supabase
        .from("email_log")
        .insert({
          recipient: to,
          subject,
          message,
          email_type: "test",
          status: "pending",
        })
        .select("id")
        .single();
      const logId = logEntry?.id;

      try {
        const result = await sendViaResend(apiKey, from, [to], subject, message);
        if (!result.ok) {
          if (logId) {
            await supabase
              .from("email_log")
              .update({ status: "failed", error_details: result.error })
              .eq("id", logId);
          }
          return json({ error: result.error, details: result.error }, 502);
        }
        if (logId) {
          await supabase
            .from("email_log")
            .update({ status: "sent", external_message_id: result.id ?? null })
            .eq("id", logId);
        }
        return json({ success: true, messageId: result.id });
      } catch (sendError) {
        const message = sendError instanceof Error ? sendError.message : "Unknown send error";
        if (logId) {
          await supabase
            .from("email_log")
            .update({ status: "failed", error_details: message })
            .eq("id", logId);
        }
        return json({ error: message }, 502);
      }
    }

    // ── Bulk send: recipients are resolved from the database, not the request ──
    if (action === "bulk") {
      const applicationIds = body.applicationIds;
      const subject = String(body.subject ?? "").trim();
      const message = String(body.body ?? body.message ?? "").trim();

      if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
        return json({ error: "Missing applicationIds" }, 400);
      }
      if (!subject || !message) {
        return json({ error: "Missing subject or body" }, 400);
      }

      const { data: apps, error: appError } = await supabase
        .from("applications")
        .select("id, reference_number, parent1, parent2")
        .in("id", applicationIds)
        .is("deleted_at", null);

      if (appError) {
        console.error("Failed to load applications:", appError.message);
        return json({ error: "Failed to load applications" }, 500);
      }

      let sent = 0;
      let failed = 0;
      let skipped = 0;
      const results: Array<Record<string, unknown>> = [];

      for (const app of apps ?? []) {
        const p1 = app.parent1 as Record<string, string> | null;
        const p2 = app.parent2 as Record<string, string> | null;

        const recipients = [
          ...new Set(
            [p1?.email, p2?.email]
              .map((e) => (e ?? "").trim().toLowerCase())
              .filter((e) => EMAIL_RE.test(e))
          ),
        ];

        if (recipients.length === 0) {
          skipped++;
          results.push({
            applicationId: app.id,
            referenceNumber: app.reference_number,
            skipped: "No valid parent email address",
          });
          continue;
        }

        // One log row per recipient, created as pending so a crash still leaves a trace.
        const logIds: string[] = [];
        for (const recipient of recipients) {
          const { data: logEntry } = await supabase
            .from("email_log")
            .insert({
              application_id: app.id,
              reference_number: app.reference_number,
              recipient,
              subject,
              message,
              email_type: EMAIL_TYPE,
              status: "pending",
            })
            .select("id")
            .single();
          if (logEntry?.id) logIds.push(logEntry.id);
        }

        try {
          const result = await sendViaResend(apiKey, from, recipients, subject, message);

          if (result.ok) {
            sent++;
            if (logIds.length > 0) {
              await supabase
                .from("email_log")
                .update({ status: "sent", external_message_id: result.id ?? null })
                .in("id", logIds);
            }
            results.push({
              applicationId: app.id,
              referenceNumber: app.reference_number,
              recipients,
              messageId: result.id,
            });
          } else {
            failed++;
            if (logIds.length > 0) {
              await supabase
                .from("email_log")
                .update({ status: "failed", error_details: result.error })
                .in("id", logIds);
            }
            results.push({
              applicationId: app.id,
              referenceNumber: app.reference_number,
              recipients,
              error: result.error,
            });
          }
        } catch (sendError) {
          failed++;
          const sendErr = sendError instanceof Error ? sendError.message : "Unknown send error";
          if (logIds.length > 0) {
            await supabase
              .from("email_log")
              .update({ status: "failed", error_details: sendErr })
              .in("id", logIds);
          }
          results.push({
            applicationId: app.id,
            referenceNumber: app.reference_number,
            recipients,
            error: sendErr,
          });
        }
      }

      console.log(`Bulk email: sent=${sent} failed=${failed} skipped=${skipped}`);
      return json({ success: true, sent, failed, skipped, results });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("Email edge function error:", error);
    return json({ error: error instanceof Error ? error.message : "Unknown error" }, 500);
  }
});
