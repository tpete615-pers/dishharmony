// fetch-menu — dish_evidence_v1 pipeline
//
// Philosophy (Nov 2026 pivot):
//   We no longer try to perfectly reconstruct a restaurant's full menu before
//   making recommendations. Instead, we discover SPECIFIC, evidence-backed
//   dishes that real sources actually mention for this restaurant, validate
//   that each candidate is a plausible orderable dish, score the evidence,
//   and hand the result to the existing recommendation engine in the same
//   shape it already consumes.
//
// Pipeline:
//   1) resolveRestaurantIdentity — Google Places anchor (name, websiteUri,
//      rating, reviews). This is the only restaurant-identification source.
//   2) discoverEvidenceSources — bounded candidate URLs on the official host
//      (incl. PDFs and embedded ordering providers like Toast/Popmenu/Square/
//      BentoBox).
//   3) retrieveSourceText — Firecrawl scrape (≤3 calls, official host only).
//   4) extractDishCandidates — AI extracts SPECIFIC dish strings per source.
//   5) validateDishCandidate — reject categories, marketing copy, page
//      chrome, beverages, etc.
//   6) mergeDuplicateDishCandidates — normalize and merge same dishes.
//   7) scoreDishEvidence — evidenceScore by source kind + multi-source bonus.
//   8) Real-review attachment — only real Google review snippets, only for
//      validated dishes. Never invent reviews.
//
// The response shape is identical to before so the recommendation engine,
// the recommend edge function, and the UI cards do not need changes.
//
// Response shape:
//   { restaurant: { ...identity, menu: MenuItem[], reviewQuotes: ReviewQuote[],
//                   menuSource, menuConfidence, ... },
//     source: "scrape" | "ai_fallback" }

const DISH_EVIDENCE_PIPELINE_V1 = true; // internal feature flag for rollback
const PIPELINE_VERSION = "dish_evidence_v1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v2";
const LOVABLE_AI = "https://ai.gateway.lovable.dev/v1/chat/completions";

// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

interface FetchMenuRequest {
  placeId?: string;
  restaurantName?: string;
  runId?: string;
}

type EvidenceKind =
  | "official_menu_exact_match"
  | "official_pdf_exact_match"
  | "official_ordering_provider_match"
  | "delivery_menu_match"
  | "official_site_featured_item"
  | "article_or_web_explicit_mention"
  | "review_explicit_mention"
  | "search_snippet_explicit_mention"
  | "weak_contextual_mention"
  // Search-evidence fallback kinds (used only when official path fails)
  | "ordering_provider_match"
  | "official_site_snippet_match"
  | "search_result_exact_dish_mention";

const EVIDENCE_WEIGHT: Record<EvidenceKind, number> = {
  official_menu_exact_match: 10,
  official_pdf_exact_match: 10,
  official_ordering_provider_match: 8,
  ordering_provider_match: 7,
  delivery_menu_match: 6,
  official_site_featured_item: 5,
  official_site_snippet_match: 5,
  article_or_web_explicit_mention: 4,
  review_explicit_mention: 3, // capped to 6 total per dish
  search_result_exact_dish_mention: 2,
  search_snippet_explicit_mention: 2,
  weak_contextual_mention: 0,
};

interface EvidenceItem {
  kind: EvidenceKind;
  sourceUrl?: string;
  snippet?: string;
  confidence: "high" | "medium" | "low";
}

interface DishCandidate {
  name: string;            // Title-cased display name
  normalizedName: string;  // lowercase a-z0-9, used for merging
  description?: string;
  category?: string;
  tags?: string[];
  evidence: EvidenceItem[];
  reviewQuotes: string[];  // real Google review snippets only
  evidenceScore: number;
}

interface MenuItemOut {
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
  popularity?: number;
  reviewMentions?: number;
  reviewQuotes?: string[];
  menuConfidence?: "high" | "medium" | "medium_low" | "low";
  supportSignals?: string[];
  // Role tag attached during ranking — surfaces the backend's role-aware
  // classification to the client so the engine doesn't override it.
  role?: "main_meal" | "small_plate" | "side" | "sauce" | "dessert" | "beverage" | "add_on" | "unknown";
}

interface GooglePlaceReview { rating?: number; text?: { text?: string }; originalText?: { text?: string }; }
interface GooglePlaceDetails { reviews?: GooglePlaceReview[]; rating?: number; userRatingCount?: number; }
interface ReviewBlock { id: string; source: string; text: string; }

// --------------------------------------------------------------------------
// Auth
// --------------------------------------------------------------------------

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

// --------------------------------------------------------------------------
// HTTP helpers
// --------------------------------------------------------------------------

async function fetchJsonWithTimeout(url: string, init: RequestInit, ms: number): Promise<{ ok: boolean; status: number; data: any; aborted?: boolean } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    let data: any = null;
    try { data = await res.json(); } catch { /* ignore */ }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    const msg = (e as Error).message ?? "";
    const aborted = (e as Error).name === "AbortError" || /aborted/i.test(msg);
    console.warn("[fetch-menu] fetchJsonWithTimeout failed", url, msg);
    return { ok: false, status: 0, data: null, aborted };
  } finally { clearTimeout(t); }
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal });
  } catch { return null; }
  finally { clearTimeout(t); }
}

// --------------------------------------------------------------------------
// 1) resolveRestaurantIdentity
// --------------------------------------------------------------------------

async function placeDetails(placeId: string, apiKey: string): Promise<GooglePlaceDetails & { displayName?: { text?: string }; formattedAddress?: string; websiteUri?: string; primaryTypeDisplayName?: { text?: string }; location?: { latitude?: number; longitude?: number } } | null> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    headers: {
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": [
        "id", "displayName", "formattedAddress", "websiteUri",
        "primaryTypeDisplayName", "location", "rating", "userRatingCount",
        "reviews.rating", "reviews.text", "reviews.originalText", "reviews.authorAttribution",
      ].join(","),
    },
  });
  if (!res.ok) {
    console.error("[fetch-menu] place details error", res.status, await res.text());
    return null;
  }
  return await res.json();
}

function cleanReviewText(text: string): string {
  return text
    .replace(/\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/^(review|rating)[:\s-]+/i, "")
    .trim();
}

function googleReviewBlocks(details: GooglePlaceDetails): ReviewBlock[] {
  const reviews = Array.isArray(details?.reviews) ? details.reviews : [];
  return reviews
    .map((r, index) => {
      const text = r?.text?.text ?? r?.originalText?.text ?? "";
      const cleaned = cleanReviewText(text);
      return cleaned.length >= 40 ? { id: `google-${index + 1}`, source: "Google", text: cleaned } : null;
    })
    .filter(Boolean) as ReviewBlock[];
}

// --------------------------------------------------------------------------
// 2) discoverEvidenceSources
// --------------------------------------------------------------------------

const SOCIAL_DOMAINS = new Set([
  "facebook.com", "m.facebook.com", "instagram.com", "twitter.com", "x.com",
  "tiktok.com", "yelp.com", "tripadvisor.com", "doordash.com", "ubereats.com",
  "grubhub.com", "google.com", "maps.google.com", "places.google.com",
]);

// Embedded ordering / menu providers: when a restaurant's site links to one
// of these hosts, we treat the linked page as official-equivalent evidence.
const ORDERING_PROVIDER_HOSTS = [
  "toasttab.com", "popmenu.com", "bentobox", "square.site", "squareup.com",
  "clover.com", "chownow.com", "olo.com", "ordering.app",
];

function isOrderingProviderUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return ORDERING_PROVIDER_HOSTS.some((p) => host.includes(p));
  } catch { return false; }
}

function isPdfUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (/\.pdf($|\?)/i.test(u.pathname)) return true;
    if (/\/menu\.pdf|\/menus?\/.*\.pdf|\/wp-content\/uploads\/.+\.pdf/i.test(u.pathname)) return true;
    return false;
  } catch { return false; }
}

function domainFromWebsite(website: string): string | null {
  try {
    const u = new URL(website.startsWith("http") ? website : `https://${website}`);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (SOCIAL_DOMAINS.has(host)) return null;
    return host;
  } catch { return null; }
}

function isOfficialUrl(url: string, officialHost: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return host === officialHost || host.endsWith(`.${officialHost}`);
  } catch { return false; }
}

function looksLikeMenuPath(url: string): boolean {
  try {
    const path = new URL(url).pathname.toLowerCase();
    return /\b(menu|menus|food|dinner|lunch|brunch|breakfast|eats?|order)\b/.test(path);
  } catch { return false; }
}

const COMMON_MENU_PATHS = [
  "/menu", "/menus", "/menu/", "/our-menu", "/food",
  "/dinner-menu", "/lunch-menu", "/order", "/order-online",
];

function scoreCandidateUrl(url: string): number {
  let score = 0;
  let path = "";
  let segments = 0;
  try {
    const u = new URL(url);
    path = u.pathname.toLowerCase();
    segments = path.split("/").filter(Boolean).length;
  } catch { return 0; }
  if (/\b(menu|menus|food|dinner|lunch|brunch|breakfast)\b/.test(path)) score += 5;
  if (isPdfUrl(url)) score += 4;
  if (isOrderingProviderUrl(url)) score += 5;
  if (segments <= 2) score += 2;
  if (/\b(gift|event|private|catering|hours|about|contact|press|career|jobs|rewards|app)\b/.test(path)) score -= 4;
  if (/\b(drink|drinks|wine|bar|cocktail)\b/.test(path) && !/\b(menu|food|dinner|lunch|brunch)\b/.test(path)) score -= 2;
  return score;
}

interface ScoredCandidate { url: string; score: number; isPdf: boolean; isOrderingProvider: boolean; }

// Request-scoped Firecrawl rate-limit + identity context.
interface FcCtx {
  rateLimited: boolean;
  degraded: boolean;          // set when Firecrawl repeatedly times out / 5xx's
  failures: number;           // count of consecutive failures
  startedAt: number;          // request start ms
  budgetMs: number;           // total time we're willing to spend on Firecrawl
  placeId?: string;
  name?: string;
}

const FC_BUDGET_MS = 35000;       // global Firecrawl time budget
const FC_FAILURE_THRESHOLD = 3;   // mark degraded after this many consecutive failures

function fcShouldSkip(ctx: FcCtx): boolean {
  if (ctx.rateLimited || ctx.degraded) return true;
  if (Date.now() - ctx.startedAt > ctx.budgetMs) {
    if (!ctx.degraded) {
      ctx.degraded = true;
      console.warn("[DISH_DISCOVERY:FIRECRAWL_BUDGET_EXCEEDED]", {
        placeId: ctx.placeId, name: ctx.name, elapsedMs: Date.now() - ctx.startedAt, budgetMs: ctx.budgetMs,
      });
    }
    return true;
  }
  return false;
}

function fcNoteFailure(ctx: FcCtx, op: string, url: string, reason: string) {
  ctx.failures++;
  if (ctx.failures >= FC_FAILURE_THRESHOLD && !ctx.degraded) {
    ctx.degraded = true;
    console.warn("[DISH_DISCOVERY:FIRECRAWL_DEGRADED]", {
      placeId: ctx.placeId, name: ctx.name, operation: op, url, reason, failures: ctx.failures,
    });
  }
}

function fcNoteSuccess(ctx: FcCtx) {
  ctx.failures = 0;
}

