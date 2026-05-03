// Recommendation engine edge function.
// Receives: profile, mealContext, candidates (already filtered & ranked client-side).
// Returns: AI-generated sommelier-style explanations for the top 3.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const ACTION = "top3_generation";
const DAILY_LIMIT = 7;
const PER_MINUTE_LIMIT = 2;
// Accounts that bypass Top 3 daily/per-minute limits (internal/owner accounts).
const UNLIMITED_USER_IDS = new Set<string>([
  "25c24557-ecf9-47f2-ae30-25b01d31a831",
]);

// Final safety net for uniform dish-name casing in Top 3 cards.
const TITLECASE_LOWERCASE_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "de", "du", "el", "en", "for",
  "in", "la", "le", "of", "on", "or", "the", "to", "vs", "via", "with", "y",
]);
function toTitleCaseDish(input: string): string {
  if (!input) return input;
  const cleaned = input.replace(/\s+/g, " ").trim();
  return cleaned.split(" ").map((word, idx) => {
    if (!word) return word;
    if (/^[A-Z0-9&]{2,4}$/.test(word) && /[A-Z]/.test(word) && !/[aeiouy]/i.test(word)) return word;
    const lower = word.toLowerCase();
    if (idx > 0 && TITLECASE_LOWERCASE_WORDS.has(lower)) return lower;
    return lower.split(/([-/'])/).map((part) => {
      if (part === "-" || part === "/" || part === "'" || !part) return part;
      if (TITLECASE_LOWERCASE_WORDS.has(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    }).join("");
  }).join(" ");
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function requireUser(req: Request): Promise<{ ok: true; userId: string } | { ok: false; res: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, res: jsonResponse(401, { error: "Please log in to continue." }) };
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { ok: false, res: jsonResponse(401, { error: "Please log in to continue." }) };
  return { ok: true, userId: data.user.id };
}

function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

async function logUsage(userId: string, status: string, metadata: Record<string, unknown> = {}) {
  try {
    await adminClient().from("api_usage_logs").insert({ user_id: userId, action_type: ACTION, status, metadata });
  } catch (e) { console.warn("logUsage failed", e); }
}

async function checkLimits(userId: string): Promise<{ ok: true } | { ok: false; res: Response }> {
  if (UNLIMITED_USER_IDS.has(userId)) return { ok: true };
  const admin = adminClient();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const since1m = new Date(Date.now() - 60 * 1000).toISOString();

  const { count: dailyCount } = await admin
    .from("api_usage_logs")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId)
    .eq("action_type", ACTION)
    .eq("status", "completed")
    .gte("created_at", since24h);

  if ((dailyCount ?? 0) >= DAILY_LIMIT) {
    await logUsage(userId, "blocked_daily_limit");
    return { ok: false, res: jsonResponse(429, { error: "You've reached today's limit for Top 3 recommendations. Come back tomorrow for more personalized picks.", code: "daily_limit" }) };
  }

  // Per-minute throttle counts ALL attempts (including blocked) so scripted abuse doesn't get free retries.
  const { count: minuteCount } = await admin
    .from("api_usage_logs")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId)
    .eq("action_type", ACTION)
    .gte("created_at", since1m);

  if ((minuteCount ?? 0) >= PER_MINUTE_LIMIT) {
    await logUsage(userId, "blocked_rate_limit");
    return { ok: false, res: jsonResponse(429, { error: "Give Sage a moment to catch up. Please try again shortly.", code: "rate_limit" }) };
  }
  return { ok: true };
}

const LOVABLE_AI = "https://ai.gateway.lovable.dev/v1/chat/completions";

interface Candidate {
  item: { name: string; description?: string; tags?: string[]; reviewQuotes?: string[]; [key: string]: unknown };
  matchScore: number;
  popularityTier: string;
  popularityNote: string;
}

interface AiRecommendation {
  itemName?: string; pitch?: string; whyWorks?: string[]; headsUp?: string[]; healthierTwist?: string[]; tags?: string[];
}

const GOAL_INSTRUCTION: Record<string, string> = {
  balanced: "Balance protein, vegetables, moderate carbs. Prefer grilled/baked. Penalize deep-fried & creamy.",
  high_protein: "Maximize lean protein. Favor grilled meats, fish, tofu, beans.",
  muscle_gain: "Protein-forward AND calorie-rich. Prefer dishes that pair protein + carbs + healthy fats.",
  weight_loss: "Protein + vegetables + fiber, satisfying without being heavy. Penalize fried/creamy/calorie-dense.",
  blood_sugar: "Lean protein, non-starchy vegetables, fiber. Avoid sweet glazes & heavy refined-carb portions.",
  lower_sodium: "Simple preparation, fewer processed ingredients. Avoid heavy sauces, processed meats, broths.",
  heart_healthy: "Healthy fats (olive oil, avocado, nuts), whole grains, vegetables. Avoid processed meats, fried, very heavy.",
  gut_friendly: "High-fiber vegetables, whole grains, fermented when present. Easy on the stomach — avoid greasy/heavy.",
  more_energy: "Protein + complex carbs + vegetables. Avoid sugar bombs and very heavy comfort food (post-meal crash).",
  anti_inflammatory: "Whole foods, healthy fats, vegetables, whole grains. Avoid processed meats, fried, added sugars.",
};

const PERSONA_VOICE: Record<string, string> = {
  supportive_coach: "Warm and encouraging. Celebrate the choice. Never make the user feel guilty about anything on the menu. Frame trade-offs as gentle nudges.",
  menu_sommelier: "Treat each pick like a tasting recommendation. Use vivid, mouth-watering adjectives the way a great menu does — 'silky', 'charred', 'bright', 'smoky', 'glossy', 'crisp-edged'. Make the food sound delicious without overselling.",
  no_nonsense: "Direct and fact-forward. Short sentences. State why this is the best pick and move on. No fluff.",
  easygoing: "Casual best-friend voice. Conversational, lightly playful, never preachy.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (!auth.ok) return auth.res;

  const limits = await checkLimits(auth.userId);
  if (!limits.ok) return limits.res;

  try {
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableKey) throw new Error("LOVABLE_API_KEY missing");

    const { profile, mealContext, restaurantName, candidates, runId } = await req.json();

    console.log("[DISH_TRACE:RECOMMEND_REQUEST]", {
      runId,
      restaurantName,
      itemNames: Array.isArray(candidates) ? (candidates as Candidate[]).map((c) => c.item?.name) : [],
    });

    if (!candidates || !Array.isArray(candidates) || candidates.length === 0) {
      // Don't count as "completed" — no recommendation result was returned.
      await logUsage(auth.userId, "failed", { reason: "no_candidates" });
      return new Response(
        JSON.stringify({ runId, recommendations: [], message: "No safe items found." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const top = (candidates as Candidate[]).slice(0, 3);

    const tools = [{
      type: "function",
      function: {
        name: "return_recommendations",
        description: "Return rich sommelier-style explanations for the top 3 recommendations.",
        parameters: {
          type: "object",
          properties: {
            recommendations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  itemName: { type: "string" },
                  pitch: { type: "string", description: "1-2 sentence delicious-sounding sell line." },
                  whyWorks: { type: "array", items: { type: "string" }, description: "2-3 specific bullets connecting ingredients/prep to user's goals." },
                  headsUp: { type: "array", items: { type: "string" }, description: "0-2 concise gentle notes." },
                  healthierTwist: { type: "array", items: { type: "string" }, description: "1-2 simple realistic order modifications. Required." },
                  tags: { type: "array", items: { type: "string" }, description: "2-3 short tags." },
                },
                required: ["itemName", "pitch", "whyWorks", "healthierTwist", "tags"],
                additionalProperties: false,
              },
            },
          },
          required: ["recommendations"],
          additionalProperties: false,
        },
      },
    }];

    const goalText = (profile?.primaryGoals ?? []).map((g: string) => GOAL_INSTRUCTION[g]).filter(Boolean).join(" ") || GOAL_INSTRUCTION.balanced;
    const personaKey = profile?.assistantPersona ?? "supportive_coach";
    const voice = PERSONA_VOICE[personaKey] ?? PERSONA_VOICE.supportive_coach;

    const systemPrompt = `You are Dish Harmony's recommendation writer. Your output goes directly under the user's top 3 dish picks at ${restaurantName ?? "this restaurant"}.

VOICE: ${voice}

USER GOALS: ${goalText}
${profile?.foodPreferences?.length ? `FOOD PREFERENCES: ${profile.foodPreferences.join(", ")}` : ""}
${mealContext ? `THIS MEAL: hunger=${mealContext.hungerLevel}, approach=${mealContext.approach}, mood=${mealContext.mood}${mealContext.avoidThisMeal ? `, avoiding: ${mealContext.avoidThisMeal}` : ""}` : ""}

WRITING RULES (strict):
- The 'pitch' must sound like a great menu — sensory, specific, and inviting.
- Do NOT use generic phrases like "delicious option", "great choice", "perfect for you".
- 'whyWorks' must reference SPECIFIC ingredients or preparation methods from the dish description and tie them to the user's goals.
- 'healthierTwist' is REQUIRED — always include 1-2 simple, realistic ordering tweaks. Never skip this.
- Keep everything concise. The user is hungry and reading on a phone.
- These items are already safe for the user's allergies & diet — no need to discuss safety.
- Only reference public/diner praise when reviewQuotes are present on that candidate. Do not invent quotes.
- Treat the engine's ranking (rank 1 first) as final ordering.`;

    const userPayload = {
      restaurantName,
      candidates: top.map((c, i: number) => ({
        rank: i + 1, engineScore: c.matchScore, popularityTier: c.popularityTier, popularityNote: c.popularityNote,
        reviewQuotes: c.item.reviewQuotes ?? [], ...c.item,
      })),
    };

    const res = await fetch(LOVABLE_AI, {
      method: "POST",
      headers: { Authorization: `Bearer ${lovableKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: JSON.stringify(userPayload) }],
        tools,
        tool_choice: { type: "function", function: { name: "return_recommendations" } },
      }),
    });

    if (res.status === 429) {
      await logUsage(auth.userId, "failed", { reason: "upstream_rate_limit" });
      return jsonResponse(429, { error: "Rate limits exceeded, please try again later." });
    }
    if (res.status === 402) {
      await logUsage(auth.userId, "failed", { reason: "credits_exhausted" });
      return jsonResponse(402, { error: "AI credits exhausted." });
    }
    if (!res.ok) {
      const t = await res.text();
      console.error("AI rec error", res.status, t);
      await logUsage(auth.userId, "failed", { reason: "upstream_error", status: res.status });
      throw new Error(`AI error ${res.status}`);
    }

    const data = await res.json();
    const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    let recs: AiRecommendation[] = [];
    if (args) { try { recs = JSON.parse(args).recommendations ?? []; } catch { recs = []; } }

    const finalRecs = top.map((c, i: number) => {
      const ai = recs[i] ?? {};
      const supportSignals = (c.item as { supportSignals?: string[] }).supportSignals ?? [];
      const menuConfidence = (c.item as { menuConfidence?: string }).menuConfidence ?? "low";
      // Dev log per item: surfaces evidence behind each Top 3 pick.
      console.log("[recommend] pick", {
        rank: i + 1,
        item: c.item.name,
        menuConfidence,
        supportSignals,
        hasReviewQuotes: Array.isArray(c.item.reviewQuotes) && c.item.reviewQuotes.length > 0,
        engineScore: c.matchScore,
      });
      return {
        rank: i + 1,
        // Always use the validated MenuItem name. The AI can write copy but it
        // is not allowed to invent or rename dishes that aren't on the menu.
        itemName: toTitleCaseDish(c.item.name),
        matchScore: c.matchScore,
        popularityTier: c.popularityTier,
        popularityNote: c.popularityNote,
        pitch: ai.pitch ?? c.item.description ?? "",
        whyWorks: ai.whyWorks ?? [c.item.description ?? "Aligns with your profile."],
        headsUp: ai.headsUp ?? [],
        healthierTwist: (ai.healthierTwist && ai.healthierTwist.length > 0) ? ai.healthierTwist : ["Ask for any sauces or dressings on the side", "Add a side of vegetables or a small salad"],
        tags: ai.tags ?? (c.item.tags ?? []).slice(0, 3),
        // Only include real review quotes — never fake them. Cards render
        // cleanly without a "What diners say" section when this is empty.
        reviewQuotes: Array.isArray(c.item.reviewQuotes) && c.item.reviewQuotes.length > 0 ? c.item.reviewQuotes : undefined,
      };
    });

    // Successful Top 3 result — log as completed.
    await logUsage(auth.userId, "completed", { restaurantName: restaurantName ?? null, count: finalRecs.length });

    console.log("[DISH_TRACE:RECOMMEND_RESPONSE]", {
      runId,
      itemNames: finalRecs.map((r) => r.itemName),
    });

    return new Response(JSON.stringify({ runId, recommendations: finalRecs }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("recommend error:", e);
    return jsonResponse(500, { error: e instanceof Error ? e.message : "unknown" });
  }
});
