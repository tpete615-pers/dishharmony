import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Flame, Scale, Heart } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import ChipSelect from "@/components/ChipSelect";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { useAppState } from "@/state/AppState";
import { APPROACH_OPTIONS, HUNGER_OPTIONS, MOOD_OPTIONS } from "@/data/onboardingOptions";

const MealContextPage = () => {
  const navigate = useNavigate();
  const { mealContext, setMealContext } = useAppState();
  const [avoid, setAvoid] = useState(mealContext.avoidThisMeal ?? "");
  const [hunger, setHunger] = useState<string>(HUNGER_OPTIONS.find(o => o.value === mealContext.hungerLevel)?.label ?? "Moderately hungry");
  const [approach, setApproach] = useState<string>(APPROACH_OPTIONS.find(o => o.value === mealContext.approach)?.label ?? "Balance health and enjoyment");
  const [mood, setMood] = useState<string>(MOOD_OPTIONS.find(o => o.value === mealContext.mood)?.label ?? "No preference");

  const handleContinue = () => {
    setMealContext({
      avoidThisMeal: avoid,
      hungerLevel: HUNGER_OPTIONS.find(o => o.label === hunger)?.value ?? "moderate",
      approach: APPROACH_OPTIONS.find(o => o.label === approach)?.value ?? "balance",
      mood: MOOD_OPTIONS.find(o => o.label === mood)?.value ?? "no_preference",
    });
    navigate("/search-loading");
  };

  const Section = ({ icon: Icon, title, color, children }: { icon: any; title: string; color: string; children: React.ReactNode }) => (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="flex items-center gap-2 mb-2.5">
        <span className={`w-7 h-7 rounded-xl ${color} flex items-center justify-center`}>
          <Icon className="w-3.5 h-3.5 text-white" />
        </span>
        <p className="text-sm font-bold text-brand-forest">{title}</p>
      </div>
      {children}
    </motion.div>
  );

  return (
    <MobileShell>
      <div className="flex flex-col min-h-screen px-6 py-6 brand-lines-bg">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/home")} className="p-2 rounded-xl hover:bg-secondary active:scale-95 transition">
            <ArrowLeft className="w-5 h-5 text-brand-forest" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-brand-forest">Quick check first</h1>
            <p className="text-xs text-muted-foreground">Tune today's picks before we generate them.</p>
          </div>
        </div>

        <div className="space-y-6 flex-1">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <label className="text-sm font-bold text-brand-forest mb-2 block">Anything to avoid this meal?</label>
            <input
              value={avoid}
              onChange={(e) => setAvoid(e.target.value)}
              placeholder="e.g. Beef, fried food, dairy, spicy..."
              className="w-full px-4 py-3 rounded-2xl bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 transition"
            />
          </motion.div>

          <Section icon={Flame} title="How hungry are you?" color="bg-gradient-orange shadow-glow-orange">
            <ChipSelect options={HUNGER_OPTIONS.map(o => o.label)} selected={[hunger]} onToggle={setHunger} multiSelect={false} />
          </Section>

          <Section icon={Scale} title="How strict do you want to be today?" color="bg-gradient-soft shadow-glow-soft">
            <ChipSelect options={APPROACH_OPTIONS.map(o => o.label)} selected={[approach]} onToggle={setApproach} multiSelect={false} />
          </Section>

          <Section icon={Heart} title="What sounds right?" color="bg-gradient-purple shadow-glow-purple">
            <ChipSelect options={MOOD_OPTIONS.map(o => o.label)} selected={[mood]} onToggle={setMood} multiSelect={false} />
          </Section>
        </div>

        <div className="pt-6">
          <AnimatedButton onClick={handleContinue}>Generate recommendations →</AnimatedButton>
        </div>
      </div>
    </MobileShell>
  );
};

export default MealContextPage;
