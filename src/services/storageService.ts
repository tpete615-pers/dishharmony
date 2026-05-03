import { supabase } from "@/integrations/supabase/client";
import type {
  Allergy,
  AssistantPersona,
  ChatMessage,
  Conversation,
  DietaryLifestyle,
  DietaryRestriction,
  EatingStyle,
  FoodPreference,
  HealthProfile,
  MealContext,
  PrimaryGoal,
  Recommendation,
  SavedRestaurant,
} from "@/types/domain";

// -------- Health profile --------

export async function getHealthProfile(): Promise<HealthProfile | null> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data, error } = await supabase
    .from("health_profiles")
    .select("*")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (error) {
    console.error("getHealthProfile", error);
    return null;
  }
  if (!data) return null;
  // Migration tolerance: pull from primary_goals; fall back to legacy primary_goal column.
  const goals: PrimaryGoal[] = (data.primary_goals as PrimaryGoal[] | null)?.length
    ? (data.primary_goals as PrimaryGoal[])
    : data.primary_goal
    ? [data.primary_goal as PrimaryGoal]
    : [];
  if (goals.length === 0) return null;

  return {
    primaryGoals: goals,
    dietaryLifestyle: (data.dietary_lifestyle ?? []) as DietaryLifestyle[],
    dietaryRestrictions: (data.dietary_restrictions ?? []) as DietaryRestriction[],
    allergies: (data.allergies ?? []) as Allergy[],
    allergiesOther: data.allergies_other ?? undefined,
    foodPreferences: (data.food_preferences ?? []) as FoodPreference[],
    eatingStyle: (data.eating_style ?? "balanced") as EatingStyle,
    assistantPersona: (data.assistant_persona ?? "supportive_coach") as AssistantPersona,
    tasteProfile: (data.taste_profile ?? []) as string[],
    healthContext: data.health_context ?? undefined,
    healthContextSkipped: data.health_context_skipped ?? false,
  };
}

export async function saveHealthProfile(profile: HealthProfile): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");

  const payload = {
    user_id: userData.user.id,
    primary_goals: profile.primaryGoals,
    primary_goal: profile.primaryGoals[0] ?? null, // keep legacy column populated
    dietary_lifestyle: profile.dietaryLifestyle,
    dietary_restrictions: profile.dietaryRestrictions,
    allergies: profile.allergies,
    allergies_other: profile.allergiesOther ?? null,
    food_preferences: profile.foodPreferences,
    eating_style: profile.eatingStyle,
    assistant_persona: profile.assistantPersona,
    taste_profile: profile.tasteProfile,
    health_context: profile.healthContext ?? null,
    health_context_skipped: profile.healthContextSkipped ?? false,
  };

  // Upsert by user_id — but health_profiles doesn't have a unique constraint on user_id
  // so emulate it: try update, then insert if no row.
  const { data: existing } = await supabase
    .from("health_profiles")
    .select("id")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await supabase
      .from("health_profiles")
      .update(payload)
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("health_profiles").insert(payload);
    if (error) throw error;
  }
}

export async function getDisplayName(): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return "there";
  const { data } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  return data?.display_name || userData.user.email?.split("@")[0] || "there";
}

export async function setDisplayName(name: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return;
  const trimmed = name.trim();
  if (!trimmed) return;
  await supabase
    .from("profiles")
    .update({ display_name: trimmed })
    .eq("user_id", userData.user.id);
}

// -------- Saved restaurants --------

export async function listSavedRestaurants(): Promise<SavedRestaurant[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("saved_restaurants")
    .select("*")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: false });
  if (error) {
    console.error(error);
    return [];
  }
  return (data ?? []).map((r: any) => ({
    id: r.id,
    restaurantName: r.restaurant_name,
    restaurantAddress: r.restaurant_address ?? undefined,
    placeId: r.place_id ?? undefined,
    logoUrl: r.logo_url ?? undefined,
    latitude: r.latitude ?? undefined,
    longitude: r.longitude ?? undefined,
    recommendations: (r.recommendations ?? []) as Recommendation[],
    mealContext: (r.meal_context ?? undefined) as MealContext | undefined,
    createdAt: r.created_at,
  }));
}

