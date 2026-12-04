import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Outlet, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApplicationProvider } from "@/context/ApplicationContext";
import { SettingsProvider } from "@/context/SettingsContext";
import { AuthProvider } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import ClerkRoute from "@/components/ClerkRoute";
import CesRoute from "@/components/CesRoute";

const Index = lazy(() => import("./pages/Index"));
const Admin = lazy(() => import("./pages/Admin"));
const Principal = lazy(() => import("./pages/Principal"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const ClerkLogin = lazy(() => import("./pages/ClerkLogin"));
const ClerkDashboard = lazy(() => import("./pages/ClerkDashboard"));
const CesLogin = lazy(() => import("./pages/CesLogin"));
const CesDashboard = lazy(() => import("./pages/CesDashboard"));
const StatusLookup = lazy(() => import("./pages/StatusLookup"));
const Registration = lazy(() => import("./pages/Registration"));
const RegistrationLookup = lazy(() => import("./pages/RegistrationLookup"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <Loader2 className="h-6 w-6 animate-spin text-primary" />
  </div>
);

const PublicApp = () => (
  <SettingsProvider>
    <ApplicationProvider>
      <Index />
    </ApplicationProvider>
  </SettingsProvider>
);

const AdminAuthLayout = () => (
  <AuthProvider>
    <Outlet />
  </AuthProvider>
);

const AdminApp = () => (
  <ProtectedRoute>
    <SettingsProvider>
      <ApplicationProvider>
        <Admin />
      </ApplicationProvider>
    </SettingsProvider>
  </ProtectedRoute>
);

const PrincipalApp = () => (
  <ProtectedRoute>
    <ApplicationProvider>
      <Principal />
    </ApplicationProvider>
  </ProtectedRoute>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<PublicApp />} />
            <Route path="/status" element={<SettingsProvider><StatusLookup /></SettingsProvider>} />
            <Route path="/register" element={<Registration />} />
            <Route path="/registration/lookup" element={<RegistrationLookup />} />
            <Route element={<AdminAuthLayout />}>
              <Route path="/admin/login" element={<AdminLogin />} />
              <Route path="/admin" element={<AdminApp />} />
              <Route path="/principal" element={<PrincipalApp />} />
              <Route path="/clerk/login" element={<ClerkLogin />} />
              <Route path="/clerk" element={<ClerkRoute><ClerkDashboard /></ClerkRoute>} />
              <Route path="/ces/login" element={<CesLogin />} />
              <Route path="/ces" element={<CesRoute><CesDashboard /></CesRoute>} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
