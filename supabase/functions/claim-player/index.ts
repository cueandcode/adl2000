import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const WORKER_PLAYERS_URL = "https://adl2000-api.nicolasmintjens.workers.dev/?type=spelers";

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
    // Eerst de identiteit verifiëren met de JWT van de aangemelde gebruiker.
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const user = userData?.user;
    if (userError || !user) return jsonResponse({ error: "Je sessie is ongeldig. Meld opnieuw aan." }, 401);
    if (!user.email_confirmed_at) {
      return jsonResponse({ error: "Bevestig eerst je e-mailadres." }, 403);
    }

    const body = await request.json().catch(() => null);
    const playerId = String(body?.player_id ?? "").trim();
    if (!/^\d{1,12}$/.test(playerId)) {
      return jsonResponse({ error: "Ongeldig ADL-speler-ID." }, 400);
    }

    // Haal de officiële gegevens server-side op. Naam, ploeg en afdeling
    // uit de browser of Auth-metadata worden bewust niet vertrouwd.
    const playersResponse = await fetch(WORKER_PLAYERS_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!playersResponse.ok) {
      return jsonResponse({ error: "De officiële ADL-spelerslijst is tijdelijk niet beschikbaar." }, 502);
    }
    const playersData = await playersResponse.json();
    if (!Array.isArray(playersData?.spelers)) {
      return jsonResponse({ error: "De officiële ADL-spelerslijst heeft een onverwacht formaat." }, 502);
    }

    const officialPlayer = playersData.spelers.find(
      (player: Record<string, unknown>) => String(player?.id ?? "") === playerId,
    );
    if (!officialPlayer) {
      return jsonResponse({ error: "Deze speler staat niet (meer) in de officiële ADL-spelerslijst." }, 404);
    }

    // Alleen de server gebruikt de service-role key. De gebruiker-ID komt
    // uitsluitend uit de geverifieerde Supabase-sessie.
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: claimError } = await adminClient.rpc("claim_player_validated", {
      p_user_id: user.id,
      p_player_id: String(officialPlayer.id),
      p_player_name: String(officialPlayer.naam ?? "").trim(),
      p_team_name: String(officialPlayer.team ?? "").trim(),
      p_division: String(officialPlayer.afdeling ?? "").trim(),
    });
    if (claimError) {
      const message = /duplicate|unique/i.test(claimError.message)
        ? "Deze ADL-speler is al aan een ander account gekoppeld."
        : claimError.message;
      return jsonResponse({ error: message }, 409);
    }

    return jsonResponse({ ok: true, player_id: playerId });
  } catch (error) {
    console.error("claim-player:", error);
    return jsonResponse({ error: "De spelerskoppeling kon niet worden gecontroleerd. Probeer later opnieuw." }, 500);
  }
});
