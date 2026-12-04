import { Navigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Loader2 } from "lucide-react";

const CesRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, isCes, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/ces/login" replace />;
  }

  if (!isCes && !user) {
    return <Navigate to="/ces/login" replace />;
  }

  if (!isCes) {
    return (
      <div className="min-h-screen flex items-center justify-center text-center p-4">
        <div>
          <h1 className="text-2xl font-bold mb-2">Access Denied</h1>
          <p className="text-muted-foreground">
            Your account is not authorized for CES referral access. Please contact the school office.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default CesRoute;