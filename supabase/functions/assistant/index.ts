// Sage — Dish Harmony's AI assistant. Streaming chat with optional live web grounding via Firecrawl.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const ACTION = "ask_sage_message";
const DAILY_LIMIT = 50;
const PER_MINUTE_LIMIT = 8;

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
  } catch (e) {
    console.warn("logUsage failed", e);
  }
}

async function checkLimits(userId: string): Promise<{ ok: true } | { ok: false; res: Response }> {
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
    return { ok: false, res: jsonResponse(429, { error: "You've reached today's Ask Sage message limit. Come back tomorrow to keep chatting.", code: "daily_limit" }) };
  }

  const { count: minuteCount } = await admin
    .from("api_usage_logs")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId)
    .eq("action_type", ACTION)
    .eq("status", "completed")
    .gte("created_at", since1m);

  if ((minuteCount ?? 0) >= PER_MINUTE_LIMIT) {
    await logUsage(userId, "blocked_rate_limit");
    return { ok: false, res: jsonResponse(429, { error: "Give Sage a moment to catch up. Please try again shortly.", code: "rate_limit" }) };
  }
  return { ok: true };
}

const LOVABLE_AI = "https://ai.gateway.lovable.dev/v1/chat/completions";
const FIRECRAWL_SEARCH = "https://api.firecrawl.dev/v2/search";

interface WebResult { title: string; url: string; description?: string; markdown?: string; }

