import AsyncStorage from "@react-native-async-storage/async-storage";

const K_PRIVACY_ACCEPTED = "frame.privacyAccepted";

export async function loadPrivacyAccepted(): Promise<boolean> {
  return (await AsyncStorage.getItem(K_PRIVACY_ACCEPTED)) !== null;
}

export async function savePrivacyAccepted(): Promise<void> {
  await AsyncStorage.setItem(K_PRIVACY_ACCEPTED, String(Date.now()));
}
