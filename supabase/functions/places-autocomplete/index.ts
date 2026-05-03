// Google Places autocomplete (US restaurants).
// Public function: no JWT required. Uses GOOGLE_PLACES_API_KEY secret.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

async function requireUser(req: Request): Promise<{ ok: true; userId: string } | { ok: false; res: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, res: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }) };
  }
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { ok: false, res: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }) };
  }
  return { ok: true, userId: data.user.id };
}

interface AutocompleteRequest {
  input: string;
  sessionToken?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (!auth.ok) return auth.res;

  try {
    const apiKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
    if (!apiKey) throw new Error("GOOGLE_PLACES_API_KEY not configured");

    const { input, sessionToken } = (await req.json()) as AutocompleteRequest;
    if (!input || input.trim().length < 2) {
      return new Response(JSON.stringify({ predictions: [] }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Places API (New) — Autocomplete
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
      },
      body: JSON.stringify({
        input: input.trim(),
        includedPrimaryTypes: ["restaurant", "cafe", "bar", "bakery", "meal_takeaway"],
        regionCode: "US",
        sessionToken,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error("Places API error", res.status, data);
      return new Response(
        JSON.stringify({ predictions: [], error: data.error?.message ?? "Places API error" }),
        { status: res.status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const placePredictions = (data.suggestions ?? [])
      .map((s: any) => s.placePrediction)
      .filter(Boolean);

    const predictions = await Promise.all(
      placePredictions.map(async (p: any) => {
        const name = p.structuredFormat?.mainText?.text ?? p.text?.text ?? "";
        const fullText: string = p.text?.text ?? "";
        const fallbackAddress = fullText.startsWith(name)
          ? fullText.slice(name.length).replace(/^[,\s]+/, "")
          : (p.structuredFormat?.secondaryText?.text ?? fullText);

        let address = fallbackAddress;
        if (p.placeId) {
          try {
            const detailsRes = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(p.placeId)}`, {
              headers: {
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask": "formattedAddress",
              },
            });

            if (detailsRes.ok) {
              const details = await detailsRes.json();
              address = details.formattedAddress ?? fallbackAddress;
            }
          } catch (detailsError) {
            console.error("Place details lookup failed", detailsError);
          }
        }

        return {
          placeId: p.placeId,
          name,
          secondary: address,
          fullText,
        };
      }),
    );

    return new Response(JSON.stringify({ predictions }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("places-autocomplete error", e);
    return new Response(
      JSON.stringify({ predictions: [], error: e instanceof Error ? e.message : "unknown" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
