import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Search, MapPin, Sparkles, Edit3, X, BookmarkCheck, Target } from "lucide-react";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import MobileShell from "@/components/MobileShell";
import BottomNav from "@/components/BottomNav";
import DishHarmonyLogo from "@/components/brand/DishHarmonyLogo";
import BrandWordmark from "@/components/brand/BrandWordmark";
import { getDisplayName, getHealthProfile, listSavedRestaurants } from "@/services/storageService";
import { autocompleteRestaurant, PlacePrediction } from "@/services/aiService";
import { useAppState } from "@/state/AppState";
import { supabase } from "@/integrations/supabase/client";
import { GOAL_OPTIONS } from "@/data/onboardingOptions";
import type { HealthProfile, SavedRestaurant } from "@/types/domain";

const BrandPin = L.divIcon({
  className: "dh-map-pin",
  html: `<div style="position:relative;width:28px;height:36px;">
    <svg viewBox="0 0 28 36" width="28" height="36" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 0C6.27 0 0 6.18 0 13.8 0 24.15 14 36 14 36s14-11.85 14-22.2C28 6.18 21.73 0 14 0z" fill="hsl(var(--brand-orange))"/>
      <circle cx="14" cy="13.5" r="5" fill="hsl(var(--brand-cream))"/>
    </svg>
  </div>`,
  iconSize: [28, 36],
  iconAnchor: [14, 36],
  popupAnchor: [0, -32],
});
L.Marker.prototype.options.icon = BrandPin;

import type { Variants } from "framer-motion";

const fadeUp: Variants = {
  hidden:  { opacity: 0, y: 14 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.07, duration: 0.4, ease: "easeOut" },
  }),
};

