import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

// ── Who may ask ──
// Only the application detail screens call this, and those sit behind the
// admin login. An anonymous caller must never reach it: it would burn AI
// credits and, worse, the documentUrl is fetched by the server.
const STAFF_ROLES = ["admin", "ces", "super_admin"];

async function classifyCaller(req: Request): Promise<"staff" | "user" | "anon"> {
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

    const { data: roles, error: rolesErr } = await createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    )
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

function callerDenied(caller: "staff" | "user" | "anon"): Response | null {
  if (caller === "staff") return null;
  const status = caller === "user" ? 403 : 401;
  const error = caller === "user" ? "Forbidden" : "Unauthorized";
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ── What may be fetched ──
// The server fetches this URL, so it must never be an address of the caller's
// choosing -- that is how a function becomes an internal proxy (SSRF). It may
// only point at a file in this project's own storage bucket, which is the only
// thing the admin screens ever pass.
function isProjectStorageUrl(raw: unknown): boolean {
  if (typeof raw !== "string" || !raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const project = new URL(Deno.env.get("SUPABASE_URL")!);
    if (url.hostname !== project.hostname) return false;
    if (url.port !== project.port) return false;
    return url.pathname.startsWith("/storage/v1/object/");
  } catch {
    return false;
  }
}

function getFileExt(url: string): string {
  try {
    return new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
  } catch {
    return "";
  }
}

function isImage(url: string): boolean {
  try {
    const path = new URL(url).pathname.toLowerCase();
    return IMAGE_EXTENSIONS.some((ext) => path.endsWith(ext));
  } catch {
    return false;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

const systemPrompt = `You are a document verification assistant for a school admissions office. Analyze the uploaded document and extract:
1. The type of document (birth certificate, school report, proof of residence, ID document)
2. Any certification date or stamp date visible on the document
3. Whether the certification appears to be within the last 6 months from today (${new Date().toISOString().split("T")[0]})
4. Any names, ID numbers, or other relevant data visible

Respond in JSON format with this structure:
{
  "documentType": "string",
  "certificationDate": "YYYY-MM-DD or null if not found",
  "isWithin6Months": true/false/null,
  "extractedNames": ["string"],
  "extractedIdNumbers": ["string"],
  "confidence": "high/medium/low",
  "notes": "string with observations"
}`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const denied = callerDenied(await classifyCaller(req));
    if (denied) return denied;

    const { documentUrl } = await req.json();
    if (!documentUrl) {
      return new Response(JSON.stringify({ error: "documentUrl is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!isProjectStorageUrl(documentUrl)) {
      return new Response(
        JSON.stringify({ error: "documentUrl must be a file stored in this project's storage" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const GOOGLE_API_KEY = Deno.env.get("GOOGLE_API_KEY");
    if (!GOOGLE_API_KEY) throw new Error("GOOGLE_API_KEY is not configured");

    // Build the user message content based on file type
    let userContent: any[];
    const ext = getFileExt(documentUrl);

    if (ext === "pdf") {
      // Download PDF and send as inline base64 data — Gemini supports PDFs natively
      const pdfResp = await fetch(documentUrl);
      if (!pdfResp.ok) throw new Error(`Failed to download PDF: ${pdfResp.status}`);
      const pdfBuffer = await pdfResp.arrayBuffer();
      if (pdfBuffer.byteLength > 8 * 1024 * 1024) {
        return new Response(
          JSON.stringify({
            analysis: {
              documentType: "unknown",
              certificationDate: null,
              isWithin6Months: null,
              extractedNames: [],
              extractedIdNumbers: [],
              confidence: "low",
              notes: "Document is too large to analyze (over 8MB). Please upload a smaller file.",
            },
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const base64 = arrayBufferToBase64(pdfBuffer);

      userContent = [
        {
          type: "image_url",
          image_url: { url: `data:application/pdf;base64,${base64}` },
        },
        {
          type: "text",
          text: "Analyze this document for the school admissions verification process. Extract the certification date and verify it is within 6 months.",
        },
      ];
    } else if (isImage(documentUrl)) {
      userContent = [
        { type: "image_url", image_url: { url: documentUrl } },
        {
          type: "text",
          text: "Analyze this document for the school admissions verification process. Extract the certification date and verify it is within 6 months.",
        },
      ];
    } else {
      // Unsupported format
      return new Response(
        JSON.stringify({
          analysis: {
            documentType: "unknown",
            certificationDate: null,
            isWithin6Months: null,
            extractedNames: [],
            extractedIdNumbers: [],
            confidence: "low",
            notes: "Unsupported file format. Please upload a PDF or image (PNG, JPEG, WebP, GIF).",
          },
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GOOGLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add funds." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      return new Response(JSON.stringify({ error: "AI analysis failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiResponse = await response.json();
    const content = aiResponse.choices?.[0]?.message?.content || "";

    let analysis;
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : { raw: content };
    } catch {
      analysis = { raw: content };
    }

    return new Response(JSON.stringify({ analysis }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("analyze-document error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
