import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Heart, Sparkles, Target, Salad, Utensils, Scale, MessageCircle, Stethoscope } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import ProgressBar from "@/components/ProgressBar";
import ChipSelect from "@/components/ChipSelect";
import AnimatedButton from "@/components/brand/AnimatedButton";
import dhLogoD from "@/assets/dh-logo-d.png";
import { toast } from "@/hooks/use-toast";
import {
  ALLERGY_OPTIONS, EATING_STYLE_OPTIONS, FOOD_PREF_OPTIONS,
  GOAL_OPTIONS, LIFESTYLE_OPTIONS, PERSONA_OPTIONS, RESTRICTION_OPTIONS,
  TASTE_DISHES,
} from "@/data/onboardingOptions";
import { getHealthProfile, saveHealthProfile } from "@/services/storageService";
import type {
  Allergy, AssistantPersona, DietaryLifestyle, DietaryRestriction,
  EatingStyle, FoodPreference, HealthProfile, PrimaryGoal,
} from "@/types/domain";

const TOTAL_STEPS = 8;

const STEP_META = [
  { icon: Target,       label: "Your goals",       hint: "Let's start with what matters most." },
  { icon: Salad,        label: "Dietary needs",    hint: "Hard rules we'll always respect." },
  { icon: Utensils,     label: "Preferences",      hint: "What sounds like you?" },
  { icon: Scale,        label: "Tuning",           hint: "Taste vs health balance." },
  { icon: Sparkles,     label: "Meet Sage",        hint: "Your food-finding guide." },
  { icon: MessageCircle,label: "Sage's style",     hint: "How should Sage guide your picks?" },
  { icon: Heart,        label: "Taste profile",    hint: "Tap dishes you'd happily eat." },
  { icon: Stethoscope,  label: "Health context",   hint: "Anything else, totally optional." },
];

function lookupValue<T extends string>(opts: { label: string; value: T }[], label: string): T | undefined {
  return opts.find(o => o.label === label)?.value;
}
function lookupLabel<T extends string>(opts: { label: string; value: T }[], val?: T): string | undefined {
  return opts.find(o => o.value === val)?.label;
}

const TASTE_ROUNDS = [
  TASTE_DISHES.slice(0, 12),
  TASTE_DISHES.slice(12, 18),
  TASTE_DISHES.slice(18, 24),
  TASTE_DISHES.slice(24),
];

const stepVariants = {
  enter:  { opacity: 0, x: 30 },
  center: { opacity: 1, x: 0 },
  exit:   { opacity: 0, x: -30 },
};

