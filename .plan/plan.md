## Goal

Add a bounded **search-evidence fallback** inside `supabase/functions/fetch-menu/index.ts` that triggers when official-source Firecrawl scraping fails or is rate-limited, so restaurants like Raising Cane's and Sam's Place Belle Meade can still produce evidence-backed Top 3 picks. UI, recommendation engine, and `recommend` function are not touched.

## What stays the same

- All UI (Welcome, Home, Onboarding, Loading, Top 3 cards, Saved, Ask Sage, BottomNav)
- Response shape returned by `fetch-menu` (`Restaurant` with `menu: MenuItem[]`, `reviewQuotes`, `menuSource`, `menuConfidence`, etc.)
- `recommendationEngine.ts`, `recommend/index.ts`, `assistant/index.ts`, all React components
- `restaurant_cache` schema
- No-fake-reviews rule, beverage filtering, Title Case normalization, unlimited-user whitelist
- Existing official-source path: when Firecrawl returns ≥3 validated candidates, fallback never runs

## Files touched

Only `supabase/functions/fetch-menu/index.ts`. No DB migration. No frontend file changes. No new secrets — Firecrawl key is already configured.

---

## New behavior overview

```text
discoverEvidenceSources()  ── official host map ──► scrape ≤3 official URLs
                                                          │
                                          validated ≥3 ?  │
                                            yes ──────────┴────────► return as today
                                            no
                                            │
                              run searchEvidenceFallback()  (bounded)
                                            │
                              merge fallback + official candidates
                                            │
                              re-score, qualify, build menu, return
```

## Trigger rules for fallback

Run fallback **only** when at least one of:
1. Firecrawl `/map` returned zero usable URLs OR every official scrape returned `null` / <300 chars
2. Any Firecrawl call returned HTTP **429** for this request
3. Official extraction produced **fewer than 3** validated dish candidates

Skip fallback when official extraction already produced ≥3 validated candidates.

## Firecrawl 429 handling

- Wrap `firecrawlMap` and `firecrawlScrape` so they detect status `429` and set a request-scoped `firecrawlRateLimited` flag.
- Once flagged: stop issuing further Firecrawl `/map` and `/scrape` calls (existing budget already capped at 1 map set + ≤3 scrapes). Search-evidence fallback uses Firecrawl `/search`, which is a different endpoint and budget — it will still attempt **one** call; if that also returns 429 it short-circuits and emits `[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT]`.
- Log every 429 with: `placeId`, `name`, `url`, `operation: "map" | "scrape" | "search"`, `status: 429`.
- Never busy-retry. No exponential loops.

## Search-evidence fallback (bounded)

Implemented as a new internal function `searchEvidenceFallback({ name, address, city, websiteUri, cuisine, fcKey, lovableKey })` inside `fetch-menu/index.ts`.

### Step A — Generate restaurant-specific queries

Derive `city` from the Google Places `address` (last comma-separated segment with letters before the state/zip). Build up to 5 queries from this prioritized list, dropping any whose required field is missing:

1. `{name} {city} menu`
2. `{name} {city} popular dishes`
3. `{name} DoorDash menu {city}` (skipped if no city)
4. `{name} Uber Eats menu {city}`
5. `{name} site:allmenus.com OR site:menupages.com`

Hard cap: **5 queries**, deduped.

### Step B — Web search (Firecrawl `/search`)

Use Firecrawl `/search` (already authorized via existing `FIRECRAWL_API_KEY`) with:
```
{ query, limit: 5, scrapeOptions: { formats: ["markdown"], onlyMainContent: true } }
```
Per-call timeout 12s. Total bounded budget across the whole fallback:
- ≤ 5 search calls
- ≤ 3 result pages whose markdown we actually feed to the AI extractor (selected by source-priority score, see below)
- No follow-up scraping outside what `/search`'s `scrapeOptions` already returned

If `/search` returns 429 → log `FIRECRAWL_RATE_LIMIT` and stop.

### Step C — Score and filter result URLs

For every result URL produced by `/search`, compute a fallback source score:

| Pattern | Score | EvidenceKind |
|---|---|---|
| Same host as `websiteUri` | +9 | `official_site_snippet_match` |
| `*.toasttab.com`, `popmenu.com`, `*.bentobox*`, `square.site`, `order.*` | +8 | `ordering_provider_match` |
| `doordash.com/store`, `ubereats.com/store`, `grubhub.com/restaurant` | +7 | `delivery_menu_match` |
| `allmenus.com`, `menupages.com`, `singleplatform.com` | +6 | `delivery_menu_match` |
| Local food blogs / news (article pages with restaurant name in title) | +3 | `article_or_web_explicit_mention` |
| Otherwise mentions exact restaurant name in title or snippet | +1 | `search_result_exact_dish_mention` |

Reject URLs whose path matches: `/careers`, `/privacy`, `/cookie`, `/about`, `/gift`, `/app`, `/press`, `/investor`, `/jobs`, `recipe`, `wikipedia.org`, `tripadvisor.com/Tourism`, `yelp.com/biz_redir`, generic "best restaurants in X" listicles unless the result snippet/title contains a specific dish phrase plus the restaurant name.

Keep the **top 3** scored results for AI extraction.

### Step D — Extract dish candidates

For each kept result use the existing `aiExtractDishesFromMenuText(restaurantName, sourceUrl, markdown, lovableKey)` function — it already returns `RawCandidate[]` and is tuned to extract specific dish names. For results where only a snippet is available (no markdown), fall back to a smaller extractor prompt that takes `title + snippet` and asks for specific dish names mentioned for that exact restaurant.

Each extracted candidate becomes a `DishCandidate` with one or more `EvidenceItem`s, mapping the URL's source-priority kind from the table above.

### Step E — Validate (reuse existing `validateDishCandidate`)

