import Constants from "expo-constants";
import * as Updates from "expo-updates";

/**
 * The app's own update counter, shown in Settings so it is clear exactly
 * which version is on the phone.
 *
 * RAISE THIS BY ONE in every change that ships to phones, whether it goes out
 * as an over-the-air update or inside a new build. See "Shipping" in AGENTS.md.
 */
export const APP_UPDATE = 10;

/** "1.0.0 (4) · update 1": app version, the installed build's number, and the update counter. */
export function versionLabel(): string {
  // The runtime version equals the app version the installed build was made with.
  // (An empty string in the browser build, hence || rather than ??.)
  const version = Updates.runtimeVersion || Constants.expoConfig?.version || "?";
  // The build number of the binary on this phone; absent in a browser.
  const build = Constants.platform?.ios?.buildNumber || null;
  return `${version}${build ? ` (${build})` : ""} · update ${APP_UPDATE}`;
}