export async function saveRestaurant(input: {
  restaurantName: string;
  restaurantAddress?: string;
  placeId?: string;
  logoUrl?: string;
  latitude?: number;
  longitude?: number;
  recommendations: Recommendation[];
  mealContext?: MealContext;
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");
  const { error } = await supabase.from("saved_restaurants").insert({
    user_id: userData.user.id,
    restaurant_name: input.restaurantName,
    restaurant_address: input.restaurantAddress ?? null,
    place_id: input.placeId ?? null,
    logo_url: input.logoUrl ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    recommendations: input.recommendations as any,
    meal_context: (input.mealContext ?? null) as any,
  });
  if (error) throw error;
}

export async function deleteSavedRestaurant(id: string): Promise<void> {
  const { error } = await supabase.from("saved_restaurants").delete().eq("id", id);
  if (error) throw error;
}

// -------- Conversations --------

export async function listConversations(): Promise<Conversation[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("user_id", userData.user.id)
    .order("updated_at", { ascending: false });
  if (error) { console.error(error); return []; }
  return (data ?? []).map((c: any) => ({
    id: c.id,
    title: c.title,
    restaurantName: c.restaurant_name ?? undefined,
    restaurantPlaceId: c.restaurant_place_id ?? undefined,
    restaurantAddress: c.restaurant_address ?? undefined,
    savedRestaurantId: c.saved_restaurant_id ?? undefined,
    source: c.source as Conversation["source"],
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));
}

export async function createConversation(input: {
  title?: string;
  restaurantName?: string;
  restaurantPlaceId?: string;
  restaurantAddress?: string;
  savedRestaurantId?: string;
  source: "home" | "recommendations" | "saved";
}): Promise<Conversation> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");
  const title = input.title || (input.restaurantName ? `Chat about ${input.restaurantName}` : "General chat");
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      user_id: userData.user.id,
      title,
      restaurant_name: input.restaurantName ?? null,
      restaurant_place_id: input.restaurantPlaceId ?? null,
      restaurant_address: input.restaurantAddress ?? null,
      saved_restaurant_id: input.savedRestaurantId ?? null,
      source: input.source,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    title: data.title,
    restaurantName: data.restaurant_name ?? undefined,
    restaurantPlaceId: data.restaurant_place_id ?? undefined,
    restaurantAddress: data.restaurant_address ?? undefined,
    savedRestaurantId: data.saved_restaurant_id ?? undefined,
    source: data.source as Conversation["source"],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deleteConversation(id: string): Promise<void> {
  const { error } = await supabase.from("conversations").delete().eq("id", id);
  if (error) throw error;
}

export async function renameConversation(id: string, title: string): Promise<void> {
  const { error } = await supabase
    .from("conversations")
    .update({ title })
    .eq("id", id);
  if (error) throw error;
}

export async function touchConversation(id: string): Promise<void> {
  // bump updated_at so it sorts to the top
  await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
}

// -------- Chat history --------

export async function listChatMessages(conversationId: string): Promise<ChatMessage[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("user_id", userData.user.id)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) { console.error(error); return []; }
  return (data ?? []).map((m: any) => ({
    id: m.id,
    conversationId: m.conversation_id,
    role: m.role,
    content: m.content,
    createdAt: m.created_at,
  }));
}

export async function saveChatMessage(
  conversationId: string,
  role: "user" | "assistant",
  content: string,
): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return;
  await supabase.from("chat_messages").insert({
    user_id: userData.user.id,
    conversation_id: conversationId,
    role,
    content,
  });
  await touchConversation(conversationId);
}
