import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "No authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await callerClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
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
      return new Response(JSON.stringify({ error: "Only admins can create teachers" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { email, password, full_name, role: requestedRole, staff_type: requestedStaffType } = await req.json();

    if (!email || !password || !full_name) {
      return new Response(JSON.stringify({ error: "email, password, and full_name are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const assignRole: "teacher" | "prefect" =
      requestedRole === "prefect" ? "prefect" : "teacher";
    const staffType: "teaching" | "non_teaching" =
      requestedStaffType === "non_teaching" ? "non_teaching" : "teaching";

    // Try to create user first
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name, signup_role: assignRole },
      // Audit marker: this account was provisioned by an administrator.
      app_metadata: { staff_provisioned: true },
    });

    if (createError) {
      // If user already exists, find them and update instead
      if (createError.message.includes("already been registered")) {
        const { data: { users }, error: listError } = await adminClient.auth.admin.listUsers();
        if (listError) {
          return new Response(JSON.stringify({ error: listError.message }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const existingUser = users.find((u) => u.email === email);
        if (!existingUser) {
          return new Response(JSON.stringify({ error: "User exists but could not be found" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Update the existing user: set password, confirm email, update name
        const { error: updateError } = await adminClient.auth.admin.updateUserById(existingUser.id, {
          password,
          email_confirm: true,
          user_metadata: { full_name },
        });
        if (updateError) {
          return new Response(JSON.stringify({ error: updateError.message }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Ensure profile exists and is approved
        const { data: existingProfile } = await adminClient
          .from("profiles")
          .select("id")
          .eq("user_id", existingUser.id)
          .maybeSingle();

        if (existingProfile) {
          await adminClient
            .from("profiles")
            .update({ full_name, email, account_status: "approved", staff_type: staffType, role: assignRole })
            .eq("user_id", existingUser.id);
        } else {
          await adminClient
            .from("profiles")
            .insert({ id: existingUser.id, user_id: existingUser.id, full_name, email, account_status: "approved", staff_type: staffType, role: assignRole });
        }

        // Ensure correct role exists
        const { data: existingRoles } = await adminClient
          .from("user_roles")
          .select("id, role")
          .eq("user_id", existingUser.id);

        const hasRole = (existingRoles || []).some((r: any) => r.role === assignRole);
        if (!hasRole) {
          await adminClient
            .from("user_roles")
            .insert({ user_id: existingUser.id, role: assignRole });
        }

        return new Response(JSON.stringify({ user: { id: existingUser.id, email: existingUser.email }, updated: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // handle_new_user runs before the Admin API attaches user_metadata, so it
    // can only create the default parent account. Grant the staff role
    // explicitly here — the trigger never assigns teacher/prefect.
    await adminClient
      .from("user_roles")
      .delete()
      .eq("user_id", newUser.user.id)
      .eq("role", "parent");
    const { error: roleError } = await adminClient
      .from("user_roles")
      .insert({ user_id: newUser.user.id, role: assignRole });
    if (roleError) {
      return new Response(JSON.stringify({ error: roleError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient
      .from("profiles")
      .update({ email, full_name, staff_type: staffType, account_status: "approved", role: assignRole })
      .eq("user_id", newUser.user.id);

    return new Response(JSON.stringify({ user: { id: newUser.user.id, email: newUser.user.email } }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