async function firecrawlMap(url: string, fcKey: string, ctx: FcCtx, search?: string, limit = 50): Promise<string[]> {
  if (fcShouldSkip(ctx)) return [];
  const out = await fetchJsonWithTimeout(`${FIRECRAWL_BASE}/map`, {
    method: "POST",
    headers: { Authorization: `Bearer ${fcKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url, search, limit, includeSubdomains: false }),
  }, 8000);
  if (!out) return [];
  const { ok, status, data, aborted } = out;
  if (status === 429) {
    ctx.rateLimited = true;
    console.warn("[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT]", { placeId: ctx.placeId, name: ctx.name, url, operation: "map", status: 429 });
    return [];
  }
  if (aborted) { fcNoteFailure(ctx, "map", url, "timeout"); return []; }
  if (!ok) { console.error("[fetch-menu] firecrawl map err", status); fcNoteFailure(ctx, "map", url, `status_${status}`); return []; }
  fcNoteSuccess(ctx);
  const links: string[] = Array.isArray(data?.links) ? data.links
    : Array.isArray(data?.data?.links) ? data.data.links
    : [];
  return links.filter(Boolean);
}

async function discoverEvidenceSources(websiteUri: string, fcKey: string | undefined, ctx: FcCtx): Promise<{ ranked: ScoredCandidate[]; officialHost: string | null }> {
  const officialHost = domainFromWebsite(websiteUri);
  if (!officialHost) {
    return { ranked: [], officialHost: null };
  }

  const root = (() => {
    try { const u = new URL(websiteUri.startsWith("http") ? websiteUri : `https://${websiteUri}`); return `${u.protocol}//${u.host}`; }
    catch { return `https://${officialHost}`; }
  })();

  const seen = new Set<string>();
  const candidates: string[] = [];
  const push = (u: string) => { if (!seen.has(u)) { seen.add(u); candidates.push(u); } };

  push(websiteUri.startsWith("http") ? websiteUri : `https://${websiteUri}`);
  for (const p of COMMON_MENU_PATHS) push(`${root}${p}`);

  if (fcKey && !ctx.rateLimited) {
    for (const term of ["menu", "food"]) {
      if (ctx.rateLimited) break;
      try {
        const links = await firecrawlMap(root, fcKey, ctx, term, 100);
        for (const link of links) {
          const officialFamily = isOfficialUrl(link, officialHost);
          const provider = isOrderingProviderUrl(link);
          if (!officialFamily && !provider) continue;
          if (officialFamily && !looksLikeMenuPath(link) && !isPdfUrl(link)) continue;
          push(link);
        }
      } catch (e) {
        console.warn("[fetch-menu] firecrawl map failed (non-fatal)", term, (e as Error).message);
      }
    }
  }

  const ranked: ScoredCandidate[] = candidates
    .filter((u) => isOfficialUrl(u, officialHost) || isOrderingProviderUrl(u))
    .map((u) => ({
      url: u,
      score: scoreCandidateUrl(u),
      isPdf: isPdfUrl(u),
      isOrderingProvider: isOrderingProviderUrl(u),
    }))
    .sort((a, b) => b.score - a.score);

  return { ranked, officialHost };
}

// --------------------------------------------------------------------------
// 3) retrieveSourceText
// --------------------------------------------------------------------------

async function firecrawlScrape(url: string, fcKey: string, ctx: FcCtx): Promise<string | null> {
  if (fcShouldSkip(ctx)) return null;
  const timeout = isPdfUrl(url) ? 15000 : 10000;
  const out = await fetchJsonWithTimeout(`${FIRECRAWL_BASE}/scrape`, {
    method: "POST",
    headers: { Authorization: `Bearer ${fcKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
  }, timeout);
  if (!out) return null;
  const { ok, status, data, aborted } = out;
  if (status === 429) {
    ctx.rateLimited = true;
    console.warn("[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT]", { placeId: ctx.placeId, name: ctx.name, url, operation: "scrape", status: 429 });
    return null;
  }
  if (aborted) { fcNoteFailure(ctx, "scrape", url, "timeout"); return null; }
  if (!ok) { console.error("[fetch-menu] firecrawl scrape err", status, url); fcNoteFailure(ctx, "scrape", url, `status_${status}`); return null; }
  fcNoteSuccess(ctx);
  return data?.markdown ?? data?.data?.markdown ?? null;
}

// Narrow JS-rendered retry. Used at most once per run, only on an official
// menu-pathed URL whose plain scrape returned empty/too-short markdown
// (a strong indicator of a JS-rendered SPA menu). Tight 12s budget so a
// failure does not meaningfully extend overall runtime.
async function firecrawlScrapeRendered(url: string, fcKey: string, ctx: FcCtx): Promise<string | null> {
  if (fcShouldSkip(ctx)) return null;
  const out = await fetchJsonWithTimeout(`${FIRECRAWL_BASE}/scrape`, {
    method: "POST",
    headers: { Authorization: `Bearer ${fcKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      formats: ["markdown"],
      onlyMainContent: true,
      waitFor: 2500,
    }),
  }, 12000);
  if (!out) return null;
  const { ok, status, data, aborted } = out;
  if (status === 429) {
    ctx.rateLimited = true;
    console.warn("[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT]", { placeId: ctx.placeId, name: ctx.name, url, operation: "scrape_rendered", status: 429 });
    return null;
  }
  if (aborted) { fcNoteFailure(ctx, "scrape_rendered", url, "timeout"); return null; }
  if (!ok) { console.error("[fetch-menu] firecrawl scrape_rendered err", status, url); fcNoteFailure(ctx, "scrape_rendered", url, `status_${status}`); return null; }
  fcNoteSuccess(ctx);
  return data?.markdown ?? data?.data?.markdown ?? null;
}

// --------------------------------------------------------------------------
// 4) extractDishCandidates — AI per source
// --------------------------------------------------------------------------

interface RawCandidate {
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
}

async function aiExtractDishesFromMenuText(restaurantName: string, sourceUrl: string, markdown: string, lovableKey: string): Promise<RawCandidate[]> {
  const truncated = markdown.length > 12000 ? markdown.slice(0, 12000) : markdown;
  const tools = [{
    type: "function",
    function: {
      name: "return_dishes",
      description: "Return SPECIFIC orderable dish names that appear in the source text.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Specific dish name as written in the source. Not a category, not a marketing line." },
                description: { type: "string" },
                category: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
              },
              required: ["name"],
              additionalProperties: false,
            },
          },
        },
        required: ["items"],
        additionalProperties: false,
      },
    },
  }];

  const res = await fetch(LOVABLE_AI, {
    method: "POST",
    headers: { Authorization: `Bearer ${lovableKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: [
          "Extract specific, orderable dish names that appear in the source text.",
          "Rules:",
          "- Each item must be a real, specific dish that a diner could order (e.g. 'Spicy Chicken Sandwich', 'Pomegranate Molasses BBQ Half Chicken', 'Grilled Nuggets', 'Salmon Crudo').",
          "- DO NOT return categories or generic words ('chicken', 'salad', 'breakfast', 'seafood', 'sandwich').",
          "- DO NOT return marketing copy or sentences ('Satisfy Your Thirst', 'Earn Points', 'From Grilled Nuggets to Fruit Cups').",
          "- DO NOT return page chrome ('Menu', 'About', 'Order Now', 'Gift Cards').",
          "- DO NOT invent items not in the source.",
          "- DO NOT include beverages (drinks, cocktails, wine, beer, coffee, tea, juice, soda, lemonade).",
          "- Tag each: grilled/fried/baked, vegetarian/vegan, gluten_free/dairy_free, high_protein, lower_carb, lower_sodium, contains_nuts, spicy when clearly implied.",
          "- If the source doesn't contain a real menu, return an empty list.",
        ].join("\n") },
        { role: "user", content: `Restaurant: ${restaurantName}\nSource URL: ${sourceUrl}\n\nSource text:\n${truncated}` },
      ],
      tools,
      tool_choice: { type: "function", function: { name: "return_dishes" } },
    }),
  });
  if (!res.ok) { console.error("[fetch-menu] AI extract error", res.status); return []; }
  const data = await res.json();
  const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) return [];
  try { return (JSON.parse(args).items ?? []) as RawCandidate[]; } catch { return []; }
}

async function aiExtractDishesFromReviews(restaurantName: string, reviewBlocks: ReviewBlock[], lovableKey: string): Promise<{ dish: string; reviewIds: string[] }[]> {
  if (reviewBlocks.length === 0) return [];
  const tools = [{
    type: "function",
    function: {
      name: "return_review_dishes",
      description: "Return specific dishes diners explicitly name and praise.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                dish: { type: "string", description: "Specific dish name as it appears in the review." },
                reviewIds: { type: "array", items: { type: "string" } },
              },
              required: ["dish", "reviewIds"],
              additionalProperties: false,
            },
          },
        },
        required: ["items"],
        additionalProperties: false,
      },
    },
  }];
  const formatted = reviewBlocks.slice(0, 30).map((b) => `ID: ${b.id}\nSource: ${b.source}\nText: ${b.text}`).join("\n---\n");
  const res = await fetch(LOVABLE_AI, {
    method: "POST",
    headers: { Authorization: `Bearer ${lovableKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: [
          "Extract SPECIFIC dishes that diners explicitly name and praise in reviews.",
          "Rules:",
          "- Only specific dishes (e.g. 'Lobster Roll', 'Pan-Seared Salmon'). Never generic words ('seafood', 'sandwich', 'sides', 'great food').",
          "- Only positive mentions.",
          "- Return the exact reviewIds whose text praises the dish — never paraphrase, summarize, or invent text.",
          "- If no specific dish is praised, return an empty list.",
          "- Never include beverages.",
        ].join("\n") },
        { role: "user", content: `Restaurant: ${restaurantName}\n\nReviews:\n${formatted}` },
      ],
      tools,
      tool_choice: { type: "function", function: { name: "return_review_dishes" } },
    }),
  });
  if (!res.ok) { console.error("[fetch-menu] AI review-dish error", res.status); return []; }
  const data = await res.json();
  const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) return [];
  try { return (JSON.parse(args).items ?? []) as { dish: string; reviewIds: string[] }[]; } catch { return []; }
}

// --------------------------------------------------------------------------
// 5) validateDishCandidate — strict, restaurant-agnostic discipline
// --------------------------------------------------------------------------

const BEVERAGE_NAME_RE = /\b(latte|cappuccino|espresso|macchiato|americano|mocha|cortado|cold brew|matcha|chai|kombucha|lemonade|iced tea|sweet tea|hot tea|hot chocolate|cocoa|milkshake|smoothie|frappe|frappuccino|soda|cola|coke|pepsi|sprite|fanta|root beer|ginger ale|tonic|seltzer|sparkling water|mineral water|juice|nectar|lassi|horchata|aguas? fresca|margarita|mojito|martini|negroni|old fashioned|manhattan|daiquiri|sangria|spritz|aperol|champagne|prosecco|cava|rosé|red wine|white wine|chardonnay|sauvignon|cabernet|merlot|pinot|riesling|malbec|shiraz|tempranillo|ipa|lager|pilsner|stout|porter|cider|whiskey|bourbon|tequila|mezcal|vodka|gin|rum|scotch|brandy|cognac|sunjoy)\b/i;
const BEVERAGE_STANDALONE_RE = /^(coffee|tea|water|milk|juice|soda|wine|beer|cocktail|drink|drinks|beverage|beverages)s?$/i;

const GENERIC_SINGLE_WORDS = new Set([
  "chicken", "beef", "steak", "pork", "fish", "shrimp", "salmon", "tuna",
  "salad", "soup", "burger", "sandwich", "pasta", "rice", "noodles", "noodle",
  "appetizer", "appetizers", "entree", "entrees", "dessert", "desserts",
  "breakfast", "lunch", "dinner", "brunch", "seafood", "vegetables", "veggies",
  "sides", "side", "starters", "starter", "mains", "main", "specials", "special",
  "favorites", "options", "kids", "menu",
]);

const MARKETING_VERBS = /\b(order|earn|satisfy|try|click|tap|enjoy|discover|explore|join|sign up|learn|view|see|browse|shop|buy|get|grab|go green|go|let|start|come|visit|book)\b/i;
const MARKETING_NOUNS = /\b(options|favorites|points|rewards|deals|offers|coupon|gift card|gift cards|app|delivery|catering|now|today|hours|location|locations|menu|home|about|careers|press|privacy|terms|contact|history|story|inc\.?|llc\.?|©|™)\b/i;
const PERSON_SIGNATURE_RE = /\b\d{4}\s*[-–—]\s*\d{4}\b/; // "1921-2014"

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().replace(/\s+/g, " ");
}

