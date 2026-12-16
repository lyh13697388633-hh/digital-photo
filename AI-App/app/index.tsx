import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { PrivacyGate } from "../src/components/PrivacyGate";
import { useDevices } from "../src/providers/DeviceProvider";
import { loadPrivacyAccepted, savePrivacyAccepted } from "../src/store/privacy";
import { palette } from "../src/theme";

export default function Index() {
  const { devices, ready } = useDevices();
  const [accepted, setAccepted] = useState<boolean | null>(null);

  useEffect(() => {
    void loadPrivacyAccepted().then(setAccepted);
  }, []);

  if (accepted === null || !ready) {
    return (
      <View
        style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: palette.background }}
      >
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (!accepted) {
    return (
      <PrivacyGate
        onAccept={() => {
          void savePrivacyAccepted();
          setAccepted(true);
        }}
      />
    );
  }

  return <Redirect href={devices.length === 0 ? "/onboarding" : "/(tabs)"} />;
}
