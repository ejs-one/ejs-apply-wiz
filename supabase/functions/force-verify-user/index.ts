import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "No authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify caller using getClaims
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await callerClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return json({ error: "Unauthorized" }, 401);
    }
    const callerId = claimsData.claims.sub;

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: roleData } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", callerId)
      .in("role", ["admin", "super_admin"])
      .limit(1)
      .maybeSingle();

    if (!roleData) {
      return json({ error: "Only admins can force-verify users" }, 403);
    }

    const { user_id } = await req.json();
    if (!user_id) {
      return json({ error: "user_id is required" }, 400);
    }

    // Force confirm the user's email
    const { data: updated, error } = await adminClient.auth.admin.updateUserById(user_id, {
      email_confirm: true,
    });

    if (error) {
      return json({ error: error.message }, 400);
    }

    // Confirming the e-mail is not the same as approving the account. The
    // profiles trigger owns account_status, so update it here as well or the
    // caller sees {"success":true} while the account stays pending forever.
    const updatedUser = updated?.user;
    if (updatedUser) {
      const fullName = (updatedUser.user_metadata?.full_name as string | undefined) ?? "";
      const { data: existingProfile, error: lookupError } = await adminClient
        .from("profiles")
        .select("id")
        .eq("user_id", user_id)
        .maybeSingle();

      if (lookupError) {
        return json({ error: lookupError.message }, 500);
      }

      if (existingProfile) {
        const { error: profileError } = await adminClient
          .from("profiles")
          .update({ account_status: "approved" })
          .eq("user_id", user_id);
        if (profileError) {
          return json({ error: profileError.message }, 400);
        }
      } else {
        const { error: insertError } = await adminClient.from("profiles").insert({
          id: user_id,
          user_id,
          email: updatedUser.email,
          full_name: fullName,
          account_status: "approved",
        });
        if (insertError) {
          return json({ error: insertError.message }, 400);
        }
      }
    }

    return json({ success: true, account_status: "approved" }, 200);
  } catch (err) {
    return json({ error: err.message }, 500);
  }
});
