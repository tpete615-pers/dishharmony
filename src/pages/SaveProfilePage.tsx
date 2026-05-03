import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Shield } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { getHealthProfile } from "@/services/storageService";
import type { HealthProfile } from "@/types/domain";
import {
  ALLERGY_OPTIONS, EATING_STYLE_OPTIONS, FOOD_PREF_OPTIONS,
  GOAL_OPTIONS, LIFESTYLE_OPTIONS, PERSONA_OPTIONS, RESTRICTION_OPTIONS,
} from "@/data/onboardingOptions";

const labelOf = <T extends string>(opts: { label: string; value: T }[], v: T) =>
  opts.find(o => o.value === v)?.label ?? v;

const SaveProfilePage = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<HealthProfile | null>(null);

  useEffect(() => { getHealthProfile().then(setProfile); }, []);

  if (!profile) {
    return (
      <MobileShell>
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-border border-t-brand-orange animate-spin-slow" />
        </div>
      </MobileShell>
    );
  }

  const goals = profile.primaryGoals.map(v => labelOf(GOAL_OPTIONS, v));
  const dietary = [
    ...profile.dietaryLifestyle.map(v => labelOf(LIFESTYLE_OPTIONS, v)),
    ...profile.dietaryRestrictions.map(v => labelOf(RESTRICTION_OPTIONS, v)),
  ];
  const allergiesList = [
    ...profile.allergies.map(v => labelOf(ALLERGY_OPTIONS, v)),
    profile.allergiesOther ? `Other: ${profile.allergiesOther}` : null,
  ].filter(Boolean) as string[];

  return (
    <MobileShell>
      <div className="flex flex-col min-h-screen px-6 py-10 justify-center brand-lines-bg">
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-center mb-8"
        >
          <div className="w-16 h-16 rounded-3xl bg-gradient-soft flex items-center justify-center mx-auto mb-4 shadow-glow-soft">
            <Shield className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-brand-forest mb-1">Save your profile</h1>
          <p className="text-sm text-muted-foreground">Here's what we'll use to personalize your picks.</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="brand-card mb-8"
        >
          <div className="space-y-3">
            <Row label="Focus"          value={goals.length ? goals.join(", ") : "—"} />
            <Row label="Dietary needs"  value={dietary.length ? dietary.join(", ") : "None"} />
            <Row label="Allergies"      value={allergiesList.length ? allergiesList.join(", ") : "None"} />
            <Row label="Preferences"    value={profile.foodPreferences.length ? profile.foodPreferences.map(v => labelOf(FOOD_PREF_OPTIONS, v)).join(", ") : "None"} />
            <Row label="Tuning"         value={labelOf(EATING_STYLE_OPTIONS, profile.eatingStyle)} />
            <Row label="AI vibe"        value={labelOf(PERSONA_OPTIONS, profile.assistantPersona)} />
            <Row label="Liked dishes"   value={profile.tasteProfile.length ? `${profile.tasteProfile.length} picked` : "None yet"} />
            <Row label="Health context" value={profile.healthContext || (profile.healthContextSkipped ? "I'm all good" : "None")} />
          </div>
        </motion.div>

        <AnimatedButton onClick={() => navigate("/loading")}>Save Info</AnimatedButton>
      </div>
    </MobileShell>
  );
};

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between items-start gap-4 pb-2 border-b border-border last:border-0 last:pb-0">
    <span className="text-xs font-semibold text-brand-soft shrink-0 uppercase tracking-wide">{label}</span>
    <span className="text-sm text-brand-forest text-right font-medium">{value}</span>
  </div>
);

export default SaveProfilePage;
