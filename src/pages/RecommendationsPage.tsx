import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, MapPin, ShieldCheck, RefreshCw, Save, Edit3, MessageCircle } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import RecommendationCard from "@/components/RecommendationCard";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { useAppState } from "@/state/AppState";
import { fetchRestaurantMenu, generateRecommendations } from "@/services/aiService";
import { getHealthProfile, saveRestaurant } from "@/services/storageService";
import { toast } from "@/hooks/use-toast";

const RecommendationsPage = () => {
  const navigate = useNavigate();
  const { restaurant, setRestaurant, recommendations, setRecommendations, mealContext, currentRunId } = useAppState();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Trace what the UI is actually about to render — pairs with the backend
  // [DISH_DISCOVERY:FINAL_TOP3] log so any mismatch is visible end-to-end.
  useEffect(() => {
    if (recommendations.length > 0) {
      console.log("[DISH_TRACE:CARD_RENDER]", {
        runId: currentRunId,
        restaurantName: restaurant?.name,
        placeId: restaurant?.placeId,
        itemNames: recommendations.map((r) => r.itemName),
      });
    }
  }, [recommendations, currentRunId, restaurant?.name, restaurant?.placeId]);


  if (!restaurant) {
    return (
      <MobileShell>
        <div className="px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground mb-4">No active restaurant.</p>
          <div className="max-w-[220px] mx-auto">
            <AnimatedButton onClick={() => navigate("/home")}>Back to home</AnimatedButton>
          </div>
        </div>
      </MobileShell>
    );
  }

  const handleRegenerate = async () => {
    setLoading(true);
    try {
      const profile = await getHealthProfile();
      if (!profile) throw new Error("Profile missing");
      let active = restaurant;
      if (!active.menu || active.menu.length === 0) {
        const { restaurant: full } = await fetchRestaurantMenu({
          placeId: active.placeId,
          restaurantName: active.name,
        });
        active = full;
        setRestaurant(full);
      }
      const { recommendations: recs } = await generateRecommendations({ profile, mealContext, restaurant: active });
      setRecommendations(recs);
    } catch (e: any) {
      toast({ title: "Couldn't refresh", description: e.message, variant: "destructive" });
    } finally { setLoading(false); }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveRestaurant({
        restaurantName: restaurant.name,
        restaurantAddress: restaurant.address,
        placeId: restaurant.placeId,
        logoUrl: restaurant.logoUrl,
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
        recommendations,
        mealContext,
      });
      toast({ title: "Saved!", description: `${restaurant.name} added to your saved list.` });
      navigate("/saved");
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  return (
    <MobileShell>
      <div className="px-6 py-6 pb-10 min-h-screen">
        <motion.div
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 mb-5"
        >
          <button onClick={() => navigate("/home")} className="p-2 rounded-xl hover:bg-secondary active:scale-95 transition">
            <ArrowLeft className="w-5 h-5 text-brand-forest" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-brand-forest truncate">{restaurant.name}</h1>
            {restaurant.address && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3" /> {restaurant.address}
              </p>
            )}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-soft/15 text-brand-forest text-xs font-semibold border border-brand-soft/40 mb-6"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-brand-soft" /> Filtered for your dietary needs
        </motion.div>

        <h2 className="font-display text-2xl text-brand-forest mb-1 tracking-wide">
          TOP {recommendations.length} FOR YOU
        </h2>
        {/* Subtle menu-source line — only when confidence is not high, so good
            menus stay visually clean. */}
        {restaurant.menuConfidence && restaurant.menuConfidence !== "high" && recommendations.length > 0 ? (
          <p className="text-[11px] text-muted-foreground mb-4">
            Recommendations are based on the best menu information Sage found.
          </p>
        ) : (
          <div className="mb-3" />
        )}

        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col items-center py-16"
            >
              <div className="w-12 h-12 rounded-full border-2 border-border border-t-brand-orange animate-spin-slow mb-4" />
              <p className="text-sm text-muted-foreground">Refreshing your picks…</p>
            </motion.div>
          ) : recommendations.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className="brand-card text-center py-8 px-5 mb-6 brand-lines-bg"
            >
              {restaurant.menuSource === "unavailable" || !restaurant.menu || restaurant.menu.length === 0 ? (
                <>
                  <p className="text-sm font-semibold text-brand-forest mb-1.5">
                    Menu not available right now
                  </p>
                  <p className="text-xs text-muted-foreground mb-5 leading-relaxed">
                    Sage couldn't confidently read {restaurant.name}'s menu. This usually means the
                    restaurant's site loads its menu dynamically, or the menu isn't published online.
                    Try another nearby spot, or ask Sage for a general suggestion.
                  </p>
                  <div className="space-y-2 max-w-[260px] mx-auto">
                    <AnimatedButton onClick={() => navigate("/home")}>
                      Try a different restaurant
                    </AnimatedButton>
                    <AnimatedButton
                      variant="purple"
                      onClick={() => navigate(`/assistant?source=recommendations&from=recommendations`)}
                    >
                      <MessageCircle className="w-4 h-4 mr-2" /> Ask Sage instead
                    </AnimatedButton>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  We couldn't find a safe match based on your current restrictions. Try a different
                  restaurant or adjust your meal-time avoid input.
                </p>
              )}
            </motion.div>
          ) : (
            <motion.div key="list" className="space-y-4 mb-8">
              {recommendations.map((rec, i) => (
                <motion.div
                  key={`${rec.rank}-${rec.itemName}`}
                  initial={{ opacity: 0, y: 24, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: i * 0.15, type: "spring", stiffness: 220, damping: 22 }}
                >
                  <RecommendationCard rec={rec} />
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-3">
          <AnimatedButton onClick={handleSave} disabled={saving || recommendations.length === 0}>
            <Save className="w-4 h-4 mr-2" /> {saving ? "Saving…" : "Save these choices"}
          </AnimatedButton>
          <AnimatedButton variant="secondary" onClick={handleRegenerate} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin-slow" : ""}`} /> Regenerate options
          </AnimatedButton>
          <AnimatedButton variant="ghost" onClick={() => navigate("/meal-context")}>
            <Edit3 className="w-4 h-4 mr-2" /> Update meal context
          </AnimatedButton>
          <AnimatedButton
            variant="purple"
            onClick={() => navigate(`/assistant?source=recommendations&from=recommendations`)}
          >
            <MessageCircle className="w-4 h-4 mr-2" /> Ask Sage about these
          </AnimatedButton>
        </div>
      </div>
    </MobileShell>
  );
};

export default RecommendationsPage;
