import { useEffect, useRef, useState, useCallback } from "react";

const IDLE_MS = 5 * 60 * 1000; // 5 minutes
const WARNING_MS = 60 * 1000; // 60 seconds

export function useInactivityTimeout(signOut: () => Promise<void>, enabled: boolean) {
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(WARNING_MS / 1000);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const signedOut = useRef(false);

  const clearAll = useCallback(() => {
    if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null; }
    if (warningTimer.current) { clearTimeout(warningTimer.current); warningTimer.current = null; }
    if (countdownRef.current) { clearInterval(countdownRef.current); countdownRef.current = null; }
  }, []);

  const handleLogout = useCallback(async () => {
    if (signedOut.current) return;
    signedOut.current = true;
    clearAll();
    setShowWarning(false);
    await signOut();
    window.location.href = "/admin/login";
  }, [signOut, clearAll]);

  const startWarning = useCallback(() => {
    setShowWarning(true);
    setSecondsLeft(WARNING_MS / 1000);

    countdownRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (countdownRef.current) clearInterval(countdownRef.current);
          handleLogout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [handleLogout]);

  const resetTimer = useCallback(() => {
    if (signedOut.current) return;
    clearAll();
    setShowWarning(false);
    setSecondsLeft(WARNING_MS / 1000);
    idleTimer.current = setTimeout(() => {
      startWarning();
    }, IDLE_MS);
  }, [clearAll, startWarning]);

  useEffect(() => {
    if (!enabled) return;

    signedOut.current = false;
    resetTimer();

    const events = ["mousedown", "keydown", "touchstart", "scroll"];
    const handler = () => resetTimer();
    events.forEach((e) => document.addEventListener(e, handler, { passive: true }));

    return () => {
      clearAll();
      events.forEach((e) => document.removeEventListener(e, handler));
    };
  }, [enabled, resetTimer, clearAll]);

  const stayLoggedIn = useCallback(() => {
    resetTimer();
  }, [resetTimer]);

  return { showWarning, secondsLeft, stayLoggedIn };
}
