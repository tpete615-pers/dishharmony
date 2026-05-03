import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import MobileShell from "@/components/MobileShell";
import BrandBackground from "@/components/brand/BrandBackground";
import DishHarmonyLogo from "@/components/brand/DishHarmonyLogo";
import AnimatedButton from "@/components/brand/AnimatedButton";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { getHealthProfile } from "@/services/storageService";

type Mode = "login" | "signup";

const WelcomePage = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const routeAfterAuth = () => {
      setTimeout(async () => {
        if (!active) return;
        try {
          const profile = await getHealthProfile();
          if (!active) return;
          navigate(profile ? "/home" : "/onboarding", { replace: true });
        } catch (e) {
          console.error("profile lookup failed, defaulting to /home", e);
          if (active) navigate("/home", { replace: true });
        }
      }, 0);
    };

    const sub = supabase.auth.onAuthStateChange((_e, session) => {
      if (!active || !session) return;
      routeAfterAuth();
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!active || !data.session) return;
      routeAfterAuth();
    });
    return () => { active = false; sub.data.subscription.unsubscribe(); };
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      toast({ title: "Check your details", description: "Email and 6+ char password required.", variant: "destructive" });
      return;
    }
    if (mode === "signup" && !displayName.trim()) {
      toast({ title: "What should we call you?", description: "Add a display name to continue.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/onboarding`,
            data: { display_name: displayName.trim() },
          },
        });
        if (error) throw error;
        toast({ title: `Welcome, ${displayName.trim()}!`, description: "Let's set up your profile." });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      toast({ title: "Something went wrong", description: err.message ?? "Try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <MobileShell bg="forest">
      <BrandBackground variant="forest" className="min-h-screen flex flex-col">
        <div className="flex flex-col min-h-screen px-6 md:px-10 py-10 md:py-16">
          {/* Brand mark — transparent D, no bubble */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-center mb-8 md:mb-12 mt-4"
          >
            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              className="inline-block mb-3 md:mb-5"
            >
              <DishHarmonyLogo size={104} className="md:!w-[140px] md:!h-[140px]" />
            </motion.div>
            <h1 className="font-display text-4xl md:text-5xl lg:text-6xl text-brand-orange tracking-[0.18em] mb-2 md:mb-3">
              DISH HARMONY
            </h1>
            <p className="text-white/70 text-sm md:text-base leading-relaxed max-w-[300px] md:max-w-[420px] mx-auto">
              Smarter restaurant choices, tailored to your health and taste.
            </p>
          </motion.div>

          {/* Login card — soft cream tint that complements deep green */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="rounded-3xl p-6 md:p-8 md:max-w-md md:mx-auto md:w-full shadow-wellness-lg border border-white/10 backdrop-blur-md"
            style={{ background: "hsl(40 33% 98% / 0.96)" }}
          >
            {/* Mode toggle */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-secondary rounded-2xl mb-5">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  mode === "login" ? "bg-brand-soft text-brand-forest shadow-sm" : "text-muted-foreground"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  mode === "signup" ? "bg-brand-soft text-brand-forest shadow-sm" : "text-muted-foreground"
                }`}
              >
                Sign up
              </button>
            </div>

            <div className="text-center mb-5">
              <h2 className="text-lg font-bold text-brand-forest">
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {mode === "login" ? "Sign in to continue" : "We'll personalize your picks next"}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "signup" && (
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Your name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="What should we call you?"
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 transition"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  required
                  className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 transition"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={6}
                  className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-brand-orange/40 transition"
                />
              </div>
              <AnimatedButton type="submit" variant="forest" disabled={loading} className="mt-2 !text-brand-soft">
                {loading ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
              </AnimatedButton>
            </form>
          </motion.div>

          <p className="text-center text-xs text-brand-orange mt-6">
            Warm. Intelligent. Personal.
          </p>
        </div>
      </BrandBackground>
    </MobileShell>
  );
};

export default WelcomePage;