const HomePage = () => {
  const navigate = useNavigate();
  const { setRestaurant } = useAppState();
  const [name, setName] = useState("there");
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [saved, setSaved] = useState<SavedRestaurant[]>([]);
  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    getDisplayName().then(setName);
    getHealthProfile().then(setProfile);
    listSavedRestaurants().then(setSaved);
  }, []);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (query.trim().length < 2) { setPredictions([]); return; }
    debounceRef.current = window.setTimeout(async () => {
      const res = await autocompleteRestaurant(query);
      setPredictions(res);
      setShowDropdown(true);
    }, 250);
  }, [query]);

  const handlePick = (p: PlacePrediction) => {
    setRestaurant({ name: p.name, address: p.secondary, placeId: p.placeId, menu: [] });
    setShowDropdown(false);
    navigate("/meal-context");
  };

  const handleManualSearch = () => {
    if (!query.trim()) return;
    setRestaurant({ name: query.trim(), menu: [] });
    setShowDropdown(false);
    navigate("/meal-context");
  };

  const goalLabels = profile ? profile.primaryGoals.map(g => GOAL_OPTIONS.find(o => o.value === g)?.label).filter(Boolean) as string[] : [];

  return (
    <MobileShell withNav>
      {/* Branded top stripe with D + DISH HARMONY wordmark */}
      <div className="relative overflow-hidden bg-gradient-forest text-white px-6 pt-5 pb-8 rounded-b-3xl shadow-wellness">
        <BrandWordmark size={42} className="relative z-10" />
        {/* Subtle line-art accent in corner */}
        <div className="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-brand-soft/10 blur-2xl pointer-events-none" />
      </div>

      <div className="px-6 pt-7 pb-6 space-y-8 relative">
        {/* Greeting */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0}>
          <p className="text-xs uppercase tracking-[0.18em] text-brand-soft font-bold">Welcome back</p>
          <h1 className="text-2xl font-bold text-brand-forest mt-0.5">Hi, {name} 👋</h1>
          <p className="text-sm text-muted-foreground mt-1">Ready for your next bite?</p>
        </motion.div>

        {/* Your current focus — sleek complementary card (not a banner copy) */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={1}>
          <div className="relative overflow-hidden rounded-3xl border border-brand-soft/30 bg-card shadow-wellness">
            {/* left accent rail */}
            <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-brand-soft to-brand-forest" />
            <div className="px-5 py-4 pl-6">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-brand-soft/15 flex items-center justify-center">
                    <Target className="w-4 h-4 text-brand-forest" />
                  </div>
                  <div>
                    <p className="text-[10.5px] uppercase tracking-[0.18em] font-bold text-brand-soft leading-none">Your current focus</p>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-none">What Sage tunes your picks to</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate("/onboarding")}
                  className="text-[11px] font-semibold flex items-center gap-1 text-brand-forest bg-brand-soft/15 hover:bg-brand-soft/25 px-2.5 py-1 rounded-full transition-colors"
                >
                  <Edit3 className="w-3 h-3" /> Refine
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {goalLabels.length === 0 && (
                  <span className="text-sm text-muted-foreground">Tap "Refine" to set your focus.</span>
                )}
                {goalLabels.slice(0, 4).map((g, i) => {
                  const palette = [
                    { icon: "text-brand-soft", bg: "bg-brand-soft/15", border: "border-brand-soft/30" },
                    { icon: "text-brand-purple", bg: "bg-brand-purple/15", border: "border-brand-purple/30" },
                    { icon: "text-brand-orange", bg: "bg-brand-orange/15", border: "border-brand-orange/30" },
                  ][i % 3];
                  return (
                    <span
                      key={g}
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${palette.bg} text-brand-forest border ${palette.border} px-2.5 py-1 rounded-full`}
                    >
                      <Sparkles className={`w-3 h-3 ${palette.icon}`} /> {g}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.div>

        {/* Search — Where are we eating? */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={2} className="relative z-40">
          <h2 className="text-base font-bold text-brand-forest mb-3">Where are we eating?</h2>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => predictions.length && setShowDropdown(true)}
              onKeyDown={(e) => e.key === "Enter" && handleManualSearch()}
              placeholder="Search any US restaurant..."
              className="w-full pl-11 pr-10 py-3.5 rounded-2xl bg-card border border-border text-foreground text-sm shadow-wellness placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 focus:border-brand-orange/40 transition"
            />
            {query && (
              <button onClick={() => { setQuery(""); setPredictions([]); }} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground active:scale-90 transition">
                <X className="w-4 h-4" />
              </button>
            )}
            {showDropdown && predictions.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-2xl shadow-wellness-lg z-30 overflow-hidden"
              >
                {predictions.map((p) => (
                  <button
                    key={p.placeId}
                    onClick={() => handlePick(p)}
                    className="w-full text-left px-4 py-3 hover:bg-secondary/60 active:bg-secondary transition-colors border-b border-border last:border-b-0"
                  >
                    <p className="text-sm font-semibold text-brand-forest">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.secondary}</p>
                  </button>
                ))}
              </motion.div>
            )}
          </div>
          {query.trim() && predictions.length === 0 && (
            <button onClick={handleManualSearch} className="mt-2 text-xs text-brand-orange font-semibold hover:underline">
              Use "{query.trim()}" anyway →
            </button>
          )}
        </motion.div>

        {/* Map — Your saved spots (above Recently saved per request) */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={3} className="relative z-0">
          <h2 className="text-base font-bold text-brand-forest mb-3">Your saved spots</h2>
          {(() => {
            const mapped = saved.filter(r => r.latitude && r.longitude);
            const center: [number, number] = mapped.length
              ? [mapped[0].latitude!, mapped[0].longitude!]
              : [39.8283, -98.5795];
            const bounds: [[number, number], [number, number]] | undefined = mapped.length > 1
              ? [
                  [Math.min(...mapped.map(r => r.latitude!)), Math.min(...mapped.map(r => r.longitude!))],
                  [Math.max(...mapped.map(r => r.latitude!)), Math.max(...mapped.map(r => r.longitude!))],
                ]
              : undefined;
            return (
              <div className="rounded-3xl overflow-hidden border border-border shadow-wellness relative" style={{ height: 240 }}>
                <MapContainer
                  {...(bounds
                    ? { bounds, boundsOptions: { padding: [40, 40] as [number, number], maxZoom: 13 } }
                    : { center, zoom: mapped.length === 1 ? 12 : 3 })}
                  scrollWheelZoom={false}
                  style={{ height: "100%", width: "100%" }}
                >
                  <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {mapped.map((r) => (
                    <Marker key={r.id} position={[r.latitude!, r.longitude!]}>
                      <Popup>
                        <div className="text-xs min-w-[180px]">
                          <p className="font-semibold text-sm text-foreground leading-tight">{r.restaurantName}</p>
                          {r.restaurantAddress && <p className="text-muted-foreground mt-0.5 leading-snug">{r.restaurantAddress}</p>}
                          <p className="mt-2 text-foreground">
                            <span className="text-muted-foreground">Last visited:</span>{" "}
                            {new Date(r.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                          </p>
                          <button onClick={() => navigate(`/saved/${r.id}`)} className="mt-2 text-brand-orange font-semibold underline">
                            View Top 3 →
                          </button>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
                {mapped.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/95 backdrop-blur-md text-center px-6 z-[1000]">
                    <DishHarmonyLogo variant="submark" size={42} className="mb-2 animate-float-slow" />
                    <p className="text-sm font-semibold text-brand-forest mb-1">Get to searching!</p>
                    <p className="text-xs text-muted-foreground max-w-xs">
                      Your recent restaurants will appear here once you've started a Top 3.
                    </p>
                  </div>
                )}
              </div>
            );
          })()}
        </motion.div>

        {/* Recently explored */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={4}>
          <h2 className="text-base font-bold text-brand-forest mb-3">Recently explored</h2>
          {saved.length === 0 ? (
            <div className="brand-card text-center py-8 brand-lines-bg">
              <DishHarmonyLogo variant="submark" size={40} className="mx-auto mb-2 opacity-80" />
              <p className="text-sm text-muted-foreground">No saved restaurants yet — search above for your first picks.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {saved.slice(0, 3).map((r, i) => (
                <motion.button
                  key={r.id}
                  onClick={() => navigate(`/saved/${r.id}`)}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 + i * 0.06 }}
                  whileTap={{ scale: 0.98 }}
                  className="w-full brand-card !p-3.5 flex items-center gap-3 text-left"
                >
                  <div className="w-11 h-11 rounded-2xl bg-brand-soft/15 flex items-center justify-center shrink-0 overflow-hidden">
                    {r.logoUrl ? (
                      <img src={r.logoUrl} alt={r.restaurantName} className="w-full h-full object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                    ) : (
                      <MapPin className="w-5 h-5 text-brand-soft" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-brand-forest truncate">{r.restaurantName}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.recommendations.map(rec => rec.itemName).join(" · ")}</p>
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </motion.div>

        {/* Quick actions — sleek smaller premium tiles, icons match bottom nav */}
        <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={5}>
          <h2 className="text-base font-bold text-brand-forest mb-3">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3">
            <motion.button
              whileTap={{ scale: 0.96 }} whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 360, damping: 22 }}
              onClick={() => navigate("/saved")}
              className="relative overflow-hidden rounded-2xl px-4 py-3.5 text-left bg-gradient-forest text-brand-orange shadow-wellness border border-brand-orange/20"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-orange/15 backdrop-blur-sm flex items-center justify-center">
                  <BookmarkCheck className="w-[18px] h-[18px]" strokeWidth={2.4} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-tight">Saved picks</p>
                  <p className="text-[11px] text-brand-orange/80 leading-tight">Your restaurants</p>
                </div>
              </div>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.96 }} whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 360, damping: 22 }}
              onClick={() => navigate("/assistant?from=home&source=home")}
              className="relative overflow-hidden rounded-2xl px-4 py-3.5 text-left bg-gradient-orange text-brand-forest shadow-glow-orange border border-brand-forest/10"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-forest/10 backdrop-blur-sm flex items-center justify-center">
                  <Sparkles className="w-[18px] h-[18px]" strokeWidth={2.4} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-tight">Ask Sage</p>
                  <p className="text-[11px] text-brand-forest/80 leading-tight">Your AI sidekick</p>
                </div>
              </div>
            </motion.button>
          </div>
        </motion.div>

        {/* Logout */}
        <div className="flex justify-center pt-2 pb-1">
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              navigate("/", { replace: true });
            }}
            className="text-sm font-semibold text-red-600 hover:text-red-700 active:scale-95 transition"
          >
            Log out
          </button>
        </div>
      </div>
      <BottomNav />
    </MobileShell>
  );
};

export default HomePage;