function tokenCount(s: string): number {
  return normalize(s).split(/\s+/).filter(Boolean).length;
}

function isAllUpper(s: string): boolean {
  const letters = s.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
}

// A small allowlist of single-word dish names that are specific enough.
const SINGLE_WORD_DISH_ALLOWLIST = new Set([
  "carbonara", "bibimbap", "bouillabaisse", "ratatouille", "moussaka",
  "paella", "risotto", "ramen", "pho", "udon", "tonkatsu", "katsu",
  "biryani", "shawarma", "falafel", "kebab", "souvlaki", "gyro",
  "empanada", "empanadas", "tacos", "burrito", "quesadilla", "enchilada",
  "lasagna", "gnocchi", "pierogi", "samosa", "dosa", "khachapuri",
]);

function validateDishCandidate(raw: RawCandidate): { ok: true; cleaned: { name: string; description?: string; category?: string; tags?: string[] } } | { ok: false; reason: string } {
  if (!raw?.name) return { ok: false, reason: "empty" };
  let name = String(raw.name).trim();
  // Strip leading "1." / "•" / "-" / pricing tails
  name = name.replace(/^[\s•\-\*\d\.\)]+/, "").replace(/\s*\$\s*\d.*$/, "").trim();
  if (!name) return { ok: false, reason: "empty" };

  if (!/[A-Za-z]/.test(name)) return { ok: false, reason: "no_letters" };

  const norm = normalize(name);
  if (!norm) return { ok: false, reason: "empty_norm" };

  const tokens = norm.split(" ");
  if (tokens.length > 8) return { ok: false, reason: "too_long_sentence" };

  if (isAllUpper(name) && tokens.length > 5) return { ok: false, reason: "shouty_marketing" };

  // Beverages out
  if (BEVERAGE_STANDALONE_RE.test(name.trim())) return { ok: false, reason: "beverage_standalone" };
  if (BEVERAGE_NAME_RE.test(name)) return { ok: false, reason: "beverage" };
  const tags = (raw.tags ?? []).map((t) => String(t).toLowerCase());
  if (tags.some((t) => /beverage|drink|cocktail|wine|beer|coffee|tea|juice|soda/.test(t))) return { ok: false, reason: "beverage_tag" };

  // Reject marketing verbs/nouns
  if (MARKETING_VERBS.test(name)) return { ok: false, reason: "marketing_verb" };
  if (MARKETING_NOUNS.test(name)) return { ok: false, reason: "marketing_noun" };
  if (PERSON_SIGNATURE_RE.test(name)) return { ok: false, reason: "person_signature" };

  // Single-word names: reject unless they're on the small dish allowlist.
  if (tokens.length === 1) {
    if (!SINGLE_WORD_DISH_ALLOWLIST.has(tokens[0])) return { ok: false, reason: "single_generic_word" };
  }

  // Reject names that are pure generic categories (e.g. "Chicken Salad" is OK,
  // but "Salad" alone or "Healthy Options" is not).
  if (tokens.length <= 2 && tokens.every((t) => GENERIC_SINGLE_WORDS.has(t))) {
    return { ok: false, reason: "all_generic_tokens" };
  }

  // Title case it for storage/display.
  const cleanedName = toTitleCase(name);
  return { ok: true, cleaned: { name: cleanedName, description: raw.description, category: raw.category, tags: raw.tags } };
}

// --------------------------------------------------------------------------
// Title case
// --------------------------------------------------------------------------

const TITLECASE_LOWERCASE_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "de", "du", "el", "en", "for",
  "in", "la", "le", "of", "on", "or", "the", "to", "vs", "via", "with", "y",
]);

