import { forwardRef, type CSSProperties, type ReactNode } from "react";
import bgInverted from "@/assets/dh-bg-inverted.png";
import bg from "@/assets/dh-bg.png";
import bgForest from "@/assets/dh-bg-forest.png";

type Variant = "forest" | "forest-deep" | "soft" | "soft-light" | "orange" | "orange-light" | "purple";

interface Props {
  variant?: Variant;
  /** Show subtle line-art overlay from brand asset. */
  lines?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * Branded full-bleed background. Combines a brand gradient with a subtle
 * looping line-art overlay (from the uploaded background graphic).
 * Includes new lighter green and lighter orange variants for the questionnaire.
 */
const VARIANTS: Record<Variant, string> = {
  forest:        "bg-gradient-forest text-white",
  "forest-deep": "text-white",
  soft:          "bg-gradient-soft text-white",
  "soft-light":  "text-foreground",
  orange:        "bg-gradient-orange text-white",
  "orange-light":"text-foreground",
  purple:        "bg-gradient-purple text-white",
};

const INLINE_BG: Partial<Record<Variant, CSSProperties>> = {
  "forest-deep": {
    background: "linear-gradient(160deg, hsl(130 33% 10%) 0%, hsl(130 28% 16%) 100%)",
  },
  // Light, airy green wash for the Health Profile half of onboarding
  "soft-light": {
    background:
      "linear-gradient(160deg, hsl(105 38% 92%) 0%, hsl(120 34% 88%) 55%, hsl(95 32% 84%) 100%)",
  },
  // Warm cream-to-peach wash for the Taste Profile half
  "orange-light": {
    background:
      "linear-gradient(160deg, hsl(36 96% 94%) 0%, hsl(28 92% 88%) 55%, hsl(22 88% 82%) 100%)",
  },
};

const BrandBackground = forwardRef<HTMLDivElement, Props>(({ variant = "forest", lines = true, className = "", children }, ref) => {
  // Pick which line-art overlay reads best on each variant
  const overlay =
    variant === "forest" || variant === "forest-deep"
      ? bgForest
      : variant === "soft-light" || variant === "orange-light"
      ? bgInverted
      : bg;

  const overlayOpacity =
    variant === "soft-light" || variant === "orange-light"
      ? "opacity-[0.18] mix-blend-multiply"
      : "opacity-25 mix-blend-soft-light";

  return (
    <div
      ref={ref}
      className={`relative overflow-hidden ${VARIANTS[variant]} ${className}`}
      style={INLINE_BG[variant]}
    >
      {lines && (
        <img
          src={overlay}
          alt=""
          aria-hidden
          className={`pointer-events-none absolute inset-0 w-full h-full object-cover animate-drift ${overlayOpacity}`}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
});

BrandBackground.displayName = "BrandBackground";

export default BrandBackground;
