import { House, BookmarkCheck, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { useNavigate, useLocation } from "react-router-dom";

const tabs = [
  { icon: House,          label: "Home",  path: "/home" },
  { icon: BookmarkCheck,  label: "Saved", path: "/saved" },
  { icon: Sparkles,       label: "Sage",  path: "/assistant?from=home&source=home", match: "/assistant" },
];

const BottomNav = () => {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50">
      <div
        className="max-w-md md:max-w-2xl lg:max-w-3xl mx-auto border-t border-white/10 shadow-wellness md:rounded-t-3xl"
        style={{ background: "var(--gradient-forest)" }}
      >
        <div className="flex items-center justify-around py-2 md:py-3 px-4 md:px-8">
          {tabs.map((tab) => {
            const matchPath = tab.match ?? tab.path.split("?")[0];
            const isActive = location.pathname === matchPath;
            const Icon = tab.icon;
            return (
              <button
                key={tab.path}
                onClick={() => navigate(tab.path)}
                className="relative flex flex-col items-center gap-1 px-5 py-1.5 rounded-2xl active:scale-95 transition-transform"
              >
                {isActive && (
                  <motion.span
                    layoutId="bottomnav-pill"
                    className="absolute inset-0 rounded-2xl bg-brand-orange/20 backdrop-blur-sm border border-brand-orange/30"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
                <Icon
                  className={`w-5 h-5 relative ${isActive ? "text-brand-orange" : "text-brand-orange/70"}`}
                  strokeWidth={isActive ? 2.4 : 2}
                />
                <span
                  className={`font-display text-[10.5px] tracking-[0.18em] font-bold relative leading-none ${
                    isActive ? "text-brand-orange" : "text-brand-orange/70"
                  }`}
                >
                  {tab.label.toUpperCase()}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default BottomNav;
