import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Je sessie ontbreekt. Meld opnieuw aan." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: "De serverfunctie is niet volledig geconfigureerd." }, 500);
  }

  try {
    // Verify the caller's JWT before using the privileged server-side client.
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const actor = userData?.user;
    if (userError || !actor) return jsonResponse({ error: "Je sessie is ongeldig. Meld opnieuw aan." }, 401);

    const body = await request.json().catch(() => null);
    const targetUserId = String(body?.user_id ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
      return jsonResponse({ error: "Ongeldig account-ID." }, 400);
    }
    if (targetUserId === actor.id) {
      return jsonResponse({ error: "Je kunt je eigen beheerdersaccount niet verwijderen." }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: actorProfile, error: actorProfileError } = await adminClient
      .from("profiles")
      .select("role,status")
      .eq("id", actor.id)
      .maybeSingle();
    if (actorProfileError) return jsonResponse({ error: "De beheerdersrechten konden niet worden gecontroleerd." }, 500);
    if (actorProfile?.role !== "admin" || actorProfile?.status !== "approved") {
      return jsonResponse({ error: "Alleen een goedgekeurde beheerder kan spelersaccounts verwijderen." }, 403);
    }

    const { data: targetProfile, error: targetProfileError } = await adminClient
      .from("profiles")
      .select("id,role")
      .eq("id", targetUserId)
      .maybeSingle();
    if (targetProfileError) return jsonResponse({ error: "Het doelaccount kon niet worden gecontroleerd." }, 500);
    if (!targetProfile || targetProfile.role !== "player") {
      return jsonResponse({ error: "Dit spelersaccount bestaat niet of kan niet worden verwijderd." }, 404);
    }

    // Clean up references left by the temporarily disabled messaging feature.
    // These are performed server-side with the service-role client only.
    const { error: messagesError } = await adminClient
      .from("messages")
      .delete()
      .eq("sender_id", targetUserId);
    if (messagesError) return jsonResponse({ error: `Berichten opruimen mislukt: ${messagesError.message}` }, 500);

    const { error: conversationsError } = await adminClient
      .from("conversations")
      .delete()
      .eq("created_by", targetUserId);
    if (conversationsError) return jsonResponse({ error: `Gesprekken opruimen mislukt: ${conversationsError.message}` }, 500);

    const { error: approvalsError } = await adminClient
      .from("profiles")
      .update({ approved_by: null })
      .eq("approved_by", targetUserId);
    if (approvalsError) return jsonResponse({ error: `Goedkeuringsverwijzingen opruimen mislukt: ${approvalsError.message}` }, 500);

    const { error: deleteError } = await adminClient.auth.admin.deleteUser(targetUserId);
    if (deleteError) return jsonResponse({ error: `Supabase kon het account niet verwijderen: ${deleteError.message}` }, 500);

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("admin-delete-user:", error);
    return jsonResponse({ error: "Het account kon niet worden verwijderd. Probeer opnieuw." }, 500);
  }
});