function toTitleCase(input: string): string {
  if (!input) return input;
  const cleaned = input.replace(/\s+/g, " ").trim();
  const words = cleaned.split(" ");
  return words
    .map((word, idx) => {
      if (!word) return word;
      if (/^[A-Z0-9&]{2,4}$/.test(word) && /[A-Z]/.test(word) && !/[aeiouy]/i.test(word)) {
        return word;
      }
      const lower = word.toLowerCase();
      if (idx > 0 && TITLECASE_LOWERCASE_WORDS.has(lower)) return lower;
      return lower
        .split(/([-/'])/)
        .map((part) => {
          if (part === "-" || part === "/" || part === "'") return part;
          if (!part) return part;
          if (TITLECASE_LOWERCASE_WORDS.has(part)) return part;
          return part.charAt(0).toUpperCase() + part.slice(1);
        })
        .join("");
    })
    .join(" ");
}

// --------------------------------------------------------------------------
// 6) mergeDuplicateDishCandidates
// --------------------------------------------------------------------------

// Two normalized names are considered the same dish when one fully contains
// the other AND they share ≥2 core tokens (or the shorter name is ≥3 tokens
// long, indicating a distinctive name like "BBQ Half Chicken").
function isSameDish(aNorm: string, bNorm: string): boolean {
  if (aNorm === bNorm) return true;
  const aTok = aNorm.split(" ").filter(Boolean);
  const bTok = bNorm.split(" ").filter(Boolean);
  const aSet = new Set(aTok);
  const overlap = bTok.filter((t) => aSet.has(t)).length;
  const shorter = Math.min(aTok.length, bTok.length);
  const fullContain = aNorm.includes(bNorm) || bNorm.includes(aNorm);
  if (!fullContain) return false;
  if (shorter >= 3) return overlap >= 2;
  return overlap >= 2; // need ≥2 shared core tokens for short names
}

function mergeCandidates(cands: DishCandidate[]): DishCandidate[] {
  const out: DishCandidate[] = [];
  for (const c of cands) {
    const existing = out.find((o) => isSameDish(o.normalizedName, c.normalizedName));
    if (existing) {
      // Prefer the longer / more descriptive name.
      if (c.name.length > existing.name.length) {
        existing.name = c.name;
        existing.normalizedName = c.normalizedName;
      }
      if (!existing.description && c.description) existing.description = c.description;
      if (!existing.category && c.category) existing.category = c.category;
      const tagSet = new Set([...(existing.tags ?? []), ...(c.tags ?? [])]);
      existing.tags = Array.from(tagSet);
      existing.evidence.push(...c.evidence);
      for (const q of c.reviewQuotes) if (!existing.reviewQuotes.includes(q)) existing.reviewQuotes.push(q);
    } else {
      out.push({ ...c, tags: [...(c.tags ?? [])], evidence: [...c.evidence], reviewQuotes: [...c.reviewQuotes] });
    }
  }
  return out;
}

// --------------------------------------------------------------------------
// 7) scoreDishEvidence
// --------------------------------------------------------------------------

function scoreDishEvidence(c: DishCandidate): number {
  let score = 0;
  let reviewMentionScore = 0;
  const kindsSeen = new Set<EvidenceKind>();
  const sourcesSeen = new Set<string>();
  for (const e of c.evidence) {
    kindsSeen.add(e.kind);
    if (e.sourceUrl) sourcesSeen.add(new URL(e.sourceUrl).origin);
    const w = EVIDENCE_WEIGHT[e.kind] ?? 0;
    if (e.kind === "review_explicit_mention") {
      reviewMentionScore = Math.min(6, reviewMentionScore + w);
    } else {
      score += w;
    }
  }
  score += reviewMentionScore;
  // Multi-source bonus
  if (sourcesSeen.size >= 2) score += 3;
  return score;
}

// --------------------------------------------------------------------------
// Map a DishCandidate to the MenuItem shape the engine + UI expect.
// --------------------------------------------------------------------------

function strongestKind(c: DishCandidate): EvidenceKind | null {
  let best: EvidenceKind | null = null;
  let bestW = -1;
  for (const e of c.evidence) {
    const w = EVIDENCE_WEIGHT[e.kind] ?? 0;
    if (w > bestW) { bestW = w; best = e.kind; }
  }
  return best;
}

function confidenceFromKind(kind: EvidenceKind | null): "high" | "medium" | "medium_low" | "low" {
  if (!kind) return "low";
  if (kind === "official_menu_exact_match" || kind === "official_pdf_exact_match" || kind === "official_ordering_provider_match") return "high";
  if (
    kind === "delivery_menu_match" ||
    kind === "official_site_featured_item" ||
    kind === "ordering_provider_match" ||
    kind === "official_site_snippet_match"
  ) return "medium";
  if (kind === "article_or_web_explicit_mention") return "medium";
  if (
    kind === "review_explicit_mention" ||
    kind === "search_snippet_explicit_mention" ||
    kind === "search_result_exact_dish_mention"
  ) return "medium_low";
  return "low";
}

function supportSignalFromKind(kind: EvidenceKind): string {
  switch (kind) {
    case "official_menu_exact_match": return "official_menu_page";
    case "official_pdf_exact_match": return "official_menu_pdf";
    case "official_ordering_provider_match": return "official_ordering_provider";
    case "delivery_menu_match": return "delivery_menu";
    case "official_site_featured_item": return "official_website";
    case "article_or_web_explicit_mention": return "article_mention";
    case "review_explicit_mention": return "google_reviews";
    case "search_snippet_explicit_mention": return "search_snippet";
    case "ordering_provider_match": return "ordering_provider";
    case "official_site_snippet_match": return "official_site_snippet";
    case "search_result_exact_dish_mention": return "search_result";
    default: return "weak_evidence";
  }
}

function candidateToMenuItem(c: DishCandidate, maxReviewMentions: number): MenuItemOut {
  const reviewMentions = c.evidence.filter((e) => e.kind === "review_explicit_mention").length;
  const popularity = maxReviewMentions > 0 ? Math.min(100, Math.round((reviewMentions / maxReviewMentions) * 100)) : undefined;
  const signals = Array.from(new Set(c.evidence.map((e) => supportSignalFromKind(e.kind))));
  const strongest = strongestKind(c);
  return {
    name: c.name,
    description: c.description,
    category: c.category,
    tags: c.tags,
    popularity,
    reviewMentions: reviewMentions || undefined,
    reviewQuotes: c.reviewQuotes.length ? c.reviewQuotes.slice(0, 2) : undefined,
    menuConfidence: confidenceFromKind(strongest),
    supportSignals: signals,
  };
}

// --------------------------------------------------------------------------
// Role-aware ranking
//
// The live and MenuStat pipelines both produce technically valid menu items.
// But Top 3 recommendations should usually be meal-level dishes (burgers,
// sandwiches, plates, bowls, entrées), not sides, sauces, desserts, or
// add-ons. We classify each MenuItemOut by role and apply a score adjustment
// before the final Top 3 sort. Source discovery is unchanged.
// --------------------------------------------------------------------------

type ItemRole =
  | "main_meal"
  | "small_plate"
  | "side"
  | "sauce"
  | "dessert"
  | "beverage"
  | "add_on"
  | "unknown";

const ROLE_ADJUSTMENT: Record<ItemRole, number> = {
  main_meal: 12,
  small_plate: 2,
  unknown: 0,
  side: -18,
  dessert: -18,
  add_on: -25,
  sauce: -35,
  beverage: -100,
};

// Word-boundary-aware token check on the haystack.
function roleHas(haystack: string, tokens: string[]): string | null {
  for (const t of tokens) {
    const re = new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i");
    if (re.test(haystack)) return t;
  }
  return null;
}

const SAUCE_TOKENS = [
  "sauce", "cheese sauce", "dipping sauce", "side of sauce", "dressing", "dip",
  "aioli", "ranch", "ketchup", "mustard", "mayo", "mayonnaise", "gravy",
  "salsa", "queso", "marinara on the side",
];
const ADD_ON_TOKENS = [
  "add ", "extra ", "topping", "toppings", "add-on", "add on",
];
const DESSERT_TOKENS = [
  "oreo", "cookie", "brownie", "cake", "ice cream", "milkshake", "milk shake",
  "pie", "dessert", "sweet treat", "sundae", "cheesecake", "donut", "doughnut",
  "cinnamon roll",
];
const BEVERAGE_TOKENS = [
  "beer", "wine", "cocktail", "drink", "soda", "tea", "coffee", "lemonade",
  "juice", "water", "shake", "smoothie", "latte", "espresso",
];
const SIDE_TOKENS = [
  "fries", "french fries", "crinkle cut", "crinkle-cut", "chips", "toast",
  "coleslaw", "slaw", "side", "side salad", "onion rings", "potatoes",
  "tater tots", "fruit cup", "small side", "hush puppies", "garlic bread",
  "breadsticks",
];
// "mac and cheese" is intentionally NOT in SIDE_TOKENS — some restaurants
// treat it as an entrée. It scores as unknown unless other signals classify.
const MAIN_MEAL_TOKENS = [
  "burger", "cheeseburger", "hamburger", "sandwich", "combo", "meal",
  "plate", "platter", "bowl", "wrap", "taco", "tacos", "burrito", "burritos",
  "pizza", "pasta", "spaghetti", "lasagna", "entrée", "entree", "main",
  "steak", "salmon", "ribeye", "filet", "chop", "tenders meal",
  "fried chicken sandwich", "chicken sandwich", "freestyle burger",
  "classic jack",
  // Broad full-entrée vocabulary — helps surface main meals across many
  // restaurants where they aren't already labeled with the obvious tokens
  // above (e.g. Mediterranean "Feast", steakhouse "Dinner", kebab houses).
  "feast", "feasts", "dinner", "dinners", "kebob", "kebobs", "kebab", "kebabs",
  "kabob", "kabobs", "skewer", "skewers", "grill", "protein plate", "meatball",
  "meatballs",
];
const SMALL_PLATE_TOKENS = [
  "appetizer", "starter", "small plate", "tapas", "shareable",
];
const SIDE_SALAD_TOKENS = ["side salad", "garden salad small"];
const FULL_SALAD_TOKENS = [
  "cobb salad", "caesar salad", "chicken salad", "salmon salad",
  "steak salad", "grilled chicken salad", "entree salad", "entrée salad",
];

function classifyMenuItemRole(item: MenuItemOut): { role: ItemRole; matched: string | null; basis: "name" | "category" | "support" | "none" } {
  const name = (item.name || "").toLowerCase();
  const desc = (item.description || "").toLowerCase();
  const cat = (item.category || "").toLowerCase();
  const tags = (item.tags || []).map((t) => t.toLowerCase()).join(" ");
  const support = `${desc} | ${cat} | ${tags}`; // description/tags are SUPPORTING evidence only

  // ----- Step 1: NAME-FIRST classification -----
  // The dish name is the strongest signal. We classify off the name alone
  // before consulting description/tags so incidental words can't override.

  // Beverage by name (e.g. "Iced Tea", "Lemonade", "House Wine"). Be careful:
  // "Cold Water Lobster" must NOT classify as beverage because of "water",
  // and "Wine Sauce Steak" must NOT classify as beverage because of "wine".
  // We only treat as beverage if the beverage token is the dominant noun and
  // no main-meal token appears in the name.
  const nameMain = roleHas(name, MAIN_MEAL_TOKENS);
  const nameBev = roleHas(name, BEVERAGE_TOKENS);
  if (nameBev && !nameMain) {
    // Reject false positives where the beverage word qualifies a dish:
    // "Cold Water Lobster", "Wine Braised Short Rib", "Beer-Battered Cod",
    // "Coffee-Rubbed Steak". Heuristic: if the name contains another noun
    // suggesting protein/cooking method, it's not a beverage.
    const protein = /\b(lobster|crab|shrimp|salmon|tuna|cod|chicken|beef|steak|pork|ribs?|short rib|brisket|duck|lamb)\b/.test(name);
    const cooking = /\b(braised|grilled|roasted|fried|battered|rubbed|seared|smoked|baked)\b/.test(name);
    if (!protein && !cooking) {
      return { role: "beverage", matched: nameBev, basis: "name" };
    }
  }

  // Dessert by name. Be careful: "Crab Cake" must NOT be dessert because of
  // "cake". We require the dessert token NOT be paired with a savory protein.
  const nameDessert = roleHas(name, DESSERT_TOKENS);
  if (nameDessert && !nameMain) {
    const savory = /\b(crab|fish|salmon|tuna|cod|chicken|beef|steak|pork|shrimp|lobster|rice|corn)\b/.test(name);
    if (!savory) return { role: "dessert", matched: nameDessert, basis: "name" };
  }

  // Sauce by name. "Heavy T's Cheese Sauce" → sauce. But "Steak au Poivre"
  // (a sauced entrée) should NOT be sauce — we only flag if the name itself
  // is dominated by a sauce noun and no main-meal token is present.
  const nameSauce = roleHas(name, SAUCE_TOKENS);
  if (nameSauce && !nameMain) {
    // "Buffalo Sauce" / "Ranch Dressing" / "Garlic Aioli" → sauce.
    // "BBQ Chicken" / "Honey Mustard Wings" → has main implicit. Check for
    // proteins to rescue.
    const protein = /\b(chicken|beef|steak|pork|shrimp|lobster|salmon|tuna|cod|burger|sandwich|wings?)\b/.test(name);
    if (!protein) return { role: "sauce", matched: nameSauce, basis: "name" };
  }

  // Add-on by name ("Add Bacon", "Extra Cheese", "Side of Toppings").
  const nameAddOn = roleHas(name, ADD_ON_TOKENS);
  if (nameAddOn && !nameMain) return { role: "add_on", matched: nameAddOn, basis: "name" };

  // Salad: distinguish side salad vs full salad before generic side check.
  if (roleHas(name, SIDE_SALAD_TOKENS)) return { role: "side", matched: "side salad", basis: "name" };
  if (roleHas(name, FULL_SALAD_TOKENS)) return { role: "main_meal", matched: "salad-entree", basis: "name" };
  if (/\bsalad\b/.test(name)) {
    if (/(chicken|steak|salmon|shrimp|tuna|cobb|caesar|grilled)/.test(name)) {
      return { role: "main_meal", matched: "salad-protein", basis: "name" };
    }
  }

  // Side by name. Be careful: "served with chips" appears in DESCRIPTIONS of
  // burgers, so we only side-classify when the side token is in the NAME.
  const nameSide = roleHas(name, SIDE_TOKENS);
  if (nameSide && !nameMain) return { role: "side", matched: nameSide, basis: "name" };

  // Main meal by name — strongest positive signal.
  if (nameMain) return { role: "main_meal", matched: nameMain, basis: "name" };

  // Small plate by name.
  const nameSmall = roleHas(name, SMALL_PLATE_TOKENS);
  if (nameSmall) return { role: "small_plate", matched: nameSmall, basis: "name" };

  // ----- Step 2: CATEGORY as second strongest signal -----
  if (cat) {
    if (roleHas(cat, BEVERAGE_TOKENS)) return { role: "beverage", matched: `cat:bev`, basis: "category" };
    if (roleHas(cat, DESSERT_TOKENS) || /\bdessert/.test(cat)) return { role: "dessert", matched: `cat:dessert`, basis: "category" };
    if (/\b(side|sides)\b/.test(cat)) return { role: "side", matched: `cat:side`, basis: "category" };
    if (/\b(sauce|sauces|dressing|dip|dips)\b/.test(cat)) return { role: "sauce", matched: `cat:sauce`, basis: "category" };
    if (/\b(add[- ]?ons?|extras|toppings)\b/.test(cat)) return { role: "add_on", matched: `cat:add_on`, basis: "category" };
    if (/\b(entrée|entree|entrees|main|mains|sandwiches?|burgers?|plates?|platters?|bowls?|tacos?|wraps?|pizzas?|pastas?|feasts?|dinners?|kebobs?|kebabs?|kabobs?|skewers?|grill|grills|meatballs?)\b/.test(cat)) {
      return { role: "main_meal", matched: `cat:main`, basis: "category" };
    }
    if (roleHas(cat, SMALL_PLATE_TOKENS)) return { role: "small_plate", matched: `cat:small`, basis: "category" };
  }

  // ----- Step 3: SUPPORTING evidence (description/tags) — confirms only -----
  // Description/tags must NOT override an unclear name. They can only push us
  // off "unknown" when the signal is very strong (e.g. tag literally says
  // "side" or "dessert"), and never re-classify a clear name-based role.
  if (/\b(side dish|side item)\b/.test(support)) return { role: "side", matched: "support:side", basis: "support" };
  if (/\bdessert\b/.test(support)) return { role: "dessert", matched: "support:dessert", basis: "support" };

  return { role: "unknown", matched: null, basis: "none" };
}

// Apply role-aware ranking to a built menu list. Returns a new sorted array.
// Source-agnostic: works for official, PDF, search-evidence, MenuStat.
// Also tags each item with its classified `role` so the client engine can
// preserve this ordering (the client must not re-rank sauces/sides above mains).
function applyRoleAwareRanking(menu: MenuItemOut[]): MenuItemOut[] {
  const debug: Array<{ name: string; role: ItemRole; matched: string | null; basis: string; roleScoreAdjustment: number; originalScore: number; finalScore: number }> = [];
  const annotated = menu.map((item, idx) => {
    const cls = classifyMenuItemRole(item);
    const roleAdj = ROLE_ADJUSTMENT[cls.role];
    const positional = (menu.length - idx); // 1..N
    const popBoost = Math.min(3, Math.round(((item.popularity ?? 0) / 100) * 3));
    const originalScore = positional + popBoost;
    const finalScore = originalScore + roleAdj;
    // Tag the item with its role so downstream (client engine) can preserve.
    item.role = cls.role;
    debug.push({ name: item.name, role: cls.role, matched: cls.matched, basis: cls.basis, roleScoreAdjustment: roleAdj, originalScore, finalScore });
    return { item, role: cls.role, finalScore };
  });

  console.log("[DISH_RANKING:ITEM_ROLES]", debug);
  console.log("[DISH_RANKING:ROLE_CLASSIFICATION]", debug.map((d) => ({
    name: d.name, role: d.role, matchedTerm: d.matched, basis: d.basis,
  })));

  annotated.sort((a, b) => b.finalScore - a.finalScore);

  // Hard rule: sauces and add-ons must not appear in default Top 3.
  const top: typeof annotated = [];
  const banished: typeof annotated = [];
  for (const a of annotated) {
    if (a.role === "sauce" || a.role === "add_on") banished.push(a);
    else top.push(a);
  }
  const reordered = [...top, ...banished];

  console.log("[DISH_RANKING:TOP3_AFTER_ROLE_ADJUSTMENT]",
    reordered.slice(0, 3).map((a) => ({ name: a.item.name, role: a.role, finalScore: a.finalScore }))
  );

  return reordered.map((a) => a.item);
}

// --------------------------------------------------------------------------
// Logo resolution (preserved from previous version, unchanged behavior)
// --------------------------------------------------------------------------

async function urlIsImage(url: string): Promise<boolean> {
  const res = await fetchWithTimeout(url, 2500);
  if (!res || !res.ok) return false;
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.startsWith("image/")) return false;
  try {
    const buf = await res.arrayBuffer();
    return buf.byteLength > 800;
  } catch { return false; }
}

function guessDomainsFromName(name: string): string[] {
  const slug = name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const compact = slug.replace(/-/g, "");
  const out: string[] = [];
  for (const base of [compact, slug]) {
    if (!base || base.length < 3) continue;
    out.push(`${base}.com`);
  }
  return Array.from(new Set(out));
}

async function firstUsableLogo(domains: string[]): Promise<string | undefined> {
  for (const d of domains) {
    const clearbit = `https://logo.clearbit.com/${d}?size=128`;
    if (await urlIsImage(clearbit)) return clearbit;
  }
  for (const d of domains) {
    const fav = `https://www.google.com/s2/favicons?domain=${d}&sz=128`;
    if (await urlIsImage(fav)) return fav;
  }
  return undefined;
}

async function resolveLogoUrl(name: string, website: string): Promise<string | undefined> {
  const domains: string[] = [];
  for (const d of guessDomainsFromName(name)) domains.push(d);
  const siteDomain = website ? domainFromWebsite(website) : null;
  if (siteDomain && !domains.includes(siteDomain)) domains.push(siteDomain);
  if (!domains.length) return undefined;
  try { return await firstUsableLogo(domains); }
  catch (e) { console.error("[fetch-menu] logo resolve threw", e); return undefined; }
}

// --------------------------------------------------------------------------
// Menu source labelling (preserved API-compat fields)
// --------------------------------------------------------------------------

type MenuSource = "official_website" | "best_available" | "chain_database" | "unavailable";
type MenuConfidence = "high" | "medium" | "low";

function summarizeMenuSource(source: MenuSource, confidence: MenuConfidence): string {
  if (source === "official_website" && confidence === "high") return "Menu source: Official website";
  if (source === "official_website") return "Menu source: Official website";
  if (source === "best_available") return "Menu source: Best available evidence";
  if (source === "chain_database") return "Menu source: Chain menu database";
  return "Menu details may be incomplete.";
}

// --------------------------------------------------------------------------
// Search-evidence fallback (bounded). Runs only when the official-source
// path returns zero usable content, hits Firecrawl 429, or yields fewer than
// 3 validated candidates. Uses Firecrawl /search (a separate endpoint from
// /map and /scrape) to find restaurant-specific web evidence — official
// snippets, ordering providers, delivery menus, local articles — and feeds
// the returned markdown/snippets through the same AI extractor + validator
// the official path uses. Strict caps. No restaurant-specific hardcoding.
// --------------------------------------------------------------------------

interface FallbackResult {
  candidates: DishCandidate[];
  queries: string[];
  considered: { url: string; sourceType: string; score: number; accepted: boolean }[];
}

const FOOD_CONTEXT_RE = /\b(combo|meal|platter|sandwich|salad|bowl|fries|toast|sauce|fingers|tenders|nuggets|biscuit|burger|taco|pizza|pasta|seafood|steak|salmon|chicken|wrap|roll|burrito|quesadilla|noodles?|ramen|sushi|roll|cake|pie|soup|stew|curry|kebab|skewer|dumpling|pho|risotto|gnocchi|enchilada|empanada|biryani)\b/i;

const FALLBACK_REJECT_PATH_RE = /\/(careers?|jobs|privacy|cookie|terms|about|gift(-?cards?)?|app|press|investor|history|story|legal)(\/|$)/i;
const FALLBACK_REJECT_HOST_RE = /(wikipedia\.org|tripadvisor\.com\/Tourism|yelp\.com\/biz_redir|facebook\.com|instagram\.com|tiktok\.com|x\.com|twitter\.com|allrecipes\.com|food\.com|epicurious\.com)/i;

interface FallbackSourceClassification {
  score: number;
  evidenceKind: EvidenceKind;
  sourceType: string;
}

function classifyFallbackUrl(url: string, officialHost: string | null): FallbackSourceClassification | null {
  let host = "";
  let path = "";
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, "").toLowerCase();
    path = u.pathname.toLowerCase();
  } catch { return null; }
  if (FALLBACK_REJECT_HOST_RE.test(host)) return null;
  if (FALLBACK_REJECT_PATH_RE.test(path)) return null;

  if (officialHost && (host === officialHost || host.endsWith(`.${officialHost}`))) {
    return { score: 9, evidenceKind: "official_site_snippet_match", sourceType: "official_site" };
  }
  if (/(toasttab\.com|popmenu\.com|bentobox|square\.site|squareup\.com|chownow\.com|olo\.com|clover\.com|ordering\.app)/.test(host)) {
    return { score: 8, evidenceKind: "ordering_provider_match", sourceType: "ordering_provider" };
  }
  if (host === "doordash.com" && /\/store\//.test(path)) {
    return { score: 7, evidenceKind: "delivery_menu_match", sourceType: "doordash" };
  }
  if (host === "ubereats.com" && /\/store\//.test(path)) {
    return { score: 7, evidenceKind: "delivery_menu_match", sourceType: "ubereats" };
  }
  if (host === "grubhub.com" && /\/restaurant\//.test(path)) {
    return { score: 7, evidenceKind: "delivery_menu_match", sourceType: "grubhub" };
  }
  if (/(allmenus\.com|menupages\.com|singleplatform\.com|menuism\.com)/.test(host)) {
    return { score: 6, evidenceKind: "delivery_menu_match", sourceType: "menu_aggregator" };
  }
  // Local article / blog / news with a real article-looking path.
  if (/\/(blog|article|food|review|reviews|eat|eats|news|story|where-to|best|guide)\b/.test(path) || /\.(com|net|org)\/[^/]+\/[^/]+\//.test(`${host}${path}`)) {
    return { score: 3, evidenceKind: "article_or_web_explicit_mention", sourceType: "article" };
  }
  return { score: 1, evidenceKind: "search_result_exact_dish_mention", sourceType: "web_snippet" };
}

