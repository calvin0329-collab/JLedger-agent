import { useColorScheme } from "react-native";

export interface ThemePalette {
  readonly isDark: boolean;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceSubtle: string;
  readonly text: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly border: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly tabBarBg: string;
  readonly tabBarInactive: string;
}

export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  bg: "#F6F7F9",
  surface: "#FFFFFF",
  surfaceSubtle: "#EEF1F5",
  text: "#111827",
  textSecondary: "#5F6B7A",
  textMuted: "#8B95A5",
  border: "#E5E9F0",
  accent: "#0F766E",
  accentSoft: "#E6F4F1",
  tabBarBg: "#FFFFFF",
  tabBarInactive: "#7A8699",
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  bg: "#0B0E11",
  surface: "#151A21",
  surfaceSubtle: "#1E252F",
  text: "#F3F5F8",
  textSecondary: "#9AA5B4",
  textMuted: "#6E7A8A",
  border: "#242C37",
  accent: "#2DD4BF",
  accentSoft: "#132E2B",
  tabBarBg: "#11161C",
  tabBarInactive: "#7C8798",
};

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  return scheme === "dark" ? DARK_THEME : LIGHT_THEME;
}
