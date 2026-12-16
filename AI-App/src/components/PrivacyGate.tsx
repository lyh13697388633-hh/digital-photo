import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Text } from "react-native-paper";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useT } from "../i18n";
import { palette } from "../theme";

const CARD_BG = "#FAF5ED";
const CARD_BORDER = "#EDE2D3";
const NOTE_COLOR = "#6B7280";

export function PrivacyGate({ onAccept }: { onAccept: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [declined, setDeclined] = useState(false);

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 28 },
      ]}
    >
      <View style={styles.head}>
        <View style={styles.mark}>
          <Ionicons name="shield-checkmark-outline" size={28} color={palette.primary} />
        </View>
        <Text style={styles.appName}>{Constants.expoConfig?.name ?? ""}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>{t("使用前请阅读隐私政策")}</Text>
        <Text style={styles.body}>
          {t("本 App 通过局域网管理你的相框。照片与设备信息只保存在你的手机和相框上，不会上传到任何服务器。")}
        </Text>
        <Text style={styles.body}>
          {t("蓝牙用于搜索并连接相框，本地网络用于向相框传输照片，两者仅在配网和传图时使用。")}
        </Text>
        <Text style={styles.foot}>{t("完整政策可在「我的 - 隐私保护政策」中查看。")}</Text>
      </View>

      <Button
        mode="contained"
        buttonColor={palette.primary}
        textColor="#FFFFFF"
        style={styles.primaryBtn}
        contentStyle={styles.btnContent}
        onPress={onAccept}
      >
        {t("同意并继续")}
      </Button>
      <Button mode="text" textColor={NOTE_COLOR} onPress={() => setDeclined(true)}>
        {t("不同意")}
      </Button>
      {declined ? (
        <Text style={styles.declined}>
          {t("不同意将无法使用本 App。你可以退出应用，之后再决定是否同意。")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.background,
    paddingHorizontal: 24,
    justifyContent: "center",
    gap: 16,
  },
  head: { alignItems: "center", gap: 10, marginBottom: 6 },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: palette.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  appName: {
    fontSize: 17,
    fontWeight: "600",
    letterSpacing: 1.5,
    color: palette.text,
  },
  card: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: "700", color: palette.text },
  body: { fontSize: 14, lineHeight: 22, color: palette.text },
  foot: { fontSize: 12.5, lineHeight: 19, color: NOTE_COLOR },
  primaryBtn: { borderRadius: 28, marginTop: 4 },
  btnContent: { height: 54 },
  declined: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    color: palette.danger,
  },
});
