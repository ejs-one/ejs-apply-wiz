import { supabase } from "@/integrations/supabase/client";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

/**
 * Send a request to the send-sms edge function.
 *
 * The function distinguishes the office (test sends, bulk sends, delivery
 * checks, a caller-chosen number, any template) from the anonymous public
 * form, and it does that from the Authorization header. So this helper has to
 * carry the signed-in user's token when there is one -- without it an admin's
 * test SMS would be refused with a 401. When nobody is signed in the
 * publishable key is sent, which is what the public form relies on.
 */
export async function invokeSendSms(payload: Record<string, any>): Promise<any> {
  let bearer = SUPABASE_KEY;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) bearer = token;
  } catch {
    // No session readable (private mode, pre-auth): fall back to the public key.
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/send-sms`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearer}`,
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = await res.text().catch(() => null);
  }

  if (!res.ok) {
    const reason =
      typeof data === "string"
        ? data
        : data?.error || data?.details || data?.message || JSON.stringify(data) || "Unknown error";
    throw new Error(`SMS edge function failed (HTTP ${res.status}): ${reason}`);
  }

  return data;
}
