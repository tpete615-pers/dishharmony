import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import MobileShell from "@/components/MobileShell";
import BrandBackground from "@/components/brand/BrandBackground";
import DishHarmonyLogo from "@/components/brand/DishHarmonyLogo";
import AnimatedButton from "@/components/brand/AnimatedButton";

const DonePage = () => {
  const navigate = useNavigate();

  return (
    <MobileShell bg="forest">
      <BrandBackground variant="forest" className="min-h-screen">
        <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center mx-auto max-w-sm">
          {/* 1. Logo, perfectly centered */}
          <motion.div
            initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
            className="flex items-center justify-center mb-6"
          >
            <DishHarmonyLogo size={120} />
          </motion.div>

          {/* 2. Check mark */}
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.35, type: "spring", stiffness: 380, damping: 18 }}
            className="w-12 h-12 rounded-full bg-gradient-orange flex items-center justify-center shadow-glow-orange mb-6"
          >
            <CheckCircle2 className="w-6 h-6 text-white" />
          </motion.div>

          {/* 3. Heading */}
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="font-display text-3xl text-white tracking-wide mb-2"
          >
            You're all set
          </motion.h1>

          {/* 4. Supporting text */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.65 }}
            className="text-sm text-white/75 mb-10 max-w-[280px] leading-relaxed"
          >
            Your profile is ready. Time to find your top 3 anywhere you eat.
          </motion.p>

          {/* 5. CTA */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.8 }}
            className="w-full max-w-[300px]"
          >
            <AnimatedButton onClick={() => navigate("/home")}>Go to Home</AnimatedButton>
          </motion.div>
        </div>
      </BrandBackground>
    </MobileShell>
  );
};

export default DonePage;
