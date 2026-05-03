import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Trash2, MapPin, Search } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import BottomNav from "@/components/BottomNav";
import DishHarmonyLogo from "@/components/brand/DishHarmonyLogo";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { deleteSavedRestaurant, listSavedRestaurants } from "@/services/storageService";
import type { SavedRestaurant } from "@/types/domain";
import { toast } from "@/hooks/use-toast";

const SavedPage = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<SavedRestaurant[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    setItems(await listSavedRestaurants());
    setLoading(false);
  };
  useEffect(() => { refresh(); }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteSavedRestaurant(id);
      toast({ title: "Removed" });
      refresh();
    } catch (err: any) {
      toast({ title: "Couldn't delete", description: err.message, variant: "destructive" });
    }
  };

  return (
    <MobileShell withNav>
      {/* Branded dark-green hero */}
      <div className="relative overflow-hidden bg-gradient-forest text-white px-6 pt-5 pb-10 rounded-b-3xl shadow-wellness">
        <div className="flex items-center gap-3 relative z-10">
          <button onClick={() => navigate("/home")} className="p-2 rounded-xl hover:bg-white/15 active:scale-95 transition">
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex-1">
            <h1 className="font-display text-2xl text-brand-orange tracking-wider">SAVED RESTAURANTS</h1>
            <p className="text-xs text-white/70">Your library of smart picks.</p>
          </div>
          <DishHarmonyLogo size={40} />
        </div>
        <div className="absolute -right-8 -bottom-8 w-40 h-40 rounded-full bg-brand-soft/15 blur-3xl pointer-events-none" />
      </div>

      <div className="px-6 pt-6 pb-6">
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="w-8 h-8 rounded-full border-2 border-border border-t-brand-orange animate-spin-slow" />
          </div>
        ) : items.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="brand-card text-center py-10 brand-lines-bg"
          >
            <DishHarmonyLogo size={72} className="mx-auto mb-3 animate-float-slow" />
            <h2 className="text-base font-bold text-brand-forest mb-1">No saved restaurants yet.</h2>
            <p className="text-sm text-muted-foreground mb-5 max-w-[280px] mx-auto">
              Your favorite smart picks will show up here after you save them.
            </p>
            <div className="max-w-[220px] mx-auto">
              <AnimatedButton onClick={() => navigate("/home")}>
                <Search className="w-4 h-4 mr-2" /> Find a restaurant
              </AnimatedButton>
            </div>
          </motion.div>
        ) : (
          <div className="space-y-3">
            {items.map((r, i) => (
              <motion.button
                key={r.id}
                onClick={() => navigate(`/saved/${r.id}`)}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.06 }}
                whileTap={{ scale: 0.98 }}
                className="w-full brand-card text-left"
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-brand-soft/15 flex items-center justify-center shrink-0 overflow-hidden">
                    {r.logoUrl ? (
                      <img src={r.logoUrl} alt={r.restaurantName} className="w-full h-full object-cover"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                    ) : (
                      <span className="text-base font-bold text-brand-forest">
                        {r.restaurantName.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start gap-2">
                      <p className="text-sm font-bold text-brand-forest truncate">{r.restaurantName}</p>
                      <span className="text-[11px] text-muted-foreground shrink-0">{new Date(r.createdAt).toLocaleDateString()}</span>
                    </div>
                    {r.restaurantAddress && (
                      <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {r.restaurantAddress}
                      </p>
                    )}
                    {r.recommendations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {r.recommendations.slice(0, 3).map((rec, idx) => (
                          <span
                            key={`${r.id}-${idx}`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-forest/8 text-brand-forest border border-brand-forest/15"
                          >
                            <span className="text-brand-orange">#{rec.rank}</span>
                            <span className="truncate max-w-[120px]">{rec.itemName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={(e) => handleDelete(r.id, e)}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 active:scale-90 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>
      <BottomNav />
    </MobileShell>
  );
};

export default SavedPage;
