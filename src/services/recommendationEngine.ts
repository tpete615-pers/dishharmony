import type {
  Allergy,
  HealthProfile,
  MealContext,
  MenuItem,
  PrimaryGoal,
} from "@/types/domain";

// ---------- Hard constraint filtering (NEVER ai-overridable) ----------

const ALLERGEN_KEYWORDS: Record<Allergy, string[]> = {
  milk: ["milk", "dairy", "cheese", "butter", "cream", "yogurt", "queso", "sour cream"],
  eggs: ["egg", "mayo", "mayonnaise", "aioli"],
  peanuts: ["peanut"],
  tree_nuts: ["almond", "cashew", "walnut", "pecan", "pistachio", "hazelnut", "macadamia", "tree nut"],
  soy: ["soy", "tofu", "edamame", "tempeh", "soya"],
  wheat: ["wheat", "bread", "tortilla", "flour", "pasta", "noodle", "bun", "breaded"],
  fish: ["fish", "salmon", "tuna", "cod", "tilapia", "anchovy"],
  shellfish: ["shrimp", "lobster", "crab", "scallop", "clam", "oyster", "shellfish", "prawn"],
  sesame: ["sesame", "tahini"],
};

const MEAT_KEYWORDS = ["chicken", "beef", "pork", "bacon", "sausage", "ham", "turkey", "lamb", "duck", "carnitas", "barbacoa", "steak", "meat"];
const SEAFOOD_KEYWORDS = ["fish", "salmon", "tuna", "shrimp", "lobster", "crab", "scallop", "anchovy", "tilapia", "cod"];
const ANIMAL_KEYWORDS = [...MEAT_KEYWORDS, ...SEAFOOD_KEYWORDS, "egg", "milk", "cheese", "butter", "cream", "yogurt", "honey"];
const GLUTEN_KEYWORDS = ["wheat", "bread", "tortilla", "flour", "pasta", "noodle", "bun", "breaded", "barley", "rye", "soy sauce"];
const DAIRY_KEYWORDS = ALLERGEN_KEYWORDS.milk;

// Beverages are excluded from recommendations — Dish Harmony is food-only.
// Backstop for menus saved before the server-side filter was added.
const BEVERAGE_CATEGORY_RE = /\b(beverage|drink|cocktail|mocktail|wine|beer|spirit|liquor|cider|sake|coffee|tea|juice|soda|smoothie|shake|bar list|wine list|drinks? menu|by the glass|by the bottle|on tap|draft)\b/i;
const BEVERAGE_NAME_RE = /\b(latte|cappuccino|espresso|macchiato|americano|mocha|cortado|flat white|cold brew|matcha|chai|kombucha|lemonade|iced tea|sweet tea|hot tea|hot chocolate|cocoa|milkshake|smoothie|frappe|frappuccino|soda|cola|coke|pepsi|sprite|fanta|root beer|ginger ale|tonic|seltzer|sparkling water|still water|mineral water|juice|nectar|lassi|horchata|aguas? fresca|margarita|mojito|martini|negroni|old fashioned|manhattan|daiquiri|sangria|spritz|aperol|champagne|prosecco|cava|rosé|rose wine|red wine|white wine|chardonnay|sauvignon|cabernet|merlot|pinot|riesling|malbec|shiraz|tempranillo|ipa|lager|pilsner|stout|porter|ale|cider|whiskey|bourbon|tequila|mezcal|vodka|gin|rum|scotch|brandy|cognac)\b/i;
function isBeverage(item: MenuItem): boolean {
  const tags = (item.tags ?? []).map((t) => String(t).toLowerCase());
  if (tags.some((t) => /beverage|drink|cocktail|wine|beer|coffee|tea|juice|soda/.test(t))) return true;
  const cat = (item as { category?: string }).category;
  if (cat && BEVERAGE_CATEGORY_RE.test(cat)) return true;
  const name = item.name ?? "";
  if (BEVERAGE_NAME_RE.test(name)) return true;
  if (/^(coffee|tea|water|milk|juice|soda|wine|beer|cocktail)s?$/i.test(name.trim())) return true;
  return false;
}