function deriveCity(address: string): string {
  if (!address) return "";
  const parts = address.split(",").map((s) => s.trim()).filter(Boolean);
  // Typical US format: "123 Main St, Nashville, TN 37203, USA"
  // Pick the segment that has letters but no digits and isn't a country.
  for (let i = parts.length - 2; i >= 0; i--) {
    const p = parts[i];
    if (/^[A-Za-z .'-]+$/.test(p) && p.length >= 3 && !/^(USA|United States|US)$/i.test(p)) {
      return p;
    }
  }
  return "";
}

function buildFallbackQueries(name: string, city: string): string[] {
  const out: string[] = [];
  const push = (q: string) => { const t = q.trim().replace(/\s+/g, " "); if (t && !out.includes(t)) out.push(t); };
  if (city) {
    push(`${name} ${city} menu`);
    push(`${name} ${city} popular dishes`);
    push(`${name} DoorDash menu ${city}`);
    push(`${name} Uber Eats menu ${city}`);
  } else {
    push(`${name} menu`);
    push(`${name} popular dishes`);
  }
  push(`${name} site:allmenus.com OR site:menupages.com`);
  return out.slice(0, 5);
}

async function firecrawlSearch(query: string, fcKey: string, ctx: FcCtx): Promise<Array<{ url: string; title?: string; description?: string; markdown?: string }>> {
  if (fcShouldSkip(ctx)) return [];
  const out = await fetchJsonWithTimeout(`${FIRECRAWL_BASE}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${fcKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      limit: 5,
      scrapeOptions: { formats: ["markdown"], onlyMainContent: true },
    }),
  }, 8000);
  if (!out) return [];
  const { ok, status, data, aborted } = out;
  if (status === 429) {
    ctx.rateLimited = true;
    console.warn("[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT]", { placeId: ctx.placeId, name: ctx.name, url: query, operation: "search", status: 429 });
    return [];
  }
  if (aborted) { fcNoteFailure(ctx, "search", query, "timeout"); return []; }
  if (!ok) { console.error("[fetch-menu] firecrawl search err", status, query); fcNoteFailure(ctx, "search", query, `status_${status}`); return []; }
  fcNoteSuccess(ctx);
  // /v2/search responses normalize under `data.web` or `data` arrays
  const list: any[] = Array.isArray(data?.data?.web) ? data.data.web
    : Array.isArray(data?.web) ? data.web
    : Array.isArray(data?.data) ? data.data
    : Array.isArray(data?.results) ? data.results
    : [];
  return list.map((r: any) => ({
    url: r?.url ?? r?.link,
    title: r?.title,
    description: r?.description ?? r?.snippet,
    markdown: r?.markdown ?? r?.data?.markdown,
  })).filter((r) => typeof r.url === "string" && r.url.startsWith("http"));
}

async function searchEvidenceFallback(args: {
  name: string;
  address: string;
  websiteUri: string;
  officialHost: string | null;
  fcKey: string;
  lovableKey: string;
  ctx: FcCtx;
}): Promise<FallbackResult> {
  const { name, address, officialHost, fcKey, lovableKey, ctx } = args;
  const city = deriveCity(address);
  const queries = buildFallbackQueries(name, city);
  console.log("[DISH_DISCOVERY:FALLBACK_QUERIES]", { queries });

  const considered: FallbackResult["considered"] = [];
  const allResults: Array<{
    url: string;
    title?: string;
    description?: string;
    markdown?: string;
    classification: FallbackSourceClassification;
  }> = [];

  // Run all fallback queries in parallel — each has its own 8s cap inside firecrawlSearch.
  // fcShouldSkip() inside firecrawlSearch will short-circuit any that fire after degraded/budget.
  const settled = await Promise.allSettled(
    queries.map((q) => firecrawlSearch(q, fcKey, ctx))
  );
  for (const s of settled) {
    if (s.status !== "fulfilled") continue;
    for (const r of s.value) {
      const cls = classifyFallbackUrl(r.url, officialHost);
      if (!cls) {
        considered.push({ url: r.url, sourceType: "rejected", score: 0, accepted: false });
        continue;
      }
      considered.push({ url: r.url, sourceType: cls.sourceType, score: cls.score, accepted: true });
      allResults.push({ ...r, classification: cls });
    }
  }

  // Dedupe by URL, keep highest-scored entry first.
  const seenUrls = new Set<string>();
  const dedup = allResults
    .sort((a, b) => b.classification.score - a.classification.score)
    .filter((r) => { if (seenUrls.has(r.url)) return false; seenUrls.add(r.url); return true; });

  console.log("[DISH_DISCOVERY:FALLBACK_SOURCES]", {
    considered,
    accepted: dedup.length,
    rejected: considered.filter((c) => !c.accepted).length,
  });

  // Feed up to 3 best results' markdown into the AI extractor.
  const TOP_PAGES = 3;
  const candidates: DishCandidate[] = [];
  const rawCandidatesLog: { name: string; evidenceKind: EvidenceKind; sourceType: string; sourceUrl: string }[] = [];

  // First pass: pages with usable markdown (≥300 chars) get the full extractor.
  let pagesUsed = 0;
  for (const r of dedup) {
    if (pagesUsed >= TOP_PAGES) break;
    if (!r.markdown || r.markdown.length < 300) continue;
    pagesUsed++;
    try {
      const raws = await aiExtractDishesFromMenuText(name, r.url, r.markdown, lovableKey);
      for (const raw of raws) {
        const v = validateDishCandidate(raw);
        if (!v.ok) continue;
        // Extra check for snippet-only kind: name must appear in source text.
        const textLower = `${r.title ?? ""}\n${r.description ?? ""}\n${r.markdown}`.toLowerCase();
        const nameLower = v.cleaned.name.toLowerCase();
        if (!textLower.includes(nameLower)) continue;
        rawCandidatesLog.push({ name: v.cleaned.name, evidenceKind: r.classification.evidenceKind, sourceType: r.classification.sourceType, sourceUrl: r.url });
        candidates.push({
          name: v.cleaned.name,
          normalizedName: normalize(v.cleaned.name),
          description: v.cleaned.description,
          category: v.cleaned.category,
          tags: v.cleaned.tags,
          evidence: [{ kind: r.classification.evidenceKind, sourceUrl: r.url, confidence: r.classification.score >= 7 ? "high" : r.classification.score >= 5 ? "medium" : "low" }],
          reviewQuotes: [],
          evidenceScore: 0,
        });
      }
    } catch (e) {
      console.error("[fetch-menu] fallback extract error", r.url, (e as Error).message);
    }
  }

  // Second pass: snippet-only results (no markdown) — light extractor using title+description.
  // We feed these together to one AI call to save budget.
  const snippetResults = dedup.filter((r) => (!r.markdown || r.markdown.length < 300) && (r.title || r.description));
  if (snippetResults.length > 0) {
    const combined = snippetResults
      .slice(0, 8)
      .map((r, i) => `Source ${i + 1} (${r.classification.sourceType}) ${r.url}\nTitle: ${r.title ?? ""}\nSnippet: ${r.description ?? ""}`)
      .join("\n---\n");
    try {
      const raws = await aiExtractDishesFromMenuText(name, "search-snippets", combined, lovableKey);
      for (const raw of raws) {
        const v = validateDishCandidate(raw);
        if (!v.ok) continue;
        const nameLower = v.cleaned.name.toLowerCase();
        const matches = snippetResults.filter((r) => `${r.title ?? ""} ${r.description ?? ""}`.toLowerCase().includes(nameLower));
        if (matches.length === 0) continue;
        // Extra rule: snippet-only candidates need either ≥2 sources OR a food-context co-occurrence.
        const ctxOk = matches.length >= 2 || matches.some((m) => {
          const txt = `${m.title ?? ""} ${m.description ?? ""}`;
          const idx = txt.toLowerCase().indexOf(nameLower);
          if (idx < 0) return false;
          const window = txt.slice(Math.max(0, idx - 60), Math.min(txt.length, idx + nameLower.length + 60));
          return FOOD_CONTEXT_RE.test(window);
        });
        if (!ctxOk) continue;
        const best = matches.sort((a, b) => b.classification.score - a.classification.score)[0];
        rawCandidatesLog.push({ name: v.cleaned.name, evidenceKind: best.classification.evidenceKind, sourceType: best.classification.sourceType, sourceUrl: best.url });
        candidates.push({
          name: v.cleaned.name,
          normalizedName: normalize(v.cleaned.name),
          description: v.cleaned.description,
          tags: v.cleaned.tags,
          evidence: matches.slice(0, 3).map((m) => ({ kind: m.classification.evidenceKind, sourceUrl: m.url, confidence: "low" as const })),
          reviewQuotes: [],
          evidenceScore: 0,
        });
      }
    } catch (e) { console.error("[fetch-menu] fallback snippet extract error", (e as Error).message); }
  }

  console.log("[DISH_DISCOVERY:FALLBACK_CANDIDATES]", { raw: rawCandidatesLog });

  return { candidates, queries, considered };
}

// --------------------------------------------------------------------------
// MenuStat 2022 deterministic chain fallback
// --------------------------------------------------------------------------
// Used ONLY when the official + search-evidence pipeline returns fewer than 3
// validated dishes. Lookups are by normalized restaurant name with an alias
// table for common Google Places variations. Beverages were excluded at
// import time. Never merged into a successful official menu result.

interface MenuStatRow {
  item_name_display: string | null;
  item_name_normalized: string;
  category: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  sodium_mg: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  raw: Record<string, unknown> | null;
}

// Top 3 eligibility filter for MenuStat rows. Rejects sides, sauces,
// beverages, toppings, desserts, and isolated components. Prefers
// meal-level items (combos, entrees, sandwiches, bowls, plates, ...).
//
// Returns { eligible: boolean, priority: number, reason?: string }.
//   priority = 0  → ineligible
//   priority 10   → combos / meals / plates / platters
//   priority 7    → entrees / sandwiches / burgers / salads / bowls / pizza / pasta / wraps / tacos / burritos
//   priority 4    → "Individual Items" that have a strong main-item signal in the name
//
// Deterministic and restaurant-agnostic — no per-chain hardcoding.
const MS_HARD_EXCLUDE_PHRASES = [
  "sides", "side salad", "sauces", "signature sauce", "signature sauces",
  "toppings", "ingredients", "toppings & ingredients", "toppings and ingredients",
  "fried potatoes", "appetizers & sides", "appetizers and sides",
  "beverages", "drinks", "desserts", "baked goods", "add-ons", "add ons", "extras",
  "whipped cream", "syrup", "drizzle", "powder", "foam",
  "coffee", "tea", "lemonade", "juice", "soda", "beer", "wine", "spirits",
];

const MS_HARD_EXCLUDE_NAME_TOKENS = [
  "sauce", "dipping sauce", "syrup", "drizzle", "whipped cream",
  "coleslaw", "fries", "french fries", "hash brown", "hash browns",
  "texas toast", "biscuit", "cookie", "brownie", "muffin", "cinnamon roll",
  "soft drink", "soda", "coffee", "tea", "lemonade", "juice", "milk",
  "topping", "ice cream", "milkshake", "shake", "smoothie",
];

const MS_MEAL_HIGH = [
  "combo", "combos", "meal", "meals", "plate", "plates",
  "platter", "platters", "kids meal", "family meal",
];

const MS_MEAL_STRONG = [
  "entree", "entrees", "main", "mains",
  "sandwich", "sandwiches", "burger", "burgers",
  "wrap", "wraps", "taco", "tacos", "burrito", "burritos",
  "pizza", "pasta", "bowl", "bowls",
];

function msContains(haystack: string, needles: string[]): string | null {
  for (const n of needles) {
    if (haystack.includes(n)) return n;
  }
  return null;
}

function isTop3EligibleMenuStatItem(r: MenuStatRow): {
  eligible: boolean;
  priority: number;
  reason?: string;
  matched?: string;
} {
  const raw = r.raw ?? {};
  const name = (r.item_name_display ?? "").toLowerCase();
  const category = (r.category ?? "").toLowerCase();
  const foodCategory = String((raw as Record<string, unknown>).food_category ?? "").toLowerCase();
  const itemDesc = String((raw as Record<string, unknown>).item_description ?? "").toLowerCase();
  const majorCategory = String((raw as Record<string, unknown>).major_category ?? "").toLowerCase();
  const minorCategory = String((raw as Record<string, unknown>).minor_category ?? "").toLowerCase();

  const meta = [category, foodCategory, majorCategory, minorCategory, itemDesc].join(" | ");

  // 1) Hard-exclude by metadata phrases.
  const excludedMeta = msContains(meta, MS_HARD_EXCLUDE_PHRASES);
  if (excludedMeta) {
    return { eligible: false, priority: 0, reason: `excluded_meta:${excludedMeta}` };
  }
  // 2) Hard-exclude by name tokens (covers "Cane's Sauce", "Crinkle-Cut Fries", etc.)
  const excludedName = msContains(name, MS_HARD_EXCLUDE_NAME_TOKENS);
  if (excludedName) {
    return { eligible: false, priority: 0, reason: `excluded_name:${excludedName}` };
  }

  // 3) Positive meal-level signals across name + metadata.
  const all = `${name} | ${meta}`;
  const high = msContains(all, MS_MEAL_HIGH);
  if (high) return { eligible: true, priority: 10, matched: high };

  const strong = msContains(all, MS_MEAL_STRONG);
  // Special case: "side salad" already excluded above; standalone "salad" is allowed.
  const isPlainSalad = /\bsalad\b/.test(all) && !/\bside salad\b/.test(all);

  // 4) "Individual Items" rule: only allow if the NAME itself carries a
  // strong main signal. We don't trust metadata here because some chains
  // tag every row as "Entrees" regardless of whether it's a real meal.
  if (itemDesc.includes("individual items")) {
    const strongInName = msContains(name, MS_MEAL_STRONG);
    const plainSaladInName = /\bsalad\b/.test(name) && !/\bside salad\b/.test(name);
    if (strongInName || plainSaladInName) {
      return { eligible: true, priority: 4, matched: strongInName ?? "salad" };
    }
    return { eligible: false, priority: 0, reason: "individual_item_without_main_signal" };
  }

  if (strong) return { eligible: true, priority: 7, matched: strong };
  if (isPlainSalad) return { eligible: true, priority: 7, matched: "salad" };

  // No strong signals — reject conservatively.
  return { eligible: false, priority: 0, reason: "no_meal_signal" };
}

// Mirrors the import-side normalization: lowercase, "&" → " and ",
// strip non-alphanumerics, collapse whitespace. Different from the
// dish-name normalize() which strips "&" outright.
function normalizeChainName(s: string): string {
  if (!s) return "";
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchMenuStatRows(restaurantName: string): Promise<{
  rows: MenuStatRow[];
  matchedKey: string | null;
  aliasUsed: string | null;
}> {
  const supaUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supaUrl || !serviceKey) return { rows: [], matchedKey: null, aliasUsed: null };

  const norm = normalizeChainName(restaurantName);
  if (!norm) return { rows: [], matchedKey: null, aliasUsed: null };

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  async function queryItems(key: string): Promise<MenuStatRow[]> {
    const url = `${supaUrl}/rest/v1/chain_menu_items?restaurant_name_normalized=eq.${encodeURIComponent(key)}&select=item_name_display,item_name_normalized,category,calories,protein_g,carbs_g,fat_g,sodium_mg,fiber_g,sugar_g,raw&limit=500`;
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) return [];
      return await res.json() as MenuStatRow[];
    } catch { return []; }
  }

  // 1) Try direct match.
  let rows = await queryItems(norm);
  if (rows.length > 0) return { rows, matchedKey: norm, aliasUsed: null };

  // 2) Try alias table.
  try {
    const aliasUrl = `${supaUrl}/rest/v1/chain_aliases?alias_normalized=eq.${encodeURIComponent(norm)}&select=chain_name_normalized&limit=1`;
    const aRes = await fetch(aliasUrl, { headers });
    if (aRes.ok) {
      const arr = await aRes.json() as { chain_name_normalized: string }[];
      if (arr.length && arr[0].chain_name_normalized) {
        const canonical = arr[0].chain_name_normalized;
        rows = await queryItems(canonical);
        if (rows.length > 0) return { rows, matchedKey: canonical, aliasUsed: norm };
      }
    }
  } catch { /* ignore */ }

  return { rows: [], matchedKey: null, aliasUsed: null };
}

// Convert MenuStat rows directly to MenuItemOut[]. We skip the evidence /
// scoring layer because this is a deterministic chain-menu source — it does
// not need cross-source corroboration. We still apply minimal sanity checks.
function menuStatRowsToMenuItems(rows: MenuStatRow[]): {
  items: MenuItemOut[];
  filteredOut: { name: string; reason: string; category?: string; itemDescription?: string }[];
  rawRowCount: number;
} {
  const out: { item: MenuItemOut; priority: number }[] = [];
  const filteredOut: { name: string; reason: string; category?: string; itemDescription?: string }[] = [];
  const seen = new Set<string>();

  for (const r of rows) {
    const display = (r.item_name_display ?? "").trim();
    if (!display) continue;

    // Defensive: re-skip beverages in case import filter missed any.
    const cat = (r.category ?? "").toLowerCase();
    if (cat === "beverages") {
      filteredOut.push({ name: display, reason: "beverages_category", category: r.category ?? undefined });
      continue;
    }

    const key = r.item_name_normalized || normalize(display);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const validated = validateDishCandidate({ name: display, description: undefined, category: r.category ?? undefined, tags: [] });
    if (!validated.ok) {
      filteredOut.push({ name: display, reason: "validator_rejected", category: r.category ?? undefined });
      continue;
    }

    // Top-3 eligibility: meal-level items only.
    const elig = isTop3EligibleMenuStatItem(r);
    if (!elig.eligible) {
      filteredOut.push({
        name: display,
        reason: elig.reason ?? "not_meal_level",
        category: r.category ?? undefined,
        itemDescription: String((r.raw ?? {}).item_description ?? "") || undefined,
      });
      continue;
    }

    const tags: string[] = [];
    if (r.category) tags.push(r.category);

    const item: MenuItemOut = {
      name: toTitleCase(validated.cleaned.name),
      description: undefined,
      category: r.category ?? undefined,
      tags,
      menuConfidence: "medium",
      supportSignals: ["chain_menu_database"],
      reviewQuotes: [],
      reviewMentions: 0,
    };
    out.push({ item, priority: elig.priority });
  }

  // Sort by priority desc (combos/meals first), stable within same priority.
  out.sort((a, b) => b.priority - a.priority);
  return { items: out.map((o) => o.item), filteredOut, rawRowCount: rows.length };
}

// --------------------------------------------------------------------------
// Main handler


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (!auth.ok) return auth.res;

  try {
    const placesKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
    const fcKey = Deno.env.get("FIRECRAWL_API_KEY");
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableKey) throw new Error("LOVABLE_API_KEY missing");

    const body = (await req.json()) as FetchMenuRequest;

    // --- 1) Identity --------------------------------------------------------
    let name = body.restaurantName ?? "";
    let address = "";
    let websiteUri = "";
    let cuisine = "";
    let latitude: number | undefined;
    let longitude: number | undefined;
    let logoUrl: string | undefined;
    let googleRating: number | undefined;
    let googleRatingCount: number | undefined;
    let reviewBlocks: ReviewBlock[] = [];

    if (body.placeId && placesKey) {
      const details = await placeDetails(body.placeId, placesKey);
      if (details) {
        name = details.displayName?.text ?? name;
        address = details.formattedAddress ?? "";
        websiteUri = details.websiteUri ?? "";
        cuisine = details.primaryTypeDisplayName?.text ?? "";
        latitude = details.location?.latitude;
        longitude = details.location?.longitude;
        googleRating = typeof details.rating === "number" ? details.rating : undefined;
        googleRatingCount = typeof details.userRatingCount === "number" ? details.userRatingCount : undefined;
        logoUrl = await resolveLogoUrl(name, websiteUri);
        reviewBlocks = googleReviewBlocks(details);
      }
    }
    if (!name) throw new Error("No restaurant name resolved");
    if (!logoUrl) {
      try { logoUrl = await resolveLogoUrl(name, websiteUri); } catch (e) { console.error("[fetch-menu] logo resolve err", e); }
    }

    console.log("[DISH_DISCOVERY:IDENTITY]", {
      runId: body.runId, placeId: body.placeId, name, websiteUri, googleRating, googleReviews: reviewBlocks.length,
    });

    // Kick off MenuStat lookup in parallel with the live discovery pipeline.
    // We will only consume its result if the live pipeline yields <3 dishes.
    console.log("[DISH_MENUSTAT:LOOKUP]", { restaurantName: name, normalizedName: normalizeChainName(name) });
    const menustatPromise = fetchMenuStatRows(name).catch((e) => {
      console.error("[fetch-menu] menustat lookup error", (e as Error).message);
      return { rows: [] as MenuStatRow[], matchedKey: null, aliasUsed: null };
    });

    // Request-scoped Firecrawl context (rate-limit flag, identity for logs).
    const fcCtx: FcCtx = {
      rateLimited: false,
      degraded: false,
      failures: 0,
      startedAt: Date.now(),
      budgetMs: FC_BUDGET_MS,
      placeId: body.placeId,
      name,
    };

    // Speed path: peek at MenuStat early. If the chain has ≥3 eligible
    // meal-level items in the deterministic database, shrink the Firecrawl
    // budget so we don't burn the whole request on slow live scraping.
    // Official/live still wins if it completes in time and produces ≥3 items.
    let menustatPrecheck: { items: MenuItemOut[]; rawRowCount: number; matchedKey: string | null; aliasUsed: string | null } | null = null;
    try {
      const peek = await Promise.race([
        menustatPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      if (peek && (peek as { rows: MenuStatRow[] }).rows?.length) {
        const ms = peek as { rows: MenuStatRow[]; matchedKey: string | null; aliasUsed: string | null };
        const conv = menuStatRowsToMenuItems(ms.rows);
        menustatPrecheck = {
          items: conv.items,
          rawRowCount: conv.rawRowCount,
          matchedKey: ms.matchedKey,
          aliasUsed: ms.aliasUsed,
        };
        console.log("[DISH_MENUSTAT:RESULTS]", {
          rawRowCount: conv.rawRowCount,
          eligibleItemCount: conv.items.length,
          sampleEligibleNames: conv.items.slice(0, 5).map((i) => i.name),
        });
        if (conv.filteredOut.length) {
          console.log("[DISH_MENUSTAT:FILTERED_OUT]", conv.filteredOut.slice(0, 20));
        }
        if (conv.items.length >= 3) {
          // Ready fast-fallback: shrink Firecrawl budget hard. Official/live
          // still wins if it produces ≥3 validated items inside this window,
          // but we won't drag the whole request to 60s+ on slow chains.
          fcCtx.budgetMs = 8000;
          console.log("[DISH_MENUSTAT:READY_FALLBACK]", {
            restaurantName: name,
            eligibleItemCount: conv.items.length,
          });
        }
      }
    } catch (e) {
      console.error("[fetch-menu] menustat precheck error", (e as Error).message);
    }


    const menustatReady = (menustatPrecheck?.items.length ?? 0) >= 3;
    const officialStartedAt = Date.now();
    let officialBypassReason: string | null = null;

    // --- 2) Discover evidence sources --------------------------------------
    let candidates: ScoredCandidate[] = [];
    let officialHost: string | null = null;
    if (websiteUri && fcKey) {
      try {
        const r = await discoverEvidenceSources(websiteUri, fcKey, fcCtx);
        candidates = r.ranked;
        officialHost = r.officialHost;
      } catch (e) { console.error("[fetch-menu] source discovery error", e); }
    }
    if (menustatReady && fcShouldSkip(fcCtx) && !candidates.length) {
      officialBypassReason = fcCtx.rateLimited ? "rate_limit" : "timeout";
    }
    console.log("[DISH_DISCOVERY:SOURCES]", {
      candidates_total: candidates.length,
      officialHost,
      scored_top: candidates.slice(0, 5).map((c) => ({ url: c.url, score: c.score, pdf: c.isPdf, op: c.isOrderingProvider })),
    });


    // --- 3 + 4) Retrieve and extract dish candidates per source -----------
    const allCandidates: DishCandidate[] = [];
    let scrapesRemaining = 3;
    let menuUrlSelected: string | null = null;
    const rawCounts: { url: string; raw: number; validated: number }[] = [];
    let officialMarkdownLength = 0;
    // At most one JS-rendered retry per run, only on an official menu-pathed
    // URL whose plain scrape returned empty/too-short markdown.
    let renderedRetryUsed = false;

    if (fcKey && candidates.length) {
      const toTry = candidates.slice(0, 4);
      for (const c of toTry) {
        if (scrapesRemaining <= 0) break;
        if (fcShouldSkip(fcCtx)) {
          if (menustatReady && !officialBypassReason) {
            officialBypassReason = fcCtx.rateLimited ? "rate_limit" : "timeout";
          }
          break;
        }
        if (c.score < 0) continue;
        scrapesRemaining--;
        let md = await firecrawlScrape(c.url, fcKey, fcCtx);
        let renderedAttempted = false;
        // Narrow JS-render fallback: only when (a) the plain scrape produced
        // nothing usable, (b) the URL is an official menu path (not aggregator,
        // not ordering provider, not PDF), (c) we haven't already used the
        // single retry, and (d) Firecrawl is not rate-limited / degraded.
        if (
          (!md || md.length < 300) &&
          !renderedRetryUsed &&
          !fcCtx.rateLimited &&
          !fcCtx.degraded &&
          !c.isPdf &&
          !c.isOrderingProvider &&
          looksLikeMenuPath(c.url)
        ) {
          renderedRetryUsed = true;
          renderedAttempted = true;
          console.log("[DISH_DISCOVERY:OFFICIAL_RENDERED_RETRY]", {
            url: c.url,
            reason: !md ? "empty_markdown" : "short_markdown",
            firstAttemptLength: md?.length ?? 0,
          });
          const renderedMd = await firecrawlScrapeRendered(c.url, fcKey, fcCtx);
          if (renderedMd && renderedMd.length >= 300) {
            md = renderedMd;
            console.log("[DISH_DISCOVERY:OFFICIAL_RENDERED_RETRY_RESULT]", {
              url: c.url,
              outcome: "recovered",
              renderedLength: renderedMd.length,
            });
          } else {
            console.log("[DISH_DISCOVERY:OFFICIAL_RENDERED_RETRY_RESULT]", {
              url: c.url,
              outcome: "still_empty",
              renderedLength: renderedMd?.length ?? 0,
            });
          }
        }
        if (!md || md.length < 300) {
          rawCounts.push({ url: c.url, raw: 0, validated: 0 });
          // If MenuStat is ready and Firecrawl just failed (rate-limit, server
          // error, or empty markdown caused by degraded state), bail out now
          // rather than burning more scrape attempts.
          if (menustatReady && (fcCtx.rateLimited || fcCtx.degraded)) {
            officialBypassReason = fcCtx.rateLimited ? "rate_limit" : "server_error";
            break;
          }
          continue;
        }
        officialMarkdownLength += md.length;
        const raws = await aiExtractDishesFromMenuText(name, c.url, md, lovableKey);
        let validatedCount = 0;
        for (const raw of raws) {
          const v = validateDishCandidate(raw);
          if (!v.ok) continue;
          validatedCount++;
          // Determine evidence kind
          let kind: EvidenceKind;
          if (c.isPdf) kind = "official_pdf_exact_match";
          else if (c.isOrderingProvider) kind = "official_ordering_provider_match";
          else if (looksLikeMenuPath(c.url)) kind = "official_menu_exact_match";
          else kind = "official_site_featured_item";
          allCandidates.push({
            name: v.cleaned.name,
            normalizedName: normalize(v.cleaned.name),
            description: v.cleaned.description,
            category: v.cleaned.category,
            tags: v.cleaned.tags,
            evidence: [{ kind, sourceUrl: c.url, confidence: kind === "official_site_featured_item" ? "medium" : "high" }],
            reviewQuotes: [],
            evidenceScore: 0,
          });
        }
        rawCounts.push({
          url: renderedAttempted ? `${c.url} [rendered]` : c.url,
          raw: raws.length,
          validated: validatedCount,
        });
        if (!menuUrlSelected && validatedCount > 0) menuUrlSelected = c.url;
        // Early stop: if we've already collected ≥10 validated items, that's plenty.
        const totalValidated = allCandidates.length;
        if (totalValidated >= 10) break;
        // Fast-fallback exit: once MenuStat is ready and we've collected ≥3
        // validated official items, we'd keep them anyway. If we have <3 after
        // this scrape AND budget is tight, let the loop's fcShouldSkip on the
        // next iteration cut us out — no extra branching needed here.
      }
    }

    if (menustatReady && allCandidates.length < 3 && !officialBypassReason) {
      officialBypassReason = "insufficient_items";
    }


    console.log("[DISH_DISCOVERY:RAW_CANDIDATES]", { perSource: rawCounts, totalAccepted: allCandidates.length });

    // --- 4a) Search-evidence fallback ------------------------------------
    // Trigger only when official path failed or yielded too little.
    const officialValidatedCount = allCandidates.length;
    let fallbackUsed = false;
    let fallbackCandidateCount = 0;
    let fallbackTriggerReason: string | null = null;
    if (officialValidatedCount < 3) {
      if (fcCtx.rateLimited) fallbackTriggerReason = "firecrawl_rate_limited";
      else if (fcCtx.degraded) fallbackTriggerReason = "firecrawl_degraded";
      else if (officialMarkdownLength === 0) fallbackTriggerReason = "no_official_text";
      else fallbackTriggerReason = "insufficient_official_candidates";
    }
    // Skip slow search-evidence fallback entirely when MenuStat already has
    // a ready ≥3-item meal-level fallback. MenuStat will be consumed below.
    if (officialBypassReason) {
      console.log("[DISH_DISCOVERY:OFFICIAL_BYPASSED]", {
        reason: officialBypassReason,
        officialElapsedMs: Date.now() - officialStartedAt,
        officialValidatedCount,
      });
    }
    if (fallbackTriggerReason && fcKey && !menustatReady) {
      console.log("[DISH_DISCOVERY:FALLBACK_TRIGGERED]", {
        reason: fallbackTriggerReason,
        placeId: body.placeId,
        name,
        validatedCountBeforeFallback: officialValidatedCount,
      });
      try {
        const fb = await searchEvidenceFallback({
          name, address, websiteUri, officialHost,
          fcKey, lovableKey, ctx: fcCtx,
        });
        fallbackCandidateCount = fb.candidates.length;
        if (fb.candidates.length) {
          fallbackUsed = true;
          for (const fc of fb.candidates) allCandidates.push(fc);
          if (!menuUrlSelected) {
            const firstWithUrl = fb.candidates.find((c) => c.evidence[0]?.sourceUrl);
            menuUrlSelected = firstWithUrl?.evidence[0]?.sourceUrl ?? menuUrlSelected;
          }
        }
        console.log("[DISH_DISCOVERY:FALLBACK_VALIDATED]", {
          names: fb.candidates.map((c) => c.name),
          supportSignals: fb.candidates.map((c) => Array.from(new Set(c.evidence.map((e) => supportSignalFromKind(e.kind))))),
        });
      } catch (e) {
        console.error("[fetch-menu] fallback error", (e as Error).message);
      }
    }


    // --- 4b) Review-only candidates and review attachment ------------------
    let reviewMentionsByDish: Map<string, ReviewBlock[]> = new Map();
    if (reviewBlocks.length) {
      try {
        const items = await aiExtractDishesFromReviews(name, reviewBlocks, lovableKey);
        const byId = new Map(reviewBlocks.map((b) => [b.id, b]));
        for (const it of items) {
          const v = validateDishCandidate({ name: it.dish });
          if (!v.ok) continue;
          const norm = normalize(v.cleaned.name);
          const blocks = (it.reviewIds ?? [])
            .map((id) => byId.get(id))
            .filter((b): b is ReviewBlock => Boolean(b));
          if (!blocks.length) continue;
          reviewMentionsByDish.set(norm, blocks);

          // Attach review evidence to existing candidates (if a similar dish
          // already exists from the menu) OR add as a review-only candidate.
          const existing = allCandidates.find((c) => isSameDish(c.normalizedName, norm));
          if (existing) {
            for (const b of blocks) {
              existing.evidence.push({ kind: "review_explicit_mention", sourceUrl: undefined, snippet: b.text, confidence: "medium" });
              if (!existing.reviewQuotes.includes(b.text)) existing.reviewQuotes.push(b.text);
            }
          } else {
            allCandidates.push({
              name: v.cleaned.name,
              normalizedName: norm,
              evidence: blocks.map((b) => ({ kind: "review_explicit_mention", sourceUrl: undefined, snippet: b.text, confidence: "medium" })),
              reviewQuotes: blocks.map((b) => b.text),
              evidenceScore: 0,
            });
          }
        }
      } catch (e) { console.error("[fetch-menu] review extraction error", e); }
    }

    // --- 6) Merge duplicates ----------------------------------------------
    let merged = mergeCandidates(allCandidates);

    // --- Filter beverages defensively (validator already does, but in case
    // a name like "Lemonade Chicken" sneaks in we re-check the name itself).
    merged = merged.filter((c) => !BEVERAGE_NAME_RE.test(c.name) && !BEVERAGE_STANDALONE_RE.test(c.name));

    // --- 7) Score evidence ------------------------------------------------
    for (const c of merged) c.evidenceScore = scoreDishEvidence(c);

    // Qualification thresholds:
    //  - Any dish with evidenceScore ≥ 5 qualifies.
    //  - A dish whose ONLY evidence is reviews qualifies if it has ≥2 distinct
    //    review mentions (i.e. reviewMentionScore ≥ 6).
    const qualified = merged.filter((c) => {
      if (c.evidenceScore >= 5) {
        const hasNonReview = c.evidence.some((e) => e.kind !== "review_explicit_mention");
        if (hasNonReview) return true;
        const reviewCount = c.evidence.filter((e) => e.kind === "review_explicit_mention").length;
        return reviewCount >= 2;
      }
      return false;
    });

    console.log("[DISH_DISCOVERY:VALIDATED_CANDIDATES]", {
      merged_count: merged.length,
      qualified_count: qualified.length,
      qualified_names: qualified.map((c) => c.name),
    });
    console.log("[DISH_DISCOVERY:EVIDENCE_SCORES]", qualified.map((c) => ({
      name: c.name,
      score: c.evidenceScore,
      kinds: c.evidence.map((e) => e.kind),
    })));

    // --- Build response menu ---------------------------------------------
    const maxReviewMentions = Math.max(0, ...qualified.map((c) => c.evidence.filter((e) => e.kind === "review_explicit_mention").length));

    let menu: MenuItemOut[] = qualified
      .sort((a, b) => b.evidenceScore - a.evidenceScore)
      .map((c) => candidateToMenuItem(c, maxReviewMentions));

    // popularDishes / reviewQuotes for the Restaurant payload
    const popularDishes = qualified
      .filter((c) => c.reviewQuotes.length > 0)
      .sort((a, b) => b.reviewQuotes.length - a.reviewQuotes.length)
      .slice(0, 5)
      .map((c) => c.name);

    const reviewQuotes = qualified.flatMap((c) =>
      c.reviewQuotes.map((q) => ({ dish: c.name, quote: q, source: "google" }))
    );

    // Compute high-level menu source/confidence for the UI label.
    let menuSource: MenuSource = "unavailable";
    let menuConfidence: MenuConfidence = "low";
    let menustatUsed = false;
    let menustatMatchedKey: string | null = null;
    let menustatItemCount = 0;
    if (menu.length >= 3) {
      const anyHigh = menu.some((m) => m.menuConfidence === "high");
      const anyMedium = menu.some((m) => m.menuConfidence === "medium");
      if (anyHigh) { menuSource = "official_website"; menuConfidence = "high"; }
      else if (anyMedium) { menuSource = "official_website"; menuConfidence = "medium"; }
      else { menuSource = "best_available"; menuConfidence = "low"; }
      console.log("[DISH_MENUSTAT:SKIPPED]", { reason: "official_menu_succeeded", liveMenuCount: menu.length });
    } else {
      // Live pipeline did not produce enough evidence-backed dishes. Try the
      // deterministic MenuStat chain fallback before falling back to the
      // friendly empty state. Official/live evidence always wins above; this
      // branch only runs when menu.length < 3.
      try {
        // Reuse the precheck if we already converted MenuStat rows above.
        let msItems: MenuItemOut[];
        let matchedKey: string | null;
        let aliasUsed: string | null;
        let rowsFromDb: number;
        if (menustatPrecheck) {
          msItems = menustatPrecheck.items;
          matchedKey = menustatPrecheck.matchedKey;
          aliasUsed = menustatPrecheck.aliasUsed;
          rowsFromDb = menustatPrecheck.rawRowCount;
        } else {
          const ms = await menustatPromise;
          const conv = menuStatRowsToMenuItems(ms.rows);
          msItems = conv.items;
          matchedKey = ms.matchedKey;
          aliasUsed = ms.aliasUsed;
          rowsFromDb = ms.rows.length;
          console.log("[DISH_MENUSTAT:RESULTS]", {
            rawRowCount: conv.rawRowCount,
            eligibleItemCount: conv.items.length,
            sampleEligibleNames: conv.items.slice(0, 5).map((i) => i.name),
          });
          if (conv.filteredOut.length) {
            console.log("[DISH_MENUSTAT:FILTERED_OUT]", conv.filteredOut.slice(0, 20));
          }
        }
        console.log("[DISH_DISCOVERY:MENUSTAT_LOOKUP]", {
          name,
          matchedKey,
          aliasUsed,
          rowsFromDb,
          itemsAfterValidation: msItems.length,
          liveMenuCount: menu.length,
        });
        if (msItems.length >= 3) {
          menu = msItems;
          menuSource = "chain_database";
          menuConfidence = "medium";
          menustatUsed = true;
          menustatMatchedKey = matchedKey;
          menustatItemCount = msItems.length;
          console.log("[DISH_MENUSTAT:USED_FALLBACK]", {
            reason: "live_menu_insufficient",
            eligibleItemCount: msItems.length,
            source: "menustat_2022",
          });
          if (officialBypassReason) {
            console.log("[DISH_MENUSTAT:USED_FAST_FALLBACK]", {
              reason: officialBypassReason,
              officialElapsedMs: Date.now() - officialStartedAt,
              eligibleItemCount: msItems.length,
            });
          }
        } else {
          // Not enough MenuStat coverage either → friendly empty state.
          console.log("[DISH_MENUSTAT:SKIPPED]", {
            reason: "insufficient_eligible_items",
            eligibleItemCount: msItems.length,
          });
          menu = [];
        }
      } catch (e) {
        console.error("[fetch-menu] menustat consume error", (e as Error).message);
        menu = [];
      }
    }

    // Role-aware ranking: applied to whichever source produced the final menu
    // (official, PDF, search evidence, or MenuStat). Source discovery and
    // validation above are unchanged. This only re-sorts so meal-level items
    // outrank sides, sauces, desserts, and add-ons in the default Top 3.
    if (menu.length > 0) {
      menu = applyRoleAwareRanking(menu);
    }

    let confidenceScore = 0;
    if (menuConfidence === "high") confidenceScore = 0.9;
    else if (menuConfidence === "medium") confidenceScore = 0.65;
    else if (menu.length > 0) confidenceScore = 0.35;

    const menuSourceLabel = summarizeMenuSource(menuSource, menuConfidence);

    if (menu.length === 0) {
      console.log("[DISH_DISCOVERY:EMPTY_RESULT]", {
        reason: qualified.length === 0 ? "no_qualified_candidates" : "fewer_than_3_qualified",
        merged_count: merged.length,
        qualified_count: qualified.length,
      });
    } else {
      console.log("[DISH_DISCOVERY:FINAL_TOP3]", menu.slice(0, 3).map((m) => ({
        name: m.name,
        role: m.role,
        confidence: m.menuConfidence,
        signals: m.supportSignals,
        reviewMentions: m.reviewMentions ?? 0,
        hasRealReview: (m.reviewQuotes ?? []).length > 0,
      })));
      console.log("[DISH_TRACE:FETCH_MENU_RESPONSE]", {
        runId: body.runId,
        restaurantName: name,
        placeId: body.placeId,
        menuItemCount: menu.length,
        firstTen: menu.slice(0, 10).map((m) => ({ name: m.name, role: m.role })),
      });
    }

    console.log("[DISH_DISCOVERY:FINAL_MENU]", {
      final: menu.length,
      finalSource: menuSource,
      finalCount: menu.length,
      menuSource,
      officialCount: officialValidatedCount,
      fallbackCount: fallbackCandidateCount,
      fallbackUsed,
      menustatUsed,
      menustatMatchedKey,
      menustatItemCount,
    });


    const restaurant = {
      name,
      address,
      placeId: body.placeId,
      cuisine,
      latitude,
      longitude,
      logoUrl,
      menu,
      popularDishes,
      reviewQuotes,
      googleRating,
      googleRatingCount,
      menuSource,
      menuConfidence,
      menuConfidenceScore: confidenceScore,
      menuSourceLabel,
      menuSourceUrl: menuUrlSelected,
    };

    // Cache only when we have ≥3 evidence-backed dishes.
    if (body.placeId && menu.length >= 3) {
      try {
        const supaUrl = Deno.env.get("SUPABASE_URL");
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (supaUrl && serviceKey) {
          await fetch(`${supaUrl}/rest/v1/restaurant_cache`, {
            method: "POST",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates",
            },
            body: JSON.stringify({
              place_id: body.placeId,
              restaurant_name: name,
              logo_url: logoUrl ?? null,
              popular_dishes: popularDishes,
              review_quotes: reviewQuotes,
              menu_snapshot: { items: menu, pipelineVersion: PIPELINE_VERSION, fallbackUsed, menustatUsed, menustatMatchedKey },
              fetched_at: new Date().toISOString(),
            }),
          });
        }
      } catch (e) { console.error("[fetch-menu] cache write failed", e); }
    }

    return new Response(JSON.stringify({
      runId: body.runId,
      restaurant,
      source: menuSource === "official_website" ? "scrape" : "ai_fallback",
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[fetch-menu] error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "unknown" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

// pipeline tag: DISH_EVIDENCE_PIPELINE_V1 = true (PIPELINE_VERSION = "dish_evidence_v1")
void DISH_EVIDENCE_PIPELINE_V1;
