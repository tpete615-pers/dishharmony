import { forwardRef, ReactNode } from "react";

type BgVariant = "default" | "forest" | "forest-deep" | "soft" | "orange" | "purple";

interface MobileShellProps {
  children: ReactNode;
  withNav?: boolean;
  className?: string;
  /**
   * Optional outer-gutter background. On desktop the app content stays the same
   * width as before, but the empty left/right edges get filled with this
   * background instead of the default cream surface. Mobile renders identically
   * to before because the inner content fills the viewport.
   */
  bg?: BgVariant;
}

const BG_CLASS: Record<BgVariant, string> = {
  default: "bg-background",
  forest: "",
  "forest-deep": "",
  soft: "bg-gradient-soft",
  orange: "bg-gradient-orange",
  purple: "bg-gradient-purple",
};

const BG_STYLE: Partial<Record<BgVariant, React.CSSProperties>> = {
  // Soft warm cream — neutral gutter that complements the brand greens without clashing.
  forest: { backgroundColor: "#F7F4EA" },
  "forest-deep": {
    background: "linear-gradient(160deg, hsl(130 33% 10%) 0%, hsl(130 28% 16%) 100%)",
  },
};

const MobileShell = forwardRef<HTMLDivElement, MobileShellProps>(
  ({ children, withNav = false, className = "", bg = "default" }, ref) => {
    return (
      <div
        ref={ref}
        className={`min-h-screen flex items-start justify-center w-full max-w-full overflow-x-hidden ${BG_CLASS[bg]}`}
        style={BG_STYLE[bg]}
      >
        <div
          className={`w-full max-w-md md:max-w-2xl lg:max-w-3xl min-h-screen overflow-x-hidden ${withNav ? "pb-20 md:pb-24" : ""} ${className}`}
        >
          {children}
        </div>
      </div>
    );
  }
);

MobileShell.displayName = "MobileShell";

export default MobileShell;
