import { useColorScheme } from "react-native";
import { usePrefs } from "./prefs";

/**
 * FinTrack's colours, the same values as the website (frontend/src/styles/tokens.css).
 * Dark is the home appearance; light follows the phone unless Settings says otherwise.
 */
const dark = {
  dark: true,
  background: "#0b0c0e",
  surface: "#15171a",
  surface2: "#1c1f23",
  surface3: "#262a2f",
  scrim: "rgba(4,5,6,0.7)",
  border: "rgba(255,255,255,0.08)",
  borderStrong: "rgba(255,255,255,0.16)",
  grid: "#2a2d31",
  text: "#f1f2f3",
  text2: "#a4a9af",
  text3: "#70767d",
  accent: "#2fd6a7",
  accentInk: "#04221a",
  accentSoft: "rgba(47,214,167,0.13)",
  accentText: "#45dcb1",
  up: "#53c556",
  down: "#f07f80",
  warning: "#fbb315",
  critical: "#dc3c3d",
  criticalInk: "#ffffff",
  warningSoft: "rgba(251,179,21,0.14)",
  criticalSoft: "rgba(220,60,61,0.16)",
  /** Chart series in fixed order: 1 is income, 2 is spending. */
  series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  seriesOther: "#5b6067",
};

const light: typeof dark = {
  dark: false,
  background: "#f5f5f2",
  surface: "#ffffff",
  surface2: "#f3f3f0",
  surface3: "#e9e9e5",
  scrim: "rgba(20,22,24,0.45)",
  border: "rgba(11,11,11,0.09)",
  borderStrong: "rgba(11,11,11,0.18)",
  grid: "#e9e9e6",
  text: "#16181a",
  text2: "#5a5f66",
  text3: "#8b9097",
  accent: "#0c8f6d",
  accentInk: "#ffffff",
  accentSoft: "rgba(12,143,109,0.1)",
  accentText: "#0a7a5d",
  up: "#006c10",
  down: "#c62f30",
  warning: "#fbb315",
  critical: "#dc3c3d",
  criticalInk: "#ffffff",
  warningSoft: "rgba(251,179,21,0.2)",
  criticalSoft: "rgba(220,60,61,0.1)",
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  seriesOther: "#b4b8bd",
};

export type Theme = typeof dark;

export function useTheme(): Theme {
  const system = useColorScheme();
  const { appearance } = usePrefs();
  const scheme = appearance === "system" ? system : appearance;
  return scheme === "light" ? light : dark;
}
