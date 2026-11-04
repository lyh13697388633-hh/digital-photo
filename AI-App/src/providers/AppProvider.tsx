import React, { useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { PaperProvider } from "react-native-paper";
import { queryClient } from "../api/queryClient";
import { initLanguage } from "../i18n";
import { theme } from "../theme";
import { DeviceProvider } from "./DeviceProvider";

export function AppProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    void initLanguage();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <PaperProvider theme={theme}>
        <DeviceProvider>{children}</DeviceProvider>
      </PaperProvider>
    </QueryClientProvider>
  );
}
