// Core domain types for Dish Harmony

// Multi-select health goals (refined, more specific than v1)
export type PrimaryGoal =
  | "high_protein"
  | "lower_sodium"
  | "blood_sugar"
  | "heart_healthy"
  | "gut_friendly"
  | "weight_loss"
  | "muscle_gain"
  | "more_energy"
  | "anti_inflammatory"
  | "balanced";

export const PRIMARY_GOAL_LABEL: Record<PrimaryGoal, string> = {
  high_protein: "High protein",
  lower_sodium: "Lower sodium",
  blood_sugar: "Blood-sugar friendly",
  heart_healthy: "Heart-healthy",
  gut_friendly: "Gut-friendly",
  weight_loss: "Weight loss",
  muscle_gain: "Muscle gain",
  more_energy: "More energy",
  anti_inflammatory: "Anti-inflammatory",
  balanced: "Balanced eating",
};

export type DietaryLifestyle = "vegetarian" | "vegan" | "halal" | "kosher" | "pescatarian";
export type DietaryRestriction = "gluten_free" | "dairy_free" | "lactose_free";
export type Allergy =
  | "milk"
  | "eggs"
  | "peanuts"
  | "tree_nuts"
  | "soy"
  | "wheat"
  | "fish"
  | "shellfish"
  | "sesame";

export type FoodPreference =
  | "higher_protein"
  | "more_filling"
  | "lighter"
  | "more_vegetables"
  | "avoid_fried"
  | "grilled_or_baked"
  | "lower_carb";

// Reframed: how should we tune your picks (no guilt language)
export type EatingStyle = "taste_first" | "balanced" | "health_first";

// How the AI talks to you
export type AssistantPersona =
  | "supportive_coach"   // warm encourager, never judgmental
  | "menu_sommelier"     // taste-leaning, picks the best-tasting dish that fits
  | "no_nonsense"        // direct, fact-forward, minimal fluff
  | "easygoing";         // casual best-friend energy

export const PERSONA_LABEL: Record<AssistantPersona, string> = {
  supportive_coach: "Supportive coach",
  menu_sommelier: "Menu sommelier",
  no_nonsense: "Straight-shooter",
  easygoing: "Easygoing friend",
};

export interface HealthProfile {
  primaryGoals: PrimaryGoal[];
  dietaryLifestyle: DietaryLifestyle[];
  dietaryRestrictions: DietaryRestriction[];
  allergies: Allergy[];
  allergiesOther?: string;
  foodPreferences: FoodPreference[];
  eatingStyle: EatingStyle;
  assistantPersona: AssistantPersona;
  tasteProfile: string[]; // dish names the user liked in the taste picker
  healthContext?: string;
  healthContextSkipped?: boolean;
}

export type HungerLevel = "not_very" | "moderate" | "very";
export type MealApproach = "health" | "balance" | "enjoy";
export type MealMood = "light" | "filling" | "comforting" | "no_preference";

export interface MealContext {
  avoidThisMeal?: string;
  hungerLevel: HungerLevel;
  approach: MealApproach;
  mood: MealMood;
}

export interface MenuItem {
  name: string;
  description?: string;
  ingredients?: string[];
  category?: string;
  tags?: string[];
  popularity?: number; // 0-100, derived from review mentions
  reviewMentions?: number; // raw count of times praised in scraped reviews
  calories?: number;
  protein?: number;
  carbs?: number;
  fiber?: number;
  sodium?: number;
  fat?: number;
  reviewQuotes?: string[]; // full verbatim review text for THIS dish
  // Evidence-weighted sourcing metadata.
  menuConfidence?: "high" | "medium" | "medium_low" | "low";
  supportSignals?: string[]; // e.g. ["official_menu_page", "official_website", "google_reviews"]
  // Backend-classified dish role; preserved client-side so the engine doesn't
  // re-rank sauces/sides above mains. Set by the fetch-menu function.
  role?: "main_meal" | "small_plate" | "side" | "sauce" | "dessert" | "beverage" | "add_on" | "unknown";
}

export interface Restaurant {
  name: string;
  address?: string;
  placeId?: string;
  cuisine?: string;
  logoUrl?: string;
  latitude?: number;
  longitude?: number;
  menu: MenuItem[];
  popularDishes?: string[];     // names the public praises
  reviewQuotes?: ReviewQuote[]; // raw extracted quotes
  googleRating?: number;
  googleRatingCount?: number;
  // Provenance for the menu data feeding the Top 3 engine.
  menuSource?: "official_website" | "best_available" | "unavailable";
  menuConfidence?: "high" | "medium" | "low";
  menuConfidenceScore?: number;
  menuSourceLabel?: string;
  menuSourceUrl?: string | null;
}

export interface ReviewQuote {
  dish: string;       // dish name (lowercase, normalized)
  quote: string;      // short snippet from a review
  source?: string;    // 'google' | url | etc
}

// Popularity tier — replaces % match in the UI
export type PopularityTier = "fan_favorite" | "well_liked" | "hidden_gem" | "solid_pick" | "top_match" | "chef_pick";

export const POPULARITY_LABEL: Record<PopularityTier, string> = {
  fan_favorite: "🔥 Review-backed favorite",
  well_liked: "💚 Diners keep coming back",
  hidden_gem: "✨ Quiet standout",
  solid_pick: "🎯 Tuned to your profile",
  top_match: "🥇 Best fit right now",
  chef_pick: "👨‍🍳 Worth your fork",
};

export interface Recommendation {
  rank: number;
  itemName: string;
  matchScore: number; // 0-100 (kept for legacy/sorting; not displayed)
  popularityTier: PopularityTier;
  popularityNote: string; // short positive note explaining why the badge appears
  pitch: string;          // sommelier-style 1-2 sentence sell line
  whyWorks: string[];
  headsUp: string[];
  healthierTwist: string[];
  tags: string[];
  reviewQuotes?: string[];
  greyPhrase?: string;
}

export interface Conversation {
  id: string;
  title: string;
  restaurantName?: string;
  restaurantPlaceId?: string;
  restaurantAddress?: string;
  savedRestaurantId?: string;
  source: "home" | "recommendations" | "saved";
  createdAt: string;
  updatedAt: string;
}

export interface SavedRestaurant {
  id: string;
  restaurantName: string;
  restaurantAddress?: string;
  placeId?: string;
  logoUrl?: string;
  latitude?: number;
  longitude?: number;
  recommendations: Recommendation[];
  mealContext?: MealContext;
  createdAt: string;
}

export interface ChatMessage {
  id?: string;
  conversationId?: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt?: string;
}
