import { useEffect, useState } from "react";
import { Keyboard, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";

/** Height of the floating bar at the bottom of the main screens. */
export const TAB_BAR_HEIGHT = 68;

/**
 * The browser build has no status bar or home indicator. To see a screen as an
 * iPhone lays it out, open it once with `?insets=<top>,<bottom>` in the address
 * (59,34 for an iPhone 16 or 17; 20,0 for an iPhone SE). It is remembered for
 * the browser tab. Never used on a phone.
 */
function readTestInsets(): EdgeInsets | undefined {
  if (Platform.OS !== "web" || typeof window === "undefined") return undefined;
  try {
    const asked = /[?&]insets=(\d+),(\d+)/.exec(window.location.search);
    if (asked) window.sessionStorage.setItem("fintrack.insets", `${asked[1]},${asked[2]}`);
    const kept = /^(\d+),(\d+)$/.exec(window.sessionStorage.getItem("fintrack.insets") ?? "");
    return kept ? { top: Number(kept[1]), bottom: Number(kept[2]), left: 0, right: 0 } : undefined;
  } catch {
    return undefined;
  }
}
const TEST_INSETS = readTestInsets();

/**
 * Everything a screen needs to know about the phone it is on: the parts of
 * the screen that are not ours (the status bar and Dynamic Island at the top,
 * the home indicator at the bottom), and how much room there is.
 *
 * Every screen takes its edges from here instead of from `SafeAreaView`, so
 * there is one answer in the whole app, also inside pop-ups, and the browser
 * build can try an iPhone's edges (see `readTestInsets`).
 */
export function useLayout() {
  const measured = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const insets = TEST_INSETS ?? measured;
  // An iPhone SE or mini: less width for big type, less height for stacked controls.
  const compact = width < 380 || height < 720;
  // The bar floats a little above the home indicator, or above the edge on a phone without one.
  const tabBarBottom = Math.max(insets.bottom - 8, 12);
  return {
    insets,
    width,
    height,
    compact,
    /** Space between the screen's side and its content. */
    gutter: width >= 420 ? 20 : 16,
    tabBarBottom,
    /** Room to leave at the end of a main screen so nothing ends up under the floating bar. */
    tabSpace: tabBarBottom + TAB_BAR_HEIGHT + 24,
    /** Room to leave at the end of any other screen, clear of the home indicator. */
    bottomSpace: insets.bottom + 28,
  };
}

/** Whether the keyboard is up (it covers the floating bar, so what sat above the bar can move down). */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setVisible(true));
    const hidden = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setVisible(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return visible;
}