const OnboardingPage = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  const [goalLabels, setGoalLabels] = useState<string[]>([]);
  const [lifestyle, setLifestyle] = useState<string[]>([]);
  const [restrictions, setRestrictions] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [otherAllergy, setOtherAllergy] = useState("");
  const [foodPrefs, setFoodPrefs] = useState<string[]>([]);
  const [eatingStyle, setEatingStyle] = useState<string>("");
  const [persona, setPersona] = useState<string>("");
  const [tastePicked, setTastePicked] = useState<string[]>([]);
  const [tasteRound, setTasteRound] = useState(0);
  const [healthChoice, setHealthChoice] = useState<string>("");
  const [healthNote, setHealthNote] = useState("");

  useEffect(() => {
    getHealthProfile().then((p) => {
      if (!p) return;
      setGoalLabels(p.primaryGoals.map(v => lookupLabel(GOAL_OPTIONS, v)!).filter(Boolean));
      setLifestyle(p.dietaryLifestyle.map(v => lookupLabel(LIFESTYLE_OPTIONS, v)!).filter(Boolean));
      setRestrictions(p.dietaryRestrictions.map(v => lookupLabel(RESTRICTION_OPTIONS, v)!).filter(Boolean));
      setAllergies(p.allergies.map(v => lookupLabel(ALLERGY_OPTIONS, v)!).filter(Boolean));
      setOtherAllergy(p.allergiesOther ?? "");
      setFoodPrefs(p.foodPreferences.map(v => lookupLabel(FOOD_PREF_OPTIONS, v)!).filter(Boolean));
      setEatingStyle(lookupLabel(EATING_STYLE_OPTIONS, p.eatingStyle) ?? "");
      setPersona(lookupLabel(PERSONA_OPTIONS, p.assistantPersona) ?? "");
      setTastePicked(p.tasteProfile ?? []);
      if (p.healthContextSkipped) setHealthChoice("I'm all good");
      else if (p.healthContext) { setHealthChoice("Things to be aware of"); setHealthNote(p.healthContext); }
    });
  }, []);

  const toggleMulti = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter((v) => v !== val) : [...arr, val]);
  };

  const handleFinish = async () => {
    if (goalLabels.length === 0) { toast({ title: "Pick at least one focus", variant: "destructive" }); setStep(0); return; }
    if (!eatingStyle) { toast({ title: "Pick how you'd like us to tune your picks", variant: "destructive" }); setStep(3); return; }
    if (!persona) { toast({ title: "Pick how Sage should guide your picks", variant: "destructive" }); setStep(5); return; }
    setSaving(true);
    try {
      const profile: HealthProfile = {
        primaryGoals: goalLabels.map(l => lookupValue(GOAL_OPTIONS, l)!).filter(Boolean) as PrimaryGoal[],
        dietaryLifestyle: lifestyle.map(l => lookupValue(LIFESTYLE_OPTIONS, l)!).filter(Boolean) as DietaryLifestyle[],
        dietaryRestrictions: restrictions.map(l => lookupValue(RESTRICTION_OPTIONS, l)!).filter(Boolean) as DietaryRestriction[],
        allergies: allergies.filter(a => a !== "Other").map(l => lookupValue(ALLERGY_OPTIONS, l)!).filter(Boolean) as Allergy[],
        allergiesOther: allergies.includes("Other") ? otherAllergy.trim() || undefined : undefined,
        foodPreferences: foodPrefs.map(l => lookupValue(FOOD_PREF_OPTIONS, l)!).filter(Boolean) as FoodPreference[],
        eatingStyle: lookupValue(EATING_STYLE_OPTIONS, eatingStyle) as EatingStyle,
        assistantPersona: lookupValue(PERSONA_OPTIONS, persona) as AssistantPersona,
        tasteProfile: tastePicked,
        healthContext: healthChoice === "Things to be aware of" ? healthNote.trim() || undefined : undefined,
        healthContextSkipped: healthChoice === "I'm all good",
      };
      await saveHealthProfile(profile);
      navigate("/save-profile");
    } catch (e: any) {
      toast({ title: "Could not save", description: e.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const next = () => {
    if (step === 6) {
      if (tasteRound < TASTE_ROUNDS.length - 1) {
        setTasteRound(tasteRound + 1);
        return;
      }
    }
    if (step < TOTAL_STEPS - 1) setStep(step + 1);
    else handleFinish();
  };

  const back = () => {
    if (step === 6 && tasteRound > 0) { setTasteRound(tasteRound - 1); return; }
    if (step > 0) setStep(step - 1); else navigate("/home");
  };

  const SectionHeader = ({ title, sub }: { title: string; sub: string }) => {
    const Icon = STEP_META[step].icon;
    return (
      <div>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-9 h-9 rounded-2xl bg-gradient-soft flex items-center justify-center shadow-glow-soft">
            <Icon className="w-4.5 h-4.5 text-white" />
          </span>
          <span className="text-[11px] uppercase tracking-wider font-bold text-brand-soft">
            {STEP_META[step].label}
          </span>
        </div>
        <h2 className="text-2xl font-bold text-brand-forest mb-1.5 leading-snug">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
    );
  };

  const renderStep = () => {
    switch (step) {
      case 0:
        return (
          <div className="space-y-5">
            <SectionHeader title="What are you focusing on?" sub="Pick everything that applies — your top picks blend all of these. The more specific, the better the AI gets." />
            <div className="space-y-2.5">
              {GOAL_OPTIONS.map((opt, i) => {
                const active = goalLabels.includes(opt.label);
                return (
                  <motion.button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleMulti(goalLabels, opt.label, setGoalLabels)}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    whileTap={{ scale: 0.98 }}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition-all ${
                      active ? "border-brand-soft bg-brand-soft/10 shadow-glow-soft" : "border-border bg-card hover:border-foreground/20"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-brand-forest">{opt.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                      </div>
                      {active && (
                        <motion.span
                          initial={{ scale: 0 }} animate={{ scale: 1 }}
                          transition={{ type: "spring", stiffness: 500, damping: 18 }}
                          className="w-6 h-6 rounded-full bg-brand-soft flex items-center justify-center text-white text-xs"
                        >✓</motion.span>
                      )}
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
      case 1: {
        const renderChipGroup = (
          label: string,
          opts: string[],
          selected: string[],
          onPick: (v: string) => void,
        ) => (
          <div>
            <p className="text-xs font-bold text-brand-forest/70 uppercase tracking-wider mb-2.5">{label}</p>
            <div className="flex flex-wrap gap-2">
              {opts.map((opt, i) => {
                const active = selected.includes(opt);
                return (
                  <motion.button
                    key={opt}
                    type="button"
                    onClick={() => onPick(opt)}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03, type: "spring", stiffness: 380, damping: 22 }}
                    whileTap={{ scale: 0.94 }}
                    whileHover={{ y: -1 }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold transition-all border-2 ${
                      active
                        ? "border-brand-soft bg-brand-soft text-white shadow-glow-soft"
                        : "border-brand-forest/15 bg-white/85 text-brand-forest hover:border-brand-soft/60"
                    }`}
                  >
                    {active && (
                      <motion.span
                        initial={{ scale: 0 }} animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 500, damping: 18 }}
                      >✓</motion.span>
                    )}
                    {opt}
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
        return (
          <div className="space-y-5">
            <SectionHeader title="Any dietary needs?" sub="These are hard constraints. We'll never suggest items that violate them." />
            {renderChipGroup("Lifestyle", LIFESTYLE_OPTIONS.map(o => o.label), lifestyle, (v) => toggleMulti(lifestyle, v, setLifestyle))}
            {renderChipGroup("Restrictions", RESTRICTION_OPTIONS.map(o => o.label), restrictions, (v) => toggleMulti(restrictions, v, setRestrictions))}
            <div>
              {renderChipGroup("Allergies", [...ALLERGY_OPTIONS.map(o => o.label), "Other"], allergies, (v) => toggleMulti(allergies, v, setAllergies))}
              {allergies.includes("Other") && (
                <input
                  value={otherAllergy}
                  onChange={(e) => setOtherAllergy(e.target.value)}
                  placeholder="Specify allergy..."
                  className="mt-3 w-full px-4 py-3 rounded-2xl bg-white/90 border border-brand-forest/15 text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-soft/40"
                />
              )}
            </div>
          </div>
        );
      }
      case 2:
        return (
          <div className="space-y-5">
            <SectionHeader title="What kinds of meals do you usually prefer?" sub="Pick what sounds like you. Skip if nothing fits." />
            <div className="flex flex-wrap gap-2">
              {FOOD_PREF_OPTIONS.map((opt, i) => {
                const active = foodPrefs.includes(opt.label);
                return (
                  <motion.button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleMulti(foodPrefs, opt.label, setFoodPrefs)}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03, type: "spring", stiffness: 380, damping: 22 }}
                    whileTap={{ scale: 0.94 }}
                    whileHover={{ y: -1 }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold transition-all border-2 ${
                      active
                        ? "border-brand-soft bg-brand-soft text-white shadow-glow-soft"
                        : "border-brand-forest/15 bg-white/85 text-brand-forest hover:border-brand-soft/60"
                    }`}
                  >
                    {active && (
                      <motion.span
                        initial={{ scale: 0 }} animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 500, damping: 18 }}
                      >✓</motion.span>
                    )}
                    {opt.label}
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
      case 3:
        return (
          <div className="space-y-5">
            <SectionHeader title="How should we tune your picks?" sub="There's no wrong answer here — this just dials how much we lean toward taste vs health." />
            <div className="space-y-2.5">
              {EATING_STYLE_OPTIONS.map((opt, i) => {
                const active = eatingStyle === opt.label;
                return (
                  <motion.button
                    key={opt.value}
                    type="button"
                    onClick={() => setEatingStyle(opt.label)}
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    whileTap={{ scale: 0.98 }}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition-all ${
                      active ? "border-brand-soft bg-brand-soft/10 shadow-glow-soft" : "border-border bg-card hover:border-foreground/20"
                    }`}
                  >
                    <p className="text-sm font-semibold text-brand-forest">{opt.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
      case 4:
        return (
          <div className="space-y-6">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-9 h-9 rounded-2xl bg-gradient-purple flex items-center justify-center shadow-glow-purple">
                  <Sparkles className="w-4.5 h-4.5 text-white" />
                </span>
                <span className="text-[11px] uppercase tracking-wider font-bold text-brand-purple">
                  A quick intro
                </span>
              </div>
              <h2 className="text-2xl font-bold text-brand-forest mb-1.5 leading-snug">Meet Sage</h2>
              <p className="text-sm text-muted-foreground">Your food-finding guide.</p>
            </div>

            {/* Animated Sage moment */}
            <div className="relative flex items-center justify-center py-6">
              <motion.span
                aria-hidden
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 220, damping: 18, delay: 0.05 }}
                className="absolute w-40 h-40 rounded-full bg-gradient-purple opacity-25 blur-2xl"
              />
              <motion.div
                initial={{ scale: 0.7, opacity: 0, rotate: -8 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 240, damping: 16, delay: 0.1 }}
                className="relative w-24 h-24 rounded-3xl bg-gradient-purple flex items-center justify-center shadow-glow-purple animate-float-slow"
              >
                <img src={dhLogoD} alt="Dish Harmony" className="w-16 h-16 object-contain drop-shadow-sm" />
                <motion.span
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.45, type: "spring", stiffness: 360, damping: 14 }}
                  className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-gradient-orange flex items-center justify-center shadow-glow-orange"
                >
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                </motion.span>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.4 }}
              className="space-y-3"
            >
              <p className="text-base text-brand-forest leading-relaxed font-medium">
                Sage looks at what you tell us, scans what it can find about the restaurant, and pulls together your best picks.
              </p>
              <p className="text-sm text-muted-foreground leading-relaxed">
                You can also chat with Sage anytime in its own tab when you want help choosing, comparing, or refining your options.
              </p>
            </motion.div>
          </div>
        );
      case 5:
        return (
          <div className="space-y-5">
            <SectionHeader title="How should Sage guide your picks?" sub="Choose the style you want Sage to use when serving up your recommendations." />
            <div className="space-y-2.5">
              {PERSONA_OPTIONS.map((opt, i) => {
                const active = persona === opt.label;
                return (
                  <motion.button
                    key={opt.value}
                    type="button"
                    onClick={() => setPersona(opt.label)}
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    whileTap={{ scale: 0.98 }}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition-all ${
                      active ? "border-brand-purple bg-brand-purple/10 shadow-glow-purple" : "border-border bg-card hover:border-foreground/20"
                    }`}
                  >
                    <p className="text-sm font-semibold text-brand-forest">{opt.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
      case 6: {
        const round = TASTE_ROUNDS[tasteRound];
        return (
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-9 h-9 rounded-2xl bg-gradient-orange flex items-center justify-center shadow-glow-orange">
                  <Sparkles className="w-4.5 h-4.5 text-white" />
                </span>
                <span className="text-[11px] uppercase tracking-wider font-bold text-brand-orange">
                  Taste profile · Round {tasteRound + 1}/{TASTE_ROUNDS.length}
                </span>
              </div>
              <h2 className="text-2xl font-bold text-brand-forest mb-1.5 leading-snug">Tap any dishes you'd happily order</h2>
              <p className="text-sm text-muted-foreground">Helps us learn your taste — pick as many or as few as you want.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {round.map((d, i) => {
                const active = tastePicked.includes(d.name);
                return (
                  <motion.button
                    key={d.name}
                    type="button"
                    onClick={() => toggleMulti(tastePicked, d.name, setTastePicked)}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.04, type: "spring", stiffness: 220 }}
                    whileTap={{ scale: 0.94 }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all ${
                      active ? "border-brand-soft bg-brand-soft/10 shadow-glow-soft" : "border-border bg-card hover:border-foreground/20"
                    }`}
                  >
                    <div className="text-2xl mb-1.5">{d.emoji}</div>
                    <p className="text-sm font-semibold text-brand-forest leading-tight">{d.name}</p>
                    {active && (
                      <p className="text-xs text-brand-soft mt-1 flex items-center gap-1 font-semibold">
                        <Heart className="w-3 h-3 fill-current" /> Liked
                      </p>
                    )}
                  </motion.button>
                );
              })}
            </div>
            {tastePicked.length > 0 && (
              <p className="text-xs text-brand-purple text-center font-medium">
                {tastePicked.length} dish{tastePicked.length === 1 ? "" : "es"} liked so far · keep going ✨
              </p>
            )}
          </div>
        );
      }
      case 7:
        return (
          <div className="space-y-5">
            <SectionHeader title="Anything else we should know?" sub="Totally optional. Stays private and only shapes nuance in your picks." />
            <ChipSelect options={["Things to be aware of", "I'm all good"]} selected={[healthChoice]} onToggle={setHealthChoice} multiSelect={false} />
            {healthChoice === "Things to be aware of" && (
              <input
                value={healthNote}
                onChange={(e) => setHealthNote(e.target.value)}
                placeholder="Briefly describe..."
                className="w-full px-4 py-3 rounded-2xl bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
              />
            )}
          </div>
        );
      default: return null;
    }
  };

  const continueLabel = () => {
    if (saving) return "Saving…";
    if (step === 6 && tasteRound < TASTE_ROUNDS.length - 1) return "More like these →";
    if (step === TOTAL_STEPS - 1) return "Finish";
    return "Continue";
  };

  const isTaste = step === 6;
  const stepKey = `${step}-${tasteRound}`;

  return (
    <MobileShell>
      <div className="relative min-h-screen">
        {/* Animated background that morphs from soft green (Health) to warm orange (Taste) */}
        <AnimatePresence mode="wait">
          <motion.div
            key={isTaste ? "taste-bg" : "health-bg"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: "easeInOut" }}
            className="absolute inset-0"
            style={{
              background: isTaste
                ? "linear-gradient(160deg, hsl(36 96% 94%) 0%, hsl(28 92% 88%) 55%, hsl(22 88% 82%) 100%)"
                : "linear-gradient(160deg, hsl(105 38% 92%) 0%, hsl(120 34% 88%) 55%, hsl(95 32% 84%) 100%)",
            }}
          />
        </AnimatePresence>

        <div className="relative z-10 flex flex-col min-h-screen px-6 py-6">
          <div className="flex items-center gap-3 mb-3">
            <button onClick={back} className="p-2 rounded-xl hover:bg-white/40 transition-colors active:scale-95">
              <ArrowLeft className="w-5 h-5 text-brand-forest" />
            </button>
            <div className="flex-1"><ProgressBar current={step} total={TOTAL_STEPS} /></div>
            <span className="text-xs text-brand-forest/70 font-semibold tabular-nums">{step + 1}/{TOTAL_STEPS}</span>
          </div>
          <p className={`text-[11px] uppercase tracking-wider font-bold mb-5 ml-12 ${isTaste ? "text-brand-orange" : "text-brand-forest"}`}>
            {isTaste ? "Part 2: Taste profile" : "Part 1: Health profile"}
          </p>
          <div className="flex-1 overflow-y-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={stepKey}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.32, ease: "easeOut" }}
              >
                {renderStep()}
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="pt-6">
            <AnimatedButton onClick={next} disabled={saving}>
              {continueLabel()}
            </AnimatedButton>
          </div>
        </div>
      </div>
    </MobileShell>
  );
};

export default OnboardingPage;
