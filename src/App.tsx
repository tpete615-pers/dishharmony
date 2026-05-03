import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppStateProvider } from "@/state/AppState";
import ProtectedRoute from "@/components/ProtectedRoute";
import ErrorBoundary from "@/components/ErrorBoundary";
import WelcomePage from "./pages/WelcomePage";
import OnboardingPage from "./pages/OnboardingPage";
import SaveProfilePage from "./pages/SaveProfilePage";
import LoadingPage from "./pages/LoadingPage";
import DonePage from "./pages/DonePage";
import HomePage from "./pages/HomePage";
import MealContextPage from "./pages/MealContextPage";
import SearchLoadingPage from "./pages/SearchLoadingPage";
import RecommendationsPage from "./pages/RecommendationsPage";
import SavedPage from "./pages/SavedPage";
import SavedDetailPage from "./pages/SavedDetailPage";
import AssistantPage from "./pages/AssistantPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AppStateProvider>
        <BrowserRouter>
          <ErrorBoundary>
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
            <Route path="/save-profile" element={<ProtectedRoute><SaveProfilePage /></ProtectedRoute>} />
            <Route path="/loading" element={<ProtectedRoute><LoadingPage /></ProtectedRoute>} />
            <Route path="/done" element={<ProtectedRoute><DonePage /></ProtectedRoute>} />
            <Route path="/home" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
            <Route path="/meal-context" element={<ProtectedRoute><MealContextPage /></ProtectedRoute>} />
            <Route path="/search-loading" element={<ProtectedRoute><SearchLoadingPage /></ProtectedRoute>} />
            <Route path="/recommendations" element={<ProtectedRoute><RecommendationsPage /></ProtectedRoute>} />
            <Route path="/saved" element={<ProtectedRoute><SavedPage /></ProtectedRoute>} />
            <Route path="/saved/:id" element={<ProtectedRoute><SavedDetailPage /></ProtectedRoute>} />
            <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ErrorBoundary>
        </BrowserRouter>
      </AppStateProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
