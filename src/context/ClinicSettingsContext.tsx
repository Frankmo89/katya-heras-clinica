"use client";

// ClinicSettingsContext — shares the site-wide settings (contact details,
// weekly hours, shop and booking rules) with every client component. The
// root layout loads them on the server (src/lib/publicSettings.ts) and
// passes them in, so they are in the HTML from the first paint and the
// browser never loads the Supabase client just for this.

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import {
  type ClinicSettings,
  CLINIC_SETTINGS_DEFAULTS,
} from "@/lib/clinicSettings";
import {
  type ShopSettings,
  SHOP_SETTINGS_DEFAULTS,
} from "@/lib/shopSettings";
import {
  type BookingSettings,
  BOOKING_SETTINGS_DEFAULTS,
} from "@/lib/bookingSettings";
import type { DaySchedule, PublicSettings } from "@/lib/publicSettings";

export type { ClinicSettings };
export { CLINIC_SETTINGS_DEFAULTS };
export type { ShopSettings };
export { SHOP_SETTINGS_DEFAULTS };
export type { BookingSettings };
export { BOOKING_SETTINGS_DEFAULTS };
export type { DaySchedule };

const ClinicSettingsContext = createContext<PublicSettings>({
  settings: CLINIC_SETTINGS_DEFAULTS,
  weeklySchedule: [],
  shopSettings: SHOP_SETTINGS_DEFAULTS,
  bookingSettings: BOOKING_SETTINGS_DEFAULTS,
});

export function ClinicSettingsProvider({
  value,
  children,
}: {
  value: PublicSettings;
  children: ReactNode;
}) {
  return (
    <ClinicSettingsContext.Provider value={value}>
      {children}
    </ClinicSettingsContext.Provider>
  );
}

export function useClinicSettings(): PublicSettings {
  return useContext(ClinicSettingsContext);
}
