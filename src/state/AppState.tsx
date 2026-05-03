// Lightweight global state for the active recommendation flow:
// current restaurant, current recommendations, current meal context.
// Saved profile lives in the database; this is in-memory only.
import { createContext, useContext, useState, ReactNode, useCallback, useRef } from "react";
import type { MealContext, Recommendation, Restaurant } from "@/types/domain";
import { pickGreyPhrases } from "@/data/recommendationPhrases";

const ACTIVE_FLOW_KEY = "dish_harmony_active_flow";

interface PersistedActiveFlow {
  restaurant: Restaurant | null;
  recommendations: Recommendation[];
  mealContext: MealContext;
  // The runId that produced the persisted recommendations. Used to detect
  // stale / cross-restaurant data on hydration.
  runId?: string | null;
}

function readPersistedFlow(): PersistedActiveFlow | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_FLOW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedActiveFlow;
    // Verify cached recommendations align with the persisted restaurant.
    // If the cached restaurant is missing or its menu items don't intersect
    // with the cached rec names, reject the cache to avoid showing stale
    // recommendations for a different restaurant.
    if (parsed.restaurant && parsed.recommendations.length > 0) {
      const menuNames = new Set(
        (parsed.restaurant.menu ?? []).map((m) => m.name?.toLowerCase().trim()),
      );
      const overlap = parsed.recommendations.some((r) =>
        menuNames.has(r.itemName?.toLowerCase().trim()),
      );
      if (menuNames.size > 0 && !overlap) {
        console.log("[DISH_TRACE:CACHE_REJECTED]", {
          reason: "rec_names_not_in_restaurant_menu",
          placeId: parsed.restaurant.placeId,
          restaurantName: parsed.restaurant.name,
          cachedRecs: parsed.recommendations.map((r) => r.itemName),
        });
        return { restaurant: parsed.restaurant, recommendations: [], mealContext: parsed.mealContext, runId: null };
      }
      console.log("[DISH_TRACE:CACHE_HIT]", {
        placeId: parsed.restaurant.placeId,
        restaurantName: parsed.restaurant.name,
        cachedItemNames: parsed.recommendations.map((r) => r.itemName),
        runId: parsed.runId ?? null,
      });
    }
    return parsed;
  } catch {
    return null;
  }
}

function writePersistedFlow(flow: PersistedActiveFlow) {
  try {
    window.localStorage.setItem(ACTIVE_FLOW_KEY, JSON.stringify(flow));
  } catch {
    // In-memory state still works if browser storage is unavailable.
  }
}

interface AppState {
  restaurant: Restaurant | null;
  setRestaurant: (r: Restaurant | null) => void;
  recommendations: Recommendation[];
  // Stale-response guard: setRecommendations is rejected if runId no longer
  // matches the active runId. Pass the runId you generated at search start.
  setRecommendations: (r: Recommendation[], runId?: string) => void;
  mealContext: MealContext;
  setMealContext: (c: MealContext) => void;
  // Run lifecycle for trace + stale-response protection.
  startRun: (runId: string) => void;
  currentRunId: string | null;
}

const defaultMealContext: MealContext = {
  avoidThisMeal: "",
  hungerLevel: "moderate",
  approach: "balance",
  mood: "no_preference",
};

const Ctx = createContext<AppState | null>(null);

export const AppStateProvider = ({ children }: { children: ReactNode }) => {
  const [initialFlow] = useState<PersistedActiveFlow>(() => readPersistedFlow() ?? {
    restaurant: null,
    recommendations: [],
    mealContext: defaultMealContext,
    runId: null,
  });
  const flowRef = useRef<PersistedActiveFlow>(initialFlow);
  const [restaurant, setRestaurantRaw] = useState<Restaurant | null>(initialFlow.restaurant);
  const [recommendations, setRecommendationsRaw] = useState<Recommendation[]>(initialFlow.recommendations);
  const [mealContext, setMealContextRaw] = useState<MealContext>(initialFlow.mealContext);
  // currentRunId lives in a ref so async callbacks always see the latest
  // value without re-render races.
  const runIdRef = useRef<string | null>(initialFlow.runId ?? null);
  const [currentRunId, setCurrentRunId] = useState<string | null>(initialFlow.runId ?? null);

  const persistNext = useCallback((next: Partial<PersistedActiveFlow>) => {
    const merged = { ...flowRef.current, ...next };
    flowRef.current = merged;
    writePersistedFlow(merged);
  }, []);

  const setRestaurant = useCallback((r: Restaurant | null) => {
    setRestaurantRaw(r);
    persistNext({ restaurant: r });
  }, [persistNext]);

  const setMealContext = useCallback((c: MealContext) => {
    setMealContextRaw(c);
    persistNext({ mealContext: c });
  }, [persistNext]);

  const startRun = useCallback((runId: string) => {
    runIdRef.current = runId;
    setCurrentRunId(runId);
    // Drop stale recs the moment a new run begins so the UI never shows
    // previous-restaurant Top 3 while the new search is in flight.
    setRecommendationsRaw([]);
    persistNext({ runId, recommendations: [] });
    console.log("[DISH_TRACE:SEARCH_START]", { runId });
  }, [persistNext]);

  const setRecommendations = useCallback((recs: Recommendation[], runId?: string) => {
    if (runId && runIdRef.current && runId !== runIdRef.current) {
      console.log("[DISH_TRACE:STALE_RESPONSE_IGNORED]", {
        oldRunId: runId,
        currentRunId: runIdRef.current,
      });
      return;
    }
    const needsPhrases = recs.some((r) => !r.greyPhrase);
    const phrases = needsPhrases ? pickGreyPhrases(recs.length) : [];
    const enriched = recs.map((r, i) => ({ ...r, greyPhrase: r.greyPhrase ?? phrases[i] }));
    setRecommendationsRaw(enriched);
    persistNext({ recommendations: enriched, runId: runId ?? runIdRef.current ?? null });
    console.log("[DISH_TRACE:UI_STATE_SET]", {
      runId: runId ?? runIdRef.current ?? null,
      itemNames: enriched.map((r) => r.itemName),
    });
  }, [persistNext]);

  return (
    <Ctx.Provider value={{ restaurant, setRestaurant, recommendations, setRecommendations, mealContext, setMealContext, startRun, currentRunId }}>
      {children}
    </Ctx.Provider>
  );
};

export function useAppState() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppState must be inside AppStateProvider");
  return v;
}
