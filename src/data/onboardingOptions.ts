// Onboarding option labels ↔ domain enum values
import type {
  Allergy,
  AssistantPersona,
  DietaryLifestyle,
  DietaryRestriction,
  EatingStyle,
  FoodPreference,
  PrimaryGoal,
} from "@/types/domain";

export const GOAL_OPTIONS: { label: string; value: PrimaryGoal; description: string }[] = [
  { label: "High protein", value: "high_protein", description: "Build or preserve muscle" },
  { label: "Lower sodium", value: "lower_sodium", description: "Friendlier on blood pressure" },
  { label: "Blood-sugar friendly", value: "blood_sugar", description: "Steady energy, fewer spikes" },
  { label: "Heart-healthy", value: "heart_healthy", description: "Less saturated fat, more fiber" },
  { label: "Gut-friendly", value: "gut_friendly", description: "Easier digestion, more fiber" },
  { label: "Weight loss", value: "weight_loss", description: "Calorie-aware, satisfying" },
  { label: "Muscle gain", value: "muscle_gain", description: "Protein-forward, calorie-rich" },
  { label: "More energy", value: "more_energy", description: "Avoid the post-meal crash" },
  { label: "Anti-inflammatory", value: "anti_inflammatory", description: "Whole foods, healthy fats" },
  { label: "Balanced eating", value: "balanced", description: "Just generally healthy choices" },
];

export const LIFESTYLE_OPTIONS: { label: string; value: DietaryLifestyle }[] = [
  { label: "Vegetarian", value: "vegetarian" },
  { label: "Vegan", value: "vegan" },
  { label: "Pescatarian", value: "pescatarian" },
  { label: "Halal", value: "halal" },
  { label: "Kosher", value: "kosher" },
];

export const RESTRICTION_OPTIONS: { label: string; value: DietaryRestriction }[] = [
  { label: "Gluten-free", value: "gluten_free" },
  { label: "Dairy-free", value: "dairy_free" },
  { label: "Lactose-free", value: "lactose_free" },
];

export const ALLERGY_OPTIONS: { label: string; value: Allergy }[] = [
  { label: "Milk / Dairy", value: "milk" },
  { label: "Eggs", value: "eggs" },
  { label: "Peanuts", value: "peanuts" },
  { label: "Tree nuts", value: "tree_nuts" },
  { label: "Soy", value: "soy" },
  { label: "Wheat / Gluten", value: "wheat" },
  { label: "Fish", value: "fish" },
  { label: "Shellfish", value: "shellfish" },
  { label: "Sesame", value: "sesame" },
];

export const FOOD_PREF_OPTIONS: { label: string; value: FoodPreference }[] = [
  { label: "Higher protein meals", value: "higher_protein" },
  { label: "More filling meals", value: "more_filling" },
  { label: "Lighter meals", value: "lighter" },
  { label: "More vegetables", value: "more_vegetables" },
  { label: "Avoid fried food", value: "avoid_fried" },
  { label: "Prefer grilled or baked", value: "grilled_or_baked" },
  { label: "Lower carb options", value: "lower_carb" },
];

export const EATING_STYLE_OPTIONS: { label: string; value: EatingStyle; description: string }[] = [
  { label: "Taste-leaning", value: "taste_first", description: "Pick the best-tasting dish that still fits my needs" },
  { label: "Balanced", value: "balanced", description: "Tasty and healthy — both matter equally" },
  { label: "Health-leaning", value: "health_first", description: "Steer me toward the healthiest option that I'd still enjoy" },
];

export const PERSONA_OPTIONS: { label: string; value: AssistantPersona; description: string }[] = [
  { label: "Supportive coach", value: "supportive_coach", description: "Warm and encouraging, never makes you feel bad about a choice" },
  { label: "Menu sommelier", value: "menu_sommelier", description: "Treats every order like a tasting — picks the best-tasting dish that fits" },
  { label: "Straight-shooter", value: "no_nonsense", description: "Direct and to the point, just facts and the best pick" },
  { label: "Easygoing friend", value: "easygoing", description: "Casual best-friend energy, low pressure" },
];

export const HUNGER_OPTIONS = [
  { label: "Not very hungry", value: "not_very" as const },
  { label: "Moderately hungry", value: "moderate" as const },
  { label: "Very hungry", value: "very" as const },
];

export const APPROACH_OPTIONS = [
  { label: "Prioritize health", value: "health" as const },
  { label: "Balance health and enjoyment", value: "balance" as const },
  { label: "Just enjoy the meal", value: "enjoy" as const },
];

export const MOOD_OPTIONS = [
  { label: "Light meal", value: "light" as const },
  { label: "Filling meal", value: "filling" as const },
  { label: "Something comforting", value: "comforting" as const },
  { label: "No preference", value: "no_preference" as const },
];