// Title Case so dish names appear uniformly in the Top 3 cards regardless of
// whether the source menu used ALL CAPS, all lowercase, or mixed.
const TITLECASE_LOWERCASE_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "de", "du", "el", "en", "for",
  "in", "la", "le", "of", "on", "or", "the", "to", "vs", "via", "with", "y",
]);
export function toTitleCaseDish(input: string): string {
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

function itemText(item: MenuItem): string {
  return [item.name, item.description, ...(item.ingredients ?? [])].filter(Boolean).join(" ").toLowerCase();
}

function containsAny(haystack: string, needles: string[]): boolean {
  return needles.some((n) => haystack.includes(n.toLowerCase()));
}

export interface FilterResult {
  safe: MenuItem[];
  excluded: { item: MenuItem; reason: string }[];
}

export function applyHardConstraints(menu: MenuItem[], profile: HealthProfile): FilterResult {
  const safe: MenuItem[] = [];
  const excluded: { item: MenuItem; reason: string }[] = [];

  for (const rawItem of menu) {
    // Drop beverages entirely — Dish Harmony recommends food only — and
    // normalize the dish name to Title Case for uniform Top 3 card display.
    if (isBeverage(rawItem)) continue;
    const item: MenuItem = { ...rawItem, name: toTitleCaseDish(rawItem.name) };
    const text = itemText(item);
    const tags = (item.tags ?? []).map((t) => t.toLowerCase());

    let blockReason: string | null = null;
    for (const allergen of profile.allergies) {
      const keywords = ALLERGEN_KEYWORDS[allergen];
      if (containsAny(text, keywords)) {
        blockReason = `Contains ${allergen.replace("_", " ")} (allergy)`;
        break;
      }
    }
    if (!blockReason && profile.allergiesOther && profile.allergiesOther.trim().length >= 2) {
      const otherTokens = profile.allergiesOther.toLowerCase().split(/[,;\s]+/).filter((t) => t.length >= 3);
      if (otherTokens.length && containsAny(text, otherTokens)) {
        blockReason = `Contains ${profile.allergiesOther} (allergy)`;
      }
    }

    if (!blockReason && profile.dietaryLifestyle.includes("vegan")) {
      if (containsAny(text, ANIMAL_KEYWORDS) && !tags.includes("vegan")) blockReason = "Not vegan";
    } else if (!blockReason && profile.dietaryLifestyle.includes("vegetarian")) {
      if (containsAny(text, [...MEAT_KEYWORDS, ...SEAFOOD_KEYWORDS]) && !tags.includes("vegetarian") && !tags.includes("vegan")) blockReason = "Not vegetarian";
    } else if (!blockReason && profile.dietaryLifestyle.includes("pescatarian")) {
      if (containsAny(text, MEAT_KEYWORDS) && !tags.includes("vegetarian") && !tags.includes("vegan") && !tags.includes("pescatarian")) blockReason = "Not pescatarian";
    }

    if (!blockReason && profile.dietaryRestrictions.includes("gluten_free")) {
      if (containsAny(text, GLUTEN_KEYWORDS) && !tags.includes("gluten_free")) blockReason = "Contains gluten";
    }
    if (!blockReason && (profile.dietaryRestrictions.includes("dairy_free") || profile.dietaryRestrictions.includes("lactose_free"))) {
      if (containsAny(text, DAIRY_KEYWORDS) && !tags.includes("dairy_free")) blockReason = "Contains dairy";
    }

    if (blockReason) excluded.push({ item, reason: blockReason });
    else safe.push(item);
  }

  return { safe, excluded };
}

export function applyMealAvoid(menu: MenuItem[], avoid?: string): MenuItem[] {
  if (!avoid || avoid.trim().length < 2) return menu;
  const tokens = avoid.toLowerCase().split(/[,;]/).map((t) => t.trim()).filter((t) => t.length >= 3);
  if (!tokens.length) return menu;
  return menu.filter((item) => {
    const text = itemText(item);
    return !tokens.some((t) => text.includes(t));
  });
}

// ---------- Scoring ----------

interface ScoredItem { item: MenuItem; score: number; }

const FRIED_KEYWORDS = ["fried", "fry", "crispy", "tempura", "battered", "breaded"];
const HEAVY_KEYWORDS = ["creamy", "alfredo", "fettuccine", "mac and cheese", "loaded", "smothered", "queso"];
const SUGARY_KEYWORDS = ["sweet", "glaze", "honey", "teriyaki", "bbq", "barbeque", "syrup", "sugar"];
const REFINED_CARB_KEYWORDS = ["white rice", "rice", "tortilla", "bread", "pasta", "noodle", "bun", "fries"];
const PROCESSED_MEAT = ["bacon", "sausage", "ham", "salami", "pepperoni", "deli"];
const SAUCE_DRESSING = ["sauce", "dressing", "dip", "marinade"];
const VEG_KEYWORDS = ["vegetable", "veggie", "lettuce", "spinach", "kale", "salad", "broccoli", "pepper", "tomato", "onion", "fajita", "greens"];
const PROTEIN_KEYWORDS = ["chicken", "steak", "beef", "salmon", "tuna", "shrimp", "tofu", "egg", "beans", "carnitas", "barbacoa", "turkey", "fish"];
const GRILLED_KEYWORDS = ["grilled", "baked", "roasted", "broiled"];
const WHOLE_GRAIN_KEYWORDS = ["quinoa", "brown rice", "whole grain", "oats", "farro"];
const HEALTHY_FAT_KEYWORDS = ["avocado", "olive oil", "nuts", "seeds"];

function has(text: string, words: string[]): boolean { return words.some((w) => text.includes(w)); }

// Per-goal modifier — additive across multiple selected goals
function scoreForGoal(item: MenuItem, goal: PrimaryGoal): number {
  const text = itemText(item);
  const tags = (item.tags ?? []).map((t) => t.toLowerCase());
  let score = 0;

  const isFried = has(text, FRIED_KEYWORDS) || tags.includes("fried");
  const isHeavy = has(text, HEAVY_KEYWORDS);
  const hasSugar = has(text, SUGARY_KEYWORDS);
  const hasRefinedCarb = has(text, REFINED_CARB_KEYWORDS);
  const hasProcessedMeat = has(text, PROCESSED_MEAT);
  const hasSauce = has(text, SAUCE_DRESSING);
  const hasVeg = has(text, VEG_KEYWORDS) || tags.includes("vegetarian") || tags.includes("vegan");
  const hasProtein = has(text, PROTEIN_KEYWORDS) || tags.includes("high_protein");
  const isGrilled = has(text, GRILLED_KEYWORDS) || tags.includes("grilled");
  const hasWholeGrain = has(text, WHOLE_GRAIN_KEYWORDS);
  const hasHealthyFat = has(text, HEALTHY_FAT_KEYWORDS);

  switch (goal) {
    case "balanced":
      if (hasProtein) score += 6;
      if (hasVeg) score += 8;
      if (isGrilled) score += 5;
      if (isFried) score -= 12;
      if (isHeavy) score -= 8;
      break;
    case "high_protein":
    case "muscle_gain":
      if (hasProtein) score += 14;
      if (tags.includes("high_protein")) score += 6;
      if (item.protein && item.protein >= 30) score += 8;
      if (!hasProtein) score -= 8;
      break;
    case "weight_loss":
      if (hasProtein) score += 8;
      if (hasVeg) score += 10;
      if (isGrilled) score += 6;
      if (isFried) score -= 18;
      if (isHeavy) score -= 14;
      if (hasRefinedCarb && !hasProtein) score -= 6;
      if (item.calories && item.calories > 800) score -= 10;
      break;
    case "blood_sugar":
      if (hasProtein) score += 8;
      if (hasVeg) score += 8;
      if (hasWholeGrain) score += 6;
      if (tags.includes("lower_carb")) score += 8;
      if (hasSugar) score -= 14;
      if (hasRefinedCarb) score -= 10;
      break;
    case "lower_sodium":
      if (isGrilled) score += 6;
      if (hasProcessedMeat) score -= 18;
      if (hasSauce) score -= 6;
      if (item.sodium && item.sodium > 1000) score -= 16;
      if (item.sodium && item.sodium < 600) score += 8;
      if (tags.includes("lower_sodium")) score += 8;
      break;
    case "heart_healthy":
      if (hasHealthyFat) score += 6;
      if (hasVeg) score += 6;
      if (hasWholeGrain) score += 4;
      if (isGrilled) score += 4;
      if (hasProcessedMeat) score -= 12;
      if (isFried) score -= 12;
      if (isHeavy) score -= 10;
      break;
    case "gut_friendly":
      if (hasVeg) score += 8;
      if (hasWholeGrain) score += 6;
      if (item.fiber && item.fiber >= 6) score += 6;
      if (isFried) score -= 8;
      if (isHeavy) score -= 6;
      break;
    case "more_energy":
      if (hasProtein) score += 6;
      if (hasWholeGrain) score += 4;
      if (hasVeg) score += 4;
      if (hasSugar) score -= 8;
      if (isHeavy) score -= 6;
      break;
    case "anti_inflammatory":
      if (hasHealthyFat) score += 6;
      if (hasVeg) score += 8;
      if (hasWholeGrain) score += 4;
      if (hasProcessedMeat) score -= 12;
      if (isFried) score -= 10;
      if (hasSugar) score -= 6;
      break;
  }
  return score;
}

function adjustForPreferences(score: number, item: MenuItem, profile: HealthProfile): number {
  const text = itemText(item);
  const tags = (item.tags ?? []).map((t) => t.toLowerCase());
  let s = score;
  for (const pref of profile.foodPreferences) {
    switch (pref) {
      case "higher_protein":
        if (has(text, PROTEIN_KEYWORDS) || tags.includes("high_protein")) s += 5; else s -= 2;
        break;
      case "more_filling":
        if (has(text, PROTEIN_KEYWORDS) && has(text, VEG_KEYWORDS)) s += 4;
        break;
      case "lighter":
        if (has(text, ["salad", "bowl", "lettuce", "greens"])) s += 5;
        if (has(text, HEAVY_KEYWORDS)) s -= 5;
        break;
      case "more_vegetables":
        if (has(text, VEG_KEYWORDS)) s += 5;
        break;
      case "avoid_fried":
        if (has(text, FRIED_KEYWORDS)) s -= 10;
        break;
      case "grilled_or_baked":
        if (has(text, GRILLED_KEYWORDS)) s += 5;
        break;
      case "lower_carb":
        if (has(text, REFINED_CARB_KEYWORDS)) s -= 5;
        if (tags.includes("lower_carb")) s += 5;
        break;
    }
  }
  return s;
}

function adjustForMealContext(score: number, item: MenuItem, ctx: MealContext): number {
  const text = itemText(item);
  let s = score;
  if (ctx.hungerLevel === "very") {
    if (has(text, PROTEIN_KEYWORDS) && has(text, VEG_KEYWORDS)) s += 4;
    if (has(text, ["salad"]) && !has(text, PROTEIN_KEYWORDS)) s -= 4;
  } else if (ctx.hungerLevel === "not_very") {
    if (has(text, ["salad", "bowl", "lettuce"])) s += 4;
    if (has(text, HEAVY_KEYWORDS)) s -= 4;
  }
  if (ctx.mood === "light") {
    if (has(text, ["salad", "lettuce", "greens"])) s += 4;
    if (has(text, HEAVY_KEYWORDS)) s -= 5;
  } else if (ctx.mood === "filling") {
    if (has(text, PROTEIN_KEYWORDS)) s += 4;
  } else if (ctx.mood === "comforting") {
    if (has(text, ["bowl", "burrito", "pasta", "rice"])) s += 3;
  }
  if (ctx.approach === "health") {
    if (has(text, FRIED_KEYWORDS) || has(text, HEAVY_KEYWORDS)) s -= 5;
  } else if (ctx.approach === "enjoy") {
    if (has(text, FRIED_KEYWORDS) || has(text, HEAVY_KEYWORDS)) s += 3;
  }
  return s;
}

// Eating-style trim: tilt toward taste vs health
function adjustForEatingStyle(score: number, item: MenuItem, profile: HealthProfile): number {
  const text = itemText(item);
  if (profile.eatingStyle === "taste_first") {
    if (has(text, FRIED_KEYWORDS) || has(text, HEAVY_KEYWORDS) || has(text, SUGARY_KEYWORDS)) return score + 4;
  } else if (profile.eatingStyle === "health_first") {
    if (has(text, FRIED_KEYWORDS) || has(text, HEAVY_KEYWORDS)) return score - 5;
  }
  return score;
}

// Taste profile boost: dishes/cuisines the user said they liked
function adjustForTasteProfile(score: number, item: MenuItem, profile: HealthProfile): number {
  if (!profile.tasteProfile.length) return score;
  const text = itemText(item);
  const tokens = profile.tasteProfile
    .flatMap((d) => d.toLowerCase().split(/[\s/-]+/))
    .filter((t) => t.length >= 4);
  const hits = new Set(tokens.filter((t) => text.includes(t))).size;
  return score + Math.min(hits * 3, 9);
}

// Popularity boost: dishes praised online matter A LOT — half the magic of Top 3
// is surfacing the highest-rated dishes that ALSO fit the user's profile.
function adjustForPopularity(score: number, item: MenuItem): number {
  if (!item.popularity) return score;
  // popularity is 0-100 from review extraction. Up to +25.
  return score + Math.round(item.popularity / 4);
}

// Evidence-weighted bias: prefer items with stronger menu confidence.
// This is intentionally small — it tilts ties toward better-supported dishes
// without hard-blocking weak-evidence items.
function adjustForMenuConfidence(score: number, item: MenuItem): number {
  switch (item.menuConfidence) {
    case "high": return score + 6;
    case "medium": return score + 3;
    case "medium_low": return score - 2;
    case "low": return score - 5;
    default: return score;
  }
}

export interface RankedItem {
  item: MenuItem;
  rawScore: number;
  matchScore: number; // 0-100 normalized (kept for legacy/sorting)
  popularityTier: "fan_favorite" | "well_liked" | "hidden_gem" | "solid_pick" | "top_match" | "chef_pick";
  popularityNote: string;
}

function tierFor(item: MenuItem, rankIdx: number): { tier: RankedItem["popularityTier"]; note: string } {
  const pop = item.popularity ?? 0;
  const mentions = (item as any).reviewMentions ?? 0;
  if (pop >= 60) return { tier: "fan_favorite", note: mentions ? "Praised in review text and still fits your profile" : "A standout order with strong profile fit" };
  if (pop >= 30) return { tier: "well_liked", note: "Diner praise nudged this higher on your list" };
  if (pop >= 10) return { tier: "hidden_gem", note: "A quieter find that still lines up well" };
  // No popularity signal for THIS specific item — differentiate by rank so the
  // top 3 don't all carry the same label.
  return fallbackTierByRank(rankIdx, 0);
}

// When NO menu item has any popularity data (reviews scrape failed),
// give the engine's top picks differentiated tiers by their relative score
// so the UI never shows three identical labels. We avoid popularity-flavored
// tiers (fan_favorite / well_liked) here since we have no review evidence —
// instead we lean on match-quality language.
function fallbackTierByRank(rank: number, _scoreGap: number): { tier: RankedItem["popularityTier"]; note: string } {
  if (rank === 0) return { tier: "top_match", note: "Best overall balance of your goals, taste, and meal mood" };
  if (rank === 1) return { tier: "chef_pick", note: "A flavorful runner-up with a strong profile match" };
  if (rank === 2) return { tier: "hidden_gem", note: "A quieter pick worth considering tonight" };
  return { tier: "solid_pick", note: "Chosen for fit, not crowd hype" };
}

export function rankMenu(
  menu: MenuItem[],
  profile: HealthProfile,
  context: MealContext,
): RankedItem[] {
  const scored: ScoredItem[] = menu.map((item) => {
    let s = 50; // baseline
    for (const goal of profile.primaryGoals) s += scoreForGoal(item, goal);
    s = adjustForPreferences(s, item, profile);
    s = adjustForMealContext(s, item, context);
    s = adjustForEatingStyle(s, item, profile);
    s = adjustForTasteProfile(s, item, profile);
    s = adjustForPopularity(s, item);
    s = adjustForMenuConfidence(s, item);

    // Nutrition signals (when present)
    if (item.protein && item.protein >= 25) s += 3;
    if (item.fiber && item.fiber >= 5) s += 2;

    return { item, score: s };
  });
  scored.sort((a, b) => b.score - a.score);
  const topScore = scored[0]?.score ?? 0;
  return scored.map((s, idx) => {
    const t = (s.item.popularity ?? 0) > 0
      ? tierFor(s.item, idx)
      : fallbackTierByRank(idx, topScore - s.score);
    return {
      item: s.item,
      rawScore: s.score,
      matchScore: Math.max(55, Math.min(98, Math.round(s.score + 15))),
      popularityTier: t.tier,
      popularityNote: t.note,
    };
  });
}

// Mirrors the backend role-aware adjustments so the client engine preserves
// the backend's Top 3 ordering. Without this, a "side" with a high health
// score could leapfrog a true main meal in the UI even though the backend
// already classified it correctly.
const ROLE_SCORE_ADJUSTMENT: Record<NonNullable<MenuItem["role"]>, number> = {
  main_meal: 12,
  small_plate: 2,
  unknown: 0,
  side: -18,
  dessert: -18,
  add_on: -25,
  sauce: -35,
  beverage: -100,
};

function applyRoleAdjustments(ranked: RankedItem[]): RankedItem[] {
  if (!ranked.length) return ranked;
  const adjusted = ranked.map((r) => {
    const role = r.item.role ?? "unknown";
    const adj = ROLE_SCORE_ADJUSTMENT[role] ?? 0;
    return { ...r, rawScore: r.rawScore + adj };
  });
  adjusted.sort((a, b) => b.rawScore - a.rawScore);
  // Hard rule: sauces and add-ons must not appear in default Top 3.
  const top: RankedItem[] = [];
  const banished: RankedItem[] = [];
  for (const r of adjusted) {
    const role = r.item.role ?? "unknown";
    if (role === "sauce" || role === "add_on") banished.push(r);
    else top.push(r);
  }
  return [...top, ...banished];
}

// ---------- Top 3 diversity pass ----------
// Many menus list the same core dish with different side combos
// ("Lemon Chicken Soup with Caesar Salad" / "...with Greek Salad" / ...).
// Without a diversity pass, all 3 cards become near-duplicates. This helper
// strips minor side/modifier phrases so we can detect base-dish duplicates
// while keeping genuinely different dishes (Salmon Crudo vs Pan-Seared Salmon,
// Chicken Bowl vs Chicken Wrap, Burger vs Salad, etc.) distinct.
const SIDE_MODIFIER_RES: RegExp[] = [
  /\bwith\s+(caesar|greek|mediterranean|garden|house|side)\s+salad\b/gi,
  /\bwith\s+(fries|french fries|chips|rice|brown rice|white rice|potatoes?|mashed potatoes?|toast|garlic bread|bread|coleslaw|slaw|vegetables?|veggies?)\b/gi,
  /\bwith\s+(sauce|dressing|aioli|dip)\b/gi,
  /\bchoice of (side|sides|salad|dressing|sauce)\b/gi,
  /\b(served|comes) with[^,()]+/gi,
  /\b&?\s*side\s+salad\b/gi,
];

export function normalizedBaseDishKey(item: MenuItem): string {
  let n = (item.name || "").toLowerCase();
  for (const re of SIDE_MODIFIER_RES) n = n.replace(re, " ");
  n = n
    .replace(/[(),]/g, " ")
    .replace(/\s+(and|&)\s+$/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return n;
}

interface DiversityLogEntry { name: string; baseDishKey: string; reason: string; }

function applyDiversityPass(
  ranked: RankedItem[],
  topN = 3,
): { diversified: RankedItem[]; debug: { selectedTop3: DiversityLogEntry[]; skippedDuplicates: DiversityLogEntry[] } } {
  if (ranked.length <= topN) {
    return {
      diversified: ranked,
      debug: {
        selectedTop3: ranked.map((r) => ({ name: r.item.name, baseDishKey: normalizedBaseDishKey(r.item), reason: "kept (under limit)" })),
        skippedDuplicates: [],
      },
    };
  }
  const selected: RankedItem[] = [];
  const selectedKeys = new Set<string>();
  const skipped: RankedItem[] = [];
  const skippedDuplicates: DiversityLogEntry[] = [];

  for (const r of ranked) {
    if (selected.length >= topN) break;
    const key = normalizedBaseDishKey(r.item);
    if (selectedKeys.has(key)) {
      skipped.push(r);
      skippedDuplicates.push({ name: r.item.name, baseDishKey: key, reason: `near-duplicate of an already-selected pick (key="${key}")` });
      continue;
    }
    selected.push(r);
    selectedKeys.add(key);
  }

  // Backfill if diversity left fewer than topN.
  if (selected.length < topN) {
    for (const s of skipped) {
      if (selected.length >= topN) break;
      selected.push(s);
    }
  }

  const selectedSet = new Set(selected.map((r) => r.item));
  const tail = ranked.filter((r) => !selectedSet.has(r.item));

  const selectedTop3: DiversityLogEntry[] = selected.slice(0, topN).map((r) => ({
    name: r.item.name, baseDishKey: normalizedBaseDishKey(r.item), reason: "selected",
  }));

  return { diversified: [...selected, ...tail], debug: { selectedTop3, skippedDuplicates } };
}

export function buildSafeRanking(
  menu: MenuItem[],
  profile: HealthProfile,
  context: MealContext,
): { ranked: RankedItem[]; excluded: { item: MenuItem; reason: string }[] } {
  const { safe, excluded } = applyHardConstraints(menu, profile);
  const afterAvoid = applyMealAvoid(safe, context.avoidThisMeal);
  const ranked = rankMenu(afterAvoid, profile, context);
  const roleAdjusted = applyRoleAdjustments(ranked);
  const { diversified, debug } = applyDiversityPass(roleAdjusted, 3);
  console.log("[DISH_RANKING:DIVERSITY_PASS]", {
    originalTopCandidates: roleAdjusted.slice(0, 6).map((r) => ({ name: r.item.name, baseDishKey: normalizedBaseDishKey(r.item), score: r.rawScore })),
    selectedTop3: debug.selectedTop3,
    skippedDuplicates: debug.skippedDuplicates,
  });
  return { ranked: diversified, excluded };
}
