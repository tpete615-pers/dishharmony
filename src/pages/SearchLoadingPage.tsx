import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import BrandLoader from "@/components/brand/BrandLoader";
import { useAppState } from "@/state/AppState";
import { fetchRestaurantMenu, generateRecommendations } from "@/services/aiService";
import { getHealthProfile } from "@/services/storageService";
import { toast } from "@/hooks/use-toast";

function makeRunId(): string {
  // Short URL-safe id; time prefix makes log scanning easier.
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

const SearchLoadingPage = () => {
  const navigate = useNavigate();
  const { restaurant, setRestaurant, setRecommendations, mealContext, startRun } = useAppState();
  const ranRef = useRef(false);
  const initialRestaurantRef = useRef(restaurant);
  const mealContextRef = useRef(mealContext);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    const initialRestaurant = initialRestaurantRef.current;
    const activeMealContext = mealContextRef.current;
    if (!initialRestaurant) { navigate("/home", { replace: true }); return; }

    // Generate runId for this search and broadcast it to AppState. AppState
    // immediately clears any prior recommendations so the UI cannot render
    // a previous restaurant's Top 3 while the new search is in flight.
    const runId = makeRunId();
    startRun(runId);
    console.log("[DISH_TRACE:SEARCH_START]", {
      runId,
      restaurantName: initialRestaurant.name,
      placeId: initialRestaurant.placeId,
    });

    let cancelled = false;
    (async () => {
      try {
        const profile = await getHealthProfile();
        if (cancelled) return;
        if (!profile) { navigate("/onboarding", { replace: true }); return; }

        const { restaurant: full } = await fetchRestaurantMenu({
          placeId: initialRestaurant.placeId,
          restaurantName: initialRestaurant.name,
          runId,
        });
        if (cancelled) return;
        // Verify the fetched menu actually belongs to the requested restaurant.
        if (initialRestaurant.placeId && full.placeId && initialRestaurant.placeId !== full.placeId) {
          console.log("[DISH_TRACE:CACHE_REJECTED]", {
            reason: "placeId_mismatch",
            requestedPlaceId: initialRestaurant.placeId,
            returnedPlaceId: full.placeId,
          });
        }
        setRestaurant(full);

        const { recommendations: recs } = await generateRecommendations({
          profile,
          mealContext: activeMealContext,
          restaurant: full,
          runId,
        });
        if (cancelled) return;
        setRecommendations(recs, runId);

        // Let the progress bar finish gracefully before navigating.
        setFinishing(true);
        setTimeout(() => {
          if (!cancelled) navigate("/recommendations", { replace: true });
        }, 700);
      } catch (e: unknown) {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : "Please try another restaurant.";
        toast({ title: "Could not get recommendations", description: message, variant: "destructive" });
        navigate("/home", { replace: true });
      }
    })();

    return () => { cancelled = true; };
  }, [navigate, setRestaurant, setRecommendations, startRun]);

  return (
    <BrandLoader
      title="Sage is pulling together your Top 3"
      subtitle={restaurant?.name ? `Reading ${restaurant.name}'s menu` : "Reading the menu"}
      finishing={finishing}
      messages={[
        "Reading the menu…",
        "Checking your health profile…",
        "Filtering out what doesn't fit…",
        "Balancing taste and nutrition…",
        "Pulling real diner reviews…",
        "Finding your top 3 matches…",
        "Making your recommendations practical…",
      ]}
    />
  );
};

export default SearchLoadingPage;