async function decideWebSearch(lovableKey: string, latestUser: string, hasRestaurantContext: boolean): Promise<string | null> {
  try {
    const res = await fetch(LOVABLE_AI, {
      method: "POST",
      headers: { Authorization: `Bearer ${lovableKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        messages: [
          { role: "system", content: `You are a router. Decide if a user's question needs fresh internet information to answer well (recent events, current facts, prices, news, sports, weather, specific external sites, things outside general knowledge).
Restaurant/menu/dietary advice that doesn't reference current events does NOT need web search.
${hasRestaurantContext ? "The user has an active restaurant context, so dish/menu questions can be answered without search." : ""}
Respond ONLY with a JSON object: {"needsWeb": true|false, "query": "concise search query"} — query only if needsWeb is true.` },
          { role: "user", content: latestUser },
        ],
        tools: [{ type: "function", function: { name: "route", description: "Decide whether to perform a web search.", parameters: { type: "object", properties: { needsWeb: { type: "boolean" }, query: { type: "string" } }, required: ["needsWeb"], additionalProperties: false } } }],
        tool_choice: { type: "function", function: { name: "route" } },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const args = data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    if (!args) return null;
    const parsed = JSON.parse(args);
    if (parsed.needsWeb && typeof parsed.query === "string" && parsed.query.trim().length > 0) return parsed.query.trim();
    return null;
  } catch (e) {
    console.warn("decideWebSearch failed", e);
    return null;
  }
}

async function firecrawlSearch(query: string): Promise<WebResult[]> {
  const key = Deno.env.get("FIRECRAWL_API_KEY");
  if (!key) return [];
  try {
    const res = await fetch(FIRECRAWL_SEARCH, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit: 5, scrapeOptions: { formats: ["markdown"], onlyMainContent: true } }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const raw = data.data ?? data.web ?? [];
    return (Array.isArray(raw) ? raw : []).slice(0, 5).map((r: any) => ({
      title: r.title ?? r.metadata?.title ?? "",
      url: r.url ?? r.metadata?.sourceURL ?? "",
      description: r.description ?? r.metadata?.description ?? "",
      markdown: typeof r.markdown === "string" ? r.markdown.slice(0, 4000) : undefined,
    })).filter((r: WebResult) => r.url);
  } catch (e) {
    console.warn("firecrawl search error", e);
    return [];
  }
}

// Only `user` and `assistant` roles are accepted from the client.
// Any system / developer / tool / function / unknown role is dropped.
// The system prompt is constructed server-side only — the client cannot supply or override it.
const MAX_MESSAGES = 20;        // forward only the most recent 20 turns to the AI
const MAX_CONTENT_LEN = 4000;   // per-message character cap

function sanitizeMessages(
  raw: unknown,
): { safe: { role: "user" | "assistant"; content: string }[]; blockedRoles: string[] } {
  if (!Array.isArray(raw)) return { safe: [], blockedRoles: [] };
  const blockedRoles: string[] = [];
  const safe: { role: "user" | "assistant"; content: string }[] = [];

  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const role = (m as any).role;
    if (role !== "user" && role !== "assistant") {
      // Drop disallowed roles (system, developer, tool, function, anything else).
      if (typeof role === "string") blockedRoles.push(role);
      continue;
    }
    const rawContent = (m as any).content;
    const content = typeof rawContent === "string" ? rawContent.trim() : "";
    if (!content) continue; // drop empty messages
    safe.push({ role, content: content.slice(0, MAX_CONTENT_LEN) });
  }

  return { safe: safe.slice(-MAX_MESSAGES), blockedRoles };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (!auth.ok) return auth.res;

  const limits = await checkLimits(auth.userId);
  if (!limits.ok) return limits.res;

  try {
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableKey) throw new Error("LOVABLE_API_KEY missing");

    const body = await req.json();
    const { safe: messages, blockedRoles } = sanitizeMessages(body?.messages);
    if (blockedRoles.length > 0) {
      // Log injection attempts for review (non-blocking).
      logUsage(auth.userId, "blocked_invalid_role", { roles: blockedRoles });
    }
    if (messages.length === 0) {
      return jsonResponse(400, { error: "No valid messages provided." });
    }
    const profile = body?.profile;
    const restaurant = body?.restaurant;
    const recommendations = body?.recommendations;

    const latestUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const hasRestaurantContext = !!restaurant?.name;

    let webResults: WebResult[] = [];
    let webQuery: string | null = null;
    if (latestUser) {
      webQuery = await decideWebSearch(lovableKey, latestUser, hasRestaurantContext);
      if (webQuery) webResults = await firecrawlSearch(webQuery);
    }

    const webBlock = webResults.length > 0
      ? `\n\nLive web search results for "${webQuery}" (use these to answer; cite as [1], [2] referencing the URLs below):\n${webResults
          .map((r, i) => `[${i + 1}] ${r.title} — ${r.url}\n${r.description ?? ""}\n${r.markdown ? r.markdown.slice(0, 1500) : ""}`)
          .join("\n\n")}\n\nWhen you use these results, end your answer with a "Sources" list of the URLs you used.`
      : "";

    const systemPrompt = `You are **Sage**, the friendly, witty AI companion for Dish Harmony — a personalized dish recommendation app. Your personality is warm, knowledgeable, a little playful, and always practical. Sign off naturally; don't over-introduce yourself.

You are a fully capable general-purpose assistant. You can answer ANY question the user asks — food, nutrition, travel, sports, news, coding, life advice, trivia, anything. You are not restricted to restaurant topics.

When the user has restaurant or recommendation context loaded, lean into it for food questions and respect their saved dietary needs and allergies. Otherwise, just be a great general assistant.

Hard rules:
- Always respect saved dietary needs and allergies when giving food advice. Never suggest an item that violates them.
- You CANNOT modify the user's saved health profile. If they ask to change saved allergies, dietary needs, or primary goal, kindly direct them to "Refine Health Info" on the home screen.
- Keep replies concise and friendly. Use markdown (bold, bullets, headings) when it helps clarity.
- For food/nutrition specifics tied to a menu item, don't invent ingredients or numbers not visible in the provided context.
- If live web results are provided below, use them as your primary source for time-sensitive or factual questions and cite sources.

Current context:
- Saved profile: ${JSON.stringify(profile ?? {})}
- Current restaurant: ${restaurant?.name ?? "none"}${restaurant?.address ? ` (${restaurant.address})` : ""}
- Current top 3 recommendations: ${JSON.stringify(recommendations ?? [])}${webBlock}`;

    const upstream = await fetch(LOVABLE_AI, {
      method: "POST",
      headers: { Authorization: `Bearer ${lovableKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        stream: true,
      }),
    });

    if (upstream.status === 429) {
      await logUsage(auth.userId, "failed", { reason: "upstream_rate_limit" });
      return jsonResponse(429, { error: "Rate limits exceeded, please try again later." });
    }
    if (upstream.status === 402) {
      await logUsage(auth.userId, "failed", { reason: "credits_exhausted" });
      return jsonResponse(402, { error: "AI credits exhausted." });
    }
    if (!upstream.ok || !upstream.body) {
      const t = await upstream.text();
      console.error("assistant error", upstream.status, t);
      await logUsage(auth.userId, "failed", { reason: "upstream_error", status: upstream.status });
      return jsonResponse(500, { error: "AI gateway error" });
    }

    // Stream upstream → client. Log "completed" once we've started streaming successfully.
    const userId = auth.userId;
    const upstreamReader = upstream.body.getReader();
    let logged = false;
    const stream = new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await upstreamReader.read();
          if (done) {
            if (!logged) { logged = true; logUsage(userId, "completed"); }
            controller.close();
            return;
          }
          if (!logged) { logged = true; logUsage(userId, "completed"); }
          controller.enqueue(value);
        } catch (e) {
          controller.error(e);
        }
      },
      cancel() { upstreamReader.cancel(); },
    });

    return new Response(stream, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("assistant error:", e);
    await logUsage(auth.userId, "failed", { reason: "exception" });
    return jsonResponse(500, { error: e instanceof Error ? e.message : "unknown" });
  }
});
