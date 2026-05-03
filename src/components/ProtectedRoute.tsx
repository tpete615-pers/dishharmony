import { ReactNode, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import MobileShell from "./MobileShell";
import BrandBackground from "./brand/BrandBackground";
import DishHarmonyLogo from "./brand/DishHarmonyLogo";

const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthed(!!session);
    });
    supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (authed === null) {
    return (
      <MobileShell bg="forest">
        <BrandBackground variant="forest" className="min-h-screen flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-float-slow">
              <DishHarmonyLogo variant="submark" size={64} />
            </div>
            <div className="w-8 h-8 rounded-full border-2 border-white/30 border-t-brand-orange animate-spin-slow" />
          </div>
        </BrandBackground>
      </MobileShell>
    );
  }
  if (!authed) return <Navigate to="/" replace />;
  return <>{children}</>;
};

export default ProtectedRoute;
