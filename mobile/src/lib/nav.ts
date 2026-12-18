import { router } from "expo-router";

export type ControlPart = "bills" | "income" | "accounts" | "categories" | "savings";

/** Opens the Control tab on one of its parts, from anywhere in the app. */
export function openControl(tab: ControlPart): void {
  // `at` makes each request a new one, so asking for the same part twice still switches to it.
  router.navigate({ pathname: "/control", params: { tab, at: String(Date.now()) } });
}

/**
 * Opens Settings. It is one of the tabs' screens but has no place in the bar,
 * so it remembers which tab it was opened from and its close button goes back there.
 */
export function openSettings(from: "home" | "control"): void {
  router.navigate({ pathname: "/settings", params: { from } });
}
