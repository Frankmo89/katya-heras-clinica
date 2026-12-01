"use client";

import { LanguageProvider } from "@/context/LanguageContext";
import { ClinicSettingsProvider } from "@/context/ClinicSettingsContext";
import type { PublicSettings } from "@/lib/publicSettings";
import type { ReactNode } from "react";

export function ClientProviders({
  publicSettings,
  children,
}: {
  publicSettings: PublicSettings;
  children: ReactNode;
}) {
  return (
    <ClinicSettingsProvider value={publicSettings}>
      <LanguageProvider>{children}</LanguageProvider>
    </ClinicSettingsProvider>
  );
}
