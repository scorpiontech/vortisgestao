import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const authHeader = req.headers.get("Authorization");
    if (!supabaseUrl || !serviceRoleKey || !anonKey || !authHeader) {
      return new Response(JSON.stringify({ error: "Sessão ou configuração indisponível" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Verify the caller
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) {
      return new Response(JSON.stringify({ error: "Não autenticado" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { email, password, name, role, group_id } = await req.json();

    if (!email || !password || !name) {
      return new Response(JSON.stringify({ error: "Email, senha e nome são obrigatórios" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const allowedRoles = ["master", "gerente", "vendedor", "caixa"];
    let finalRole = role || "vendedor";
    if (!allowedRoles.includes(finalRole)) {
      return new Response(JSON.stringify({ error: "Função inválida" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Resolve a empresa do chamador: proprietário ou subusuário Master
    const { data: callerMember } = await adminClient
      .from("company_members")
      .select("owner_id, role, active")
      .eq("user_id", caller.id)
      .maybeSingle();

    let ownerId = caller.id;
    if (callerMember) {
      if (!callerMember.active || callerMember.role !== "master") {
        return new Response(JSON.stringify({ error: "Apenas o proprietário ou um Master pode criar usuários" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      ownerId = callerMember.owner_id;
    }

    if (group_id) {
      const { data: group, error: groupError } = await adminClient.from("company_user_groups").select("id, base_role").eq("id", group_id).eq("owner_id", ownerId).maybeSingle();
      if (groupError || !group) {
        return new Response(JSON.stringify({ error: "Grupo inválido para esta empresa" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      finalRole = group.base_role;
    }

    // Create auth user
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: name },
    });

    if (createError) {
      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!newUser.user) throw new Error("Não foi possível criar o usuário");

    // Add to company_members table
    const { error: memberError } = await adminClient
      .from("company_members")
      .insert({
        owner_id: ownerId,
        user_id: newUser.user.id,
        group_id: group_id || null,
        role: finalRole,
        name,
        email,
      });

    if (memberError) {
      // Rollback: delete the created user
      await adminClient.auth.admin.deleteUser(newUser.user.id);
      return new Response(JSON.stringify({ error: memberError.message }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, user_id: newUser.user.id }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
