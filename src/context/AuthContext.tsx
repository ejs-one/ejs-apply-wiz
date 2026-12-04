import React, { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

const RECOVERY_FLAG = "sunnydale:password-recovery";
const initialHash = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
const initialRecovery = new URLSearchParams(initialHash).get("type") === "recovery";

const readRecoveryFlag = () => {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(RECOVERY_FLAG) === "1";
  } catch {
    return false;
  }
};

const setRecoveryFlag = (on: boolean) => {
  if (typeof window === "undefined") return;
  try {
    if (on) window.sessionStorage.setItem(RECOVERY_FLAG, "1");
    else window.sessionStorage.removeItem(RECOVERY_FLAG);
  } catch {
    // sessionStorage can be unavailable (private mode); state still works for this page.
  }
};

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isClerk: boolean;
  isCes: boolean;
  loading: boolean;
  isRecovery: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  cesSignIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isClerk, setIsClerk] = useState(false);
  const [isCes, setIsCes] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isRecovery, setIsRecovery] = useState(() => initialRecovery || readRecoveryFlag());

  const fetchAdminStatus = async (userId: string) => {
    const { data, error } = await supabase.rpc("is_admin", { _user_id: userId });
    if (error) {
      console.error("Failed to check admin status:", error);
      return false;
    }
    return !!data;
  };

  const fetchClerkStatus = async (userId: string) => {
    const { data, error } = await supabase.rpc("is_clerk" as any, { _user_id: userId });
    if (error) {
      console.error("Failed to check clerk status:", error);
      return false;
    }
    return !!data;
  };

  const fetchCesStatus = async (userId: string) => {
    const { data, error } = await supabase.rpc("is_ces" as any, { _user_id: userId });
    if (error) {
      console.error("Failed to check CES status:", error);
      return false;
    }
    return !!data;
  };

  useEffect(() => {
    let mounted = true;

    if (initialRecovery) setRecoveryFlag(true);

    const syncUser = async (nextUser: User | null) => {
      if (!mounted) return;

      setLoading(true);
      setUser(nextUser);

      if (!nextUser) {
        setIsAdmin(false);
        setIsClerk(false);
        setIsCes(false);
        setIsRecovery(false);
        setRecoveryFlag(false);
        setLoading(false);
        return;
      }

      const adminStatus = await fetchAdminStatus(nextUser.id);
      const clerkStatus = await fetchClerkStatus(nextUser.id);
      const cesStatus = await fetchCesStatus(nextUser.id);
      if (!mounted) return;

      setIsAdmin(adminStatus);
      setIsClerk(clerkStatus);
      setIsCes(cesStatus);
      setLoading(false);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryFlag(true);
        setIsRecovery(true);
        setLoading(false);
        setUser(session?.user ?? null);
        return;
      }
      if (event === "INITIAL_SESSION") return;
      if (event === "SIGNED_IN" && isRecovery) {
        // stay in recovery mode until password updated
      }
      void syncUser(session?.user ?? null);
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      void syncUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();

    const { data: whitelisted, error: wlError } = await supabase.rpc("check_admin_whitelist", {
      _email: normalizedEmail,
    });

    if (wlError || !whitelisted) {
      return { error: "This email is not authorized for admin access." };
    }

    const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    if (error) {
      if (error.message.includes("Invalid login")) {
        return { error: "Invalid email or password." };
      }
      return { error: error.message };
    }
    return { error: null };
  };

  const signUp = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();

    const { data: whitelisted, error: wlError } = await supabase.rpc("check_admin_whitelist", {
      _email: normalizedEmail,
    });

    if (wlError || !whitelisted) {
      return { error: "This email is not authorized for admin access." };
    }

    // Confirmations must come back to this app's admin login, not the project
    // Site URL — parents' portal sign-ups claim Site URL for themselves.
    const { error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: { emailRedirectTo: `${window.location.origin}/admin/login` },
    });
    if (error) return { error: error.message };
    return { error: null };
  };

  const cesSignIn = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();

    const { data: whitelisted, error: wlError } = await supabase.rpc("check_ces_account" as any, {
      _email: normalizedEmail,
    });

    if (wlError || !whitelisted) {
      return { error: "This email does not have a CES referral account." };
    }

    const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    if (error) {
      if (error.message.includes("Invalid login")) {
        return { error: "Invalid email or password." };
      }
      return { error: error.message };
    }
    return { error: null };
  };

  const resetPassword = async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const { data: whitelisted, error: wlError } = await supabase.rpc("check_admin_whitelist", {
      _email: normalizedEmail,
    });
    if (wlError || !whitelisted) {
      return { error: "This email is not authorized for admin access." };
    }
    const redirectTo = `${window.location.origin}/admin/login`;
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return { error: error.message };
    }
    setRecoveryFlag(false);
    setIsRecovery(false);
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setIsAdmin(false);
    setIsClerk(false);
    setIsCes(false);
    setRecoveryFlag(false);
    setIsRecovery(false);
    setLoading(false);
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin, isClerk, isCes, loading, isRecovery, signIn, cesSignIn, signUp, resetPassword, updatePassword, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
