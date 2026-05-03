import { supabase } from "@/integrations/supabase/client";
import type { HealthProfile, MealContext, MenuItem, Recommendation, Restaurant } from "@/types/domain";
import { buildSafeRanking } from "./recommendationEngine";

const FN_BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Please log in to continue.");
  }
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
}

export interface PlacePrediction {
  placeId: string;
  name: string;
  secondary: string;
  fullText: string;
}

export async function autocompleteRestaurant(input: string): Promise<PlacePrediction[]> {
  if (!input.trim()) return [];
  const res = await fetch(`${FN_BASE}/places-autocomplete`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ input }),
  });
  if (!res.ok) {
    console.error("autocomplete failed", res.status);
    return [];
  }
  const data = await res.json();
  return data.predictions ?? [];
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally { clearTimeout(t); }
}

export async function fetchRestaurantMenu(opts: { placeId?: string; restaurantName?: string; runId?: string }): Promise<{
  restaurant: Restaurant;
  source: "scrape" | "ai_fallback";
  runId?: string;
}> {
  let res: Response;
  try {
    res = await fetchWithTimeout(`${FN_BASE}/fetch-menu`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify(opts),
    }, 90_000);
  } catch (e: any) {
    if (e?.name === "AbortError") throw new Error("The menu lookup is taking longer than expected. Please try again.");
    throw e;
  }
  if (!res.ok) {
    let msg = `Menu fetch failed (${res.status})`;
    try { const j = await res.clone().json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    throw new Error(msg);
  }
  const json = await res.json();
  console.log("[DISH_TRACE:FETCH_MENU_RESPONSE]", {
    runId: json.runId ?? opts.runId,
    restaurantName: json.restaurant?.name,
    menuItemCount: json.restaurant?.menu?.length ?? 0,
    firstTen: (json.restaurant?.menu ?? []).slice(0, 10).map((m: any) => ({ name: m.name, role: m.role })),
  });
  return json;
}

export async function generateRecommendations(args: {
  profile: HealthProfile;
  mealContext: MealContext;
  restaurant: Restaurant;
  runId?: string;
}): Promise<{ recommendations: Recommendation[]; runId?: string }> {
  const { ranked } = buildSafeRanking(args.restaurant.menu, args.profile, args.mealContext);
  const top = ranked.slice(0, 3);
  console.log("[DISH_TRACE:RANKED_ITEMS]", {
    runId: args.runId,
    top: top.map((r) => ({ name: r.item.name, role: r.item.role, rawScore: r.rawScore })),
  });
  if (top.length === 0) return { recommendations: [], runId: args.runId };

  console.log("[DISH_TRACE:RECOMMEND_REQUEST]", {
    runId: args.runId,
    itemNames: top.map((r) => r.item.name),
  });

  let res: Response;
  try {
    res = await fetchWithTimeout(`${FN_BASE}/recommend`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        profile: args.profile,
        mealContext: args.mealContext,
        restaurantName: args.restaurant.name,
        candidates: top,
        runId: args.runId,
      }),
    }, 45_000);
  } catch (e: any) {
    if (e?.name === "AbortError") throw new Error("Sage took too long to write your picks. Please try again.");
    throw e;
  }
  if (!res.ok) {
    let msg = `Recommendation failed (${res.status})`;
    try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    if (res.status === 402) msg = "AI credits exhausted. Add funds in Settings → Workspace → Usage.";
    throw new Error(msg);
  }
  const data = await res.json();
  const recommendations = (data.recommendations ?? []) as Recommendation[];
  console.log("[DISH_TRACE:RECOMMEND_RESPONSE]", {
    runId: data.runId ?? args.runId,
    itemNames: recommendations.map((r) => r.itemName),
  });
  return { recommendations, runId: data.runId ?? args.runId };
}

export interface AssistantContext {
  profile: HealthProfile | null;
  restaurant?: { name: string; address?: string };
  recommendations?: Recommendation[];
}

export async function streamAssistantReply(args: {
  messages: { role: "user" | "assistant"; content: string }[];
  context: AssistantContext;
  onDelta: (chunk: string) => void;
  onDone: () => void;
}): Promise<void> {
  const resp = await fetch(`${FN_BASE}/assistant`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      messages: args.messages,
      profile: args.context.profile,
      restaurant: args.context.restaurant,
      recommendations: args.context.recommendations,
    }),
  });
  if (!resp.ok || !resp.body) {
    let msg = "Assistant request failed";
    try { const j = await resp.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    if (resp.status === 402) msg = "AI credits exhausted.";
    throw new Error(msg);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = false;

  while (!done) {
    const { done: rd, value } = await reader.read();
    if (rd) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      let line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.startsWith(":") || !line.trim()) continue;
      if (!line.startsWith("data: ")) continue;
      const json = line.slice(6).trim();
      if (json === "[DONE]") { done = true; break; }
      try {
        const parsed = JSON.parse(json);
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) args.onDelta(content);
      } catch {
        buffer = line + "\n" + buffer;
        break;
      }
    }
  }
  args.onDone();
}
