import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { SCHOOL } from "@/lib/school.config";

export interface SchoolSettings {
  applicationDeadline: Date;
  reapplicationDeadline: Date;
  lateApplicationDeadline: Date;
  newApplicationsEnabled: boolean;
  reapplicationsEnabled: boolean;
  lateApplicationsEnabled: boolean;
  schoolFees: string;
  hostelFees: string;
  principalName: string;
  schoolPhone: string;
  /** Stored-settings schema version; bumped so browsers pick up changed defaults. */
  settingsVersion?: number;
}

interface SettingsContextType {
  settings: SchoolSettings;
  updateSettings: (updates: Partial<SchoolSettings>) => void;
  /** New-application intake closed (deadline passed or manually disabled). */
  isNewClosed: boolean;
  /** Re-application intake closed. */
  isReappClosed: boolean;
  /** Late-application intake closed. */
  isLateClosed: boolean;
  /** Legacy alias — true when new-applications are closed. */
  isDeadlinePassed: boolean;
}

const defaultSettings: SchoolSettings = {
  applicationDeadline: new Date(2026, 7, 1, 1, 0, 0), // 1 August 2026, 01:00
  reapplicationDeadline: new Date(2026, 11, 12, 23, 59), // 12 December 2026, 23:59 (submissions accepted through the 12th)
  lateApplicationDeadline: new Date(2026, 8, 6), // 6 September 2026
  newApplicationsEnabled: true,
  reapplicationsEnabled: true,
  lateApplicationsEnabled: true,
  schoolFees: SCHOOL.schoolFees,
  hostelFees: SCHOOL.hostelFees,
  principalName: SCHOOL.principalName,
  schoolPhone: SCHOOL.phone,
  settingsVersion: 2,
};

/**
 * Bumped when a default deadline changes. Settings are cached in each
 * visitor's localStorage, so without this browsers that already visited
 * would keep the previous re-application deadline forever.
 */
const CURRENT_SETTINGS_VERSION = defaultSettings.settingsVersion ?? 1;

const STORAGE_KEY = "sunnydale.settings.v5";

function loadStoredSettings(): SchoolSettings {
  if (typeof window === "undefined") return defaultSettings;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings;
    const parsed = JSON.parse(raw);
    const storedVersion = typeof parsed.settingsVersion === "number" ? parsed.settingsVersion : 1;
    const merged: SchoolSettings = {
      ...defaultSettings,
      ...parsed,
      applicationDeadline: parsed.applicationDeadline ? new Date(parsed.applicationDeadline) : defaultSettings.applicationDeadline,
      reapplicationDeadline: parsed.reapplicationDeadline ? new Date(parsed.reapplicationDeadline) : defaultSettings.reapplicationDeadline,
      lateApplicationDeadline: parsed.lateApplicationDeadline ? new Date(parsed.lateApplicationDeadline) : defaultSettings.lateApplicationDeadline,
    };
    // Settings saved before the re-application deadline changed carry the old
    // date; re-apply the current default so the extension reaches them.
    if (storedVersion < CURRENT_SETTINGS_VERSION) {
      merged.reapplicationDeadline = defaultSettings.reapplicationDeadline;
    }
    merged.settingsVersion = CURRENT_SETTINGS_VERSION;
    return merged;
  } catch {
    return defaultSettings;
  }
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export const useSettings = () => {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
};

export const SettingsProvider = ({ children }: { children: React.ReactNode }) => {
  const [settings, setSettings] = useState<SchoolSettings>(() => loadStoredSettings());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch { /* ignore quota errors */ }
  }, [settings]);

  const updateSettings = useCallback((updates: Partial<SchoolSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  }, []);

  const now = new Date();
  const isNewClosed = !settings.newApplicationsEnabled || now > settings.applicationDeadline;
  const isReappClosed = !settings.reapplicationsEnabled || now > settings.reapplicationDeadline;
  const isLateClosed = !settings.lateApplicationsEnabled || now > settings.lateApplicationDeadline;

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, isNewClosed, isReappClosed, isLateClosed, isDeadlinePassed: isNewClosed }}>
      {children}
    </SettingsContext.Provider>
  );
};
