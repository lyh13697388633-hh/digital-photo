import React, { useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { PaperProvider } from "react-native-paper";
import { queryClient } from "../api/queryClient";
import { initTelemetry, retryPendingActivations } from "../device/telemetry";
import { initLanguage } from "../i18n";
import { initImageRotations } from "../store/imageRotation";
import { theme } from "../theme";
import { DeviceProvider } from "./DeviceProvider";

export function AppProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    void initLanguage();
    // Activation reports carry the install identity, so they wait for it to be minted.
    void initTelemetry().then(() => retryPendingActivations());
    void initImageRotations();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <PaperProvider theme={theme}>
        <DeviceProvider>{children}</DeviceProvider>
      </PaperProvider>
    </QueryClientProvider>
  );
}
