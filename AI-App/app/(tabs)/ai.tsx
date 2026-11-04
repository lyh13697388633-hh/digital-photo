import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Button, Dialog, Portal, Text } from "react-native-paper";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useT } from "../../src/i18n";
import { palette } from "../../src/theme";

const STYLES = ["真实摄影", "温馨插画", "水彩"] as const;

const WORKS = [
  { title: "晨雾山谷", img: require("../../assets/ai-work-mist.png") },
  { title: "海边黄昏", img: require("../../assets/ai-work-dusk.png") },
] as const;

const CARD_BG = "#FBF8F2";
const CARD_BORDER = "#EFE8DC";
const CHIP_BG = "#FAF7F1";
const CHIP_BORDER = "#E9E2D6";
const PLACEHOLDER = "#B8B0A6";

export default function AiCreative() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState<(typeof STYLES)[number]>(STYLES[0]);
  const [cloudNotice, setCloudNotice] = useState(false);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + 20,
        paddingBottom: 112,
        paddingHorizontal: 20,
      }}
    >
      <Text style={styles.title}>{t("AI 创意")}</Text>
      <Text style={styles.subtitle}>{t("用一句话，生成新的画面")}</Text>

      <View style={styles.card}>
        <TextInput
          value={prompt}
          onChangeText={setPrompt}
          multiline
          placeholder={`${t("描述你想要的画面")}，\n${t("例如：清晨的湖面，薄雾和暖阳")}`}
          placeholderTextColor={PLACEHOLDER}
          style={styles.input}
        />

        <View style={styles.refChip}>
          <Image source={require("../../assets/ai-work-mist.png")} style={styles.refImage} />
          <Text style={styles.refLabel}>{t("参考图")}</Text>
        </View>

        <View style={styles.styleRow}>
          {STYLES.map((s) => {
            const active = style === s;
            return (
              <Pressable
                key={s}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setStyle(s)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(s)}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.generate} onPress={() => setCloudNotice(true)}>
          <Ionicons name="sparkles" size={20} color="#FFFFFF" />
          <Text style={styles.generateText}>{t("生成图片")}</Text>
        </Pressable>
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>{t("最近生成")}</Text>
        <Text style={styles.sectionLink}>{t("查看全部")}</Text>
      </View>

      <View style={styles.grid}>
        {WORKS.map((w) => (
          <View key={w.title} style={styles.gridItem}>
            <Image source={w.img} style={styles.workImage} />
            <Text style={styles.workTitle}>{t(w.title)}</Text>
          </View>
        ))}
      </View>

      <Portal>
        <Dialog visible={cloudNotice} onDismiss={() => setCloudNotice(false)}>
          <Dialog.Title>{t("生成服务未接入")}</Dialog.Title>
          <Dialog.Content>
            <Text style={styles.dialogText}>
              {t("云端生成服务尚未接入，本期仅预览界面；接入后可生成图片、保存入相册并推送到相框播放。")}
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setCloudNotice(false)}>{t("知道了")}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  title: { color: palette.text, fontSize: 34, fontWeight: "800" },
  subtitle: { color: palette.textSecondary, fontSize: 15, marginTop: 6, marginBottom: 20 },
  card: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 24,
    padding: 20,
  },
  input: {
    minHeight: 96,
    fontSize: 16,
    color: palette.text,
    textAlignVertical: "top",
    padding: 0,
  },
  refChip: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 6,
    alignItems: "center",
    marginTop: 4,
  },
  refImage: { width: 76, height: 64, borderRadius: 10 },
  refLabel: { color: palette.textSecondary, fontSize: 11, marginTop: 4 },
  styleRow: { flexDirection: "row", gap: 12, marginTop: 16 },
  chip: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    backgroundColor: CHIP_BG,
    borderWidth: 1,
    borderColor: CHIP_BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: "#FDF7EF", borderColor: palette.accent, borderWidth: 1.5 },
  chipText: { color: "#8A8578", fontSize: 15 },
  chipTextActive: { color: palette.accent, fontWeight: "600" },
  generate: {
    marginTop: 18,
    height: 58,
    borderRadius: 29,
    backgroundColor: palette.accent,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  generateText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 28,
    marginBottom: 14,
  },
  sectionTitle: { color: palette.text, fontSize: 18, fontWeight: "800" },
  sectionLink: { color: palette.textSecondary, fontSize: 14 },
  grid: { flexDirection: "row", gap: 16 },
  gridItem: { flex: 1 },
  workImage: { width: "100%", height: 152, borderRadius: 14, resizeMode: "cover" },
  workTitle: { color: palette.text, fontSize: 16, marginTop: 10 },
  dialogText: { color: palette.text, fontSize: 14, lineHeight: 22 },
});
