import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import BrandLoader from "@/components/brand/BrandLoader";

const LoadingPage = () => {
  const navigate = useNavigate();
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    const finishTimer = setTimeout(() => setFinishing(true), 1800);
    const navTimer = setTimeout(() => navigate("/done"), 2600);
    return () => { clearTimeout(finishTimer); clearTimeout(navTimer); };
  }, [navigate]);

  return (
    <BrandLoader
      title="Building your profile"
      subtitle="We're getting everything ready for smarter recommendations."
      finishing={finishing}
      messages={[
        "Saving your preferences…",
        "Calibrating taste signals…",
        "Locking in your dietary needs…",
        "Tuning Sage to your vibe…",
      ]}
    />
  );
};

export default LoadingPage;
