import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Trash2, MapPin, MessageCircle, Home } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import RecommendationCard from "@/components/RecommendationCard";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { deleteSavedRestaurant, listSavedRestaurants } from "@/services/storageService";
import type { SavedRestaurant } from "@/types/domain";
import { toast } from "@/hooks/use-toast";

const SavedDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [item, setItem] = useState<SavedRestaurant | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listSavedRestaurants().then((items) => {
      setItem(items.find(i => i.id === id) ?? null);
      setLoading(false);
    });
  }, [id]);

  const handleDelete = async () => {
    if (!item) return;
    if (!confirm("Remove this saved restaurant?")) return;
    try {
      await deleteSavedRestaurant(item.id);
      toast({ title: "Removed" });
      navigate("/saved");
    } catch (e: any) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <MobileShell>
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-border border-t-brand-orange animate-spin-slow" />
        </div>
      </MobileShell>
    );
  }
  if (!item) {
    return (
      <MobileShell>
        <div className="px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground mb-4">Restaurant not found.</p>
          <div className="max-w-[200px] mx-auto">
            <AnimatedButton onClick={() => navigate("/saved")}>Back</AnimatedButton>
          </div>
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell>
      <div className="px-6 py-6 pb-10 min-h-screen">
        <div className="flex items-center gap-3 mb-5">
          <button onClick={() => navigate("/saved")} className="p-2 rounded-xl hover:bg-secondary active:scale-95 transition">
            <ArrowLeft className="w-5 h-5 text-brand-forest" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-brand-forest truncate">{item.restaurantName}</h1>
            {item.restaurantAddress && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3" /> {item.restaurantAddress}
              </p>
            )}
          </div>
          <button onClick={handleDelete} className="p-2 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 active:scale-95 transition">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-muted-foreground mb-4">Saved {new Date(item.createdAt).toLocaleString()}</p>

        <div className="space-y-4 mb-6">
          {item.recommendations.map((rec, i) => (
            <motion.div
              key={rec.rank}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <RecommendationCard rec={rec} />
            </motion.div>
          ))}
        </div>

        <div className="space-y-3">
          <AnimatedButton
            variant="sage"
            onClick={() => navigate(`/assistant?source=saved&from=saved&savedId=${item.id}&restaurant=${encodeURIComponent(item.restaurantName)}`)}
          >
            <MessageCircle className="w-4 h-4 mr-2" /> Ask Sage about this restaurant
          </AnimatedButton>
          <AnimatedButton variant="ghost" onClick={() => navigate("/home")}>
            <Home className="w-4 h-4 mr-2" /> Return home
          </AnimatedButton>
        </div>
      </div>
    </MobileShell>
  );
};

export default SavedDetailPage;