Already rejects:
- single generic nouns ("chicken", "salad", "seafood")
- >8 tokens or sentences with verbs like "order", "earn", "satisfy"
- marketing words and page chrome
- beverages

We add **two extra checks** just for fallback candidates whose only evidence is a search snippet (`search_result_exact_dish_mention`):
1. The candidate name must appear verbatim (case-insensitive) inside the source snippet/markdown.
2. It must either (a) appear in ≥2 independent fallback sources, OR (b) co-occur within 60 chars of a food-context token: `combo|meal|platter|sandwich|salad|bowl|fries|toast|sauce|fingers|tenders|nuggets|biscuit|burger|taco|pizza|pasta|seafood|steak|salmon|chicken|wrap|roll`.

Pure generic mentions ("the chicken was good", "great breakfast", "healthy options") never produce a candidate because the validator already rejects single generic nouns and the food-context check requires a multi-token specific phrase.

### Step F — Merge with official candidates

After fallback returns its `DishCandidate[]`:
1. Concatenate official candidates + fallback candidates.
2. Run existing `mergeCandidates()` (uses `isSameDish` token-overlap).
3. On merge, keep the strongest evidence kind and union supportSignals.
4. Re-run existing `scoreDishEvidence()` (multi-source +3 bonus naturally rewards dishes confirmed by both official + fallback).
5. Apply existing qualification threshold (`evidenceScore ≥ 5`, or ≥2 review mentions for review-only).

### Step G — Map to MenuItem (existing `candidateToMenuItem`)

No changes needed — confidence is already derived from strongest evidence kind. We extend the `EvidenceKind` union with the four new fallback kinds and add their weights:

| Kind | Weight |
|---|---|
| `delivery_menu_match` | 6 (already exists) |
| `ordering_provider_match` | 7 (new — slightly under official ordering) |
| `official_site_snippet_match` | 5 |
| `search_result_exact_dish_mention` | 2 |

`article_or_web_explicit_mention` (4) and `review_explicit_mention` (3, capped 6) already exist.

Confidence mapping:
- `delivery_menu_match` / `ordering_provider_match` → `medium`
- `official_site_snippet_match` → `medium`
- `article_or_web_explicit_mention` only → `medium_low`
- `search_result_exact_dish_mention` only → `medium_low`

## No-fake-reviews rule

Untouched. Fallback never synthesizes reviewQuotes. Only real Google review snippets (already attached during the existing review-extraction step) populate `reviewQuotes`. If a fallback dish has no real Google review supporting it, its `reviewQuotes` array stays empty.

## Caching

Only cache when **≥3 qualified candidates** exist (already enforced). Inside `menu_snapshot` JSONB, alongside existing `pipelineVersion: "dish_evidence_v1"`, add `fallbackUsed: true | false`. Empty results are still not cached.

## New / modified logs

```
[DISH_DISCOVERY:FIRECRAWL_RATE_LIMIT] { placeId, name, url, operation, status: 429 }
[DISH_DISCOVERY:FALLBACK_TRIGGERED]   { reason, placeId, name, validatedCountBeforeFallback }
[DISH_DISCOVERY:FALLBACK_QUERIES]     { queries: string[] }
[DISH_DISCOVERY:FALLBACK_SOURCES]     { considered: [{ url, sourceType, score }], accepted, rejected }
[DISH_DISCOVERY:FALLBACK_CANDIDATES]  { raw: [{ name, evidenceKind, sourceType, sourceUrl }] }
[DISH_DISCOVERY:FALLBACK_VALIDATED]   { names, supportSignals }
[DISH_DISCOVERY:FINAL_MENU]           { final, officialCount, fallbackCount, fallbackUsed }
```

The existing `IDENTITY`, `SOURCES`, `RAW_CANDIDATES`, `VALIDATED_CANDIDATES`, `EVIDENCE_SCORES`, `FINAL_TOP3`, `EMPTY_RESULT` logs stay.

## Hard limits (anti-runaway)

- ≤ 5 fallback search queries per request
- ≤ 5 results per query
- ≤ 3 markdown pages fed to the AI extractor
- Each `/search` call ≤ 12s timeout
- One 429 stops all further Firecrawl calls for this request
- No recursion, no follow-up crawling, no per-result re-scraping
- Total fallback wall-clock budget ~25s, comfortably inside the existing 90s client timeout

## Acceptance check

1. Chick-fil-A (already works): logs show `[DISH_DISCOVERY:FALLBACK_TRIGGERED]` is **not** emitted; behavior identical to today.
2. Raising Cane's: official scrape returns nothing → `FALLBACK_TRIGGERED` with `reason: "no_official_text"`, fallback finds dishes like "The Box Combo", "Caniac Combo", "Chicken Fingers", "Crinkle-Cut Fries", "Cane's Sauce" via DoorDash / official-snippet sources, Top 3 renders with `medium` confidence.
3. Sam's Place Belle Meade: fallback runs, either produces ≥3 evidence-backed dishes from local articles / delivery sources, or gracefully returns the existing empty-state UI — never fabricated dishes.
4. A simulated Firecrawl 429: `FIRECRAWL_RATE_LIMIT` log emitted, no retry storm, fallback search attempted once, then graceful empty if it also 429s.
5. Top 3 cards visually unchanged. "What diners say" only appears when real Google review text exists for that dish.
6. `[DISH_DISCOVERY:FINAL_MENU]` shows `officialCount`, `fallbackCount`, `fallbackUsed`.

## Out of scope

- No UI changes
- No new tables / columns / migrations
- No new third-party providers (Firecrawl `/search` already available via existing key)
- No restaurant-specific hardcoded menus
- No OCR
- No broad uncontrolled crawling
- No changes to `recommend`, `assistant`, or `recommendationEngine`