// Curated dish list for the Spotify-style taste profile picker.
// Tags drive which round each dish appears in.
export interface TasteDish {
  name: string;
  emoji: string;
  cuisines: string[]; // e.g. ['italian','american']
  vibes: string[];    // e.g. ['comfort','spicy','light','sweet']
}

export const TASTE_DISHES: TasteDish[] = [
  // Round 1 — broadly popular American/global hits
  { name: "Grilled chicken sandwich", emoji: "🥪", cuisines: ["american"], vibes: ["protein", "classic"] },
  { name: "Cheeseburger", emoji: "🍔", cuisines: ["american"], vibes: ["comfort", "classic"] },
  { name: "Caesar salad", emoji: "🥗", cuisines: ["american", "italian"], vibes: ["light", "classic"] },
  { name: "Margherita pizza", emoji: "🍕", cuisines: ["italian"], vibes: ["classic", "comfort"] },
  { name: "Sushi rolls", emoji: "🍣", cuisines: ["japanese"], vibes: ["light", "fresh"] },
  { name: "Chicken tikka masala", emoji: "🍛", cuisines: ["indian"], vibes: ["spicy", "comfort"] },
  { name: "Pad thai", emoji: "🍜", cuisines: ["thai"], vibes: ["sweet", "savory"] },
  { name: "Tacos al pastor", emoji: "🌮", cuisines: ["mexican"], vibes: ["spicy", "savory"] },
  { name: "Ramen", emoji: "🍲", cuisines: ["japanese"], vibes: ["comfort", "savory"] },
  { name: "Pho", emoji: "🥣", cuisines: ["vietnamese"], vibes: ["light", "savory"] },
  { name: "Falafel wrap", emoji: "🌯", cuisines: ["mediterranean"], vibes: ["vegetarian", "fresh"] },
  { name: "BBQ ribs", emoji: "🍖", cuisines: ["american"], vibes: ["comfort", "rich"] },

  // Round 2 — Italian / Mediterranean
  { name: "Spaghetti carbonara", emoji: "🍝", cuisines: ["italian"], vibes: ["rich", "comfort"] },
  { name: "Pesto pasta", emoji: "🌿", cuisines: ["italian"], vibes: ["fresh", "savory"] },
  { name: "Greek salad", emoji: "🥗", cuisines: ["mediterranean"], vibes: ["light", "fresh"] },
  { name: "Hummus plate", emoji: "🫘", cuisines: ["mediterranean"], vibes: ["vegetarian", "light"] },
  { name: "Lasagna", emoji: "🍲", cuisines: ["italian"], vibes: ["comfort", "rich"] },
  { name: "Shawarma", emoji: "🥙", cuisines: ["mediterranean"], vibes: ["protein", "savory"] },

  // Round 3 — Asian
  { name: "Bibimbap", emoji: "🥘", cuisines: ["korean"], vibes: ["balanced", "savory"] },
  { name: "Korean BBQ", emoji: "🥩", cuisines: ["korean"], vibes: ["protein", "rich"] },
  { name: "Dim sum", emoji: "🥟", cuisines: ["chinese"], vibes: ["variety", "savory"] },
  { name: "Kung pao chicken", emoji: "🌶️", cuisines: ["chinese"], vibes: ["spicy", "savory"] },
  { name: "Green curry", emoji: "🥥", cuisines: ["thai"], vibes: ["spicy", "rich"] },
  { name: "Banh mi", emoji: "🥖", cuisines: ["vietnamese"], vibes: ["fresh", "savory"] },

  // Round 4 — comfort / brunch / sweet
  { name: "Avocado toast", emoji: "🥑", cuisines: ["american"], vibes: ["light", "fresh"] },
  { name: "Eggs benedict", emoji: "🍳", cuisines: ["american"], vibes: ["rich", "brunch"] },
  { name: "Buddha bowl", emoji: "🥗", cuisines: ["american"], vibes: ["balanced", "vegetarian"] },
  { name: "Salmon poke bowl", emoji: "🍱", cuisines: ["japanese", "american"], vibes: ["light", "protein"] },
  { name: "Steak frites", emoji: "🥩", cuisines: ["french", "american"], vibes: ["protein", "rich"] },
  { name: "Mac and cheese", emoji: "🧀", cuisines: ["american"], vibes: ["comfort", "rich"] },
  { name: "Chocolate lava cake", emoji: "🍫", cuisines: ["american"], vibes: ["sweet", "dessert"] },
  { name: "Tiramisu", emoji: "☕", cuisines: ["italian"], vibes: ["sweet", "dessert"] },
];
