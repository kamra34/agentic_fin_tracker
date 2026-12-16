import { Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";

/**
 * Face ID (or Touch ID) through the phone's own prompt. The browser build has
 * no such thing; there a test can provide `globalThis.__testBiometrics` to
 * stand in for it.
 */

type TestBiometrics = { available: boolean; authenticate: () => Promise<boolean> };

function testBiometrics(): TestBiometrics | null {
  if (Platform.OS !== "web") return null;
  return (globalThis as { __testBiometrics?: TestBiometrics }).__testBiometrics ?? null;
}

export type Biometrics = {
  /** The phone has Face ID or Touch ID and it is set up. */
  available: boolean;
  /** What the phone calls it. */
  name: "Face ID" | "Touch ID";
};

export async function readBiometrics(): Promise<Biometrics> {
  const test = testBiometrics();
  if (test) return { available: test.available, name: "Face ID" };
  if (Platform.OS === "web") return { available: false, name: "Face ID" };
  try {
    const [hardware, enrolled, kinds] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const face = kinds.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const finger = kinds.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
    return { available: hardware && enrolled, name: !face && finger ? "Touch ID" : "Face ID" };
  } catch {
    return { available: false, name: "Face ID" };
  }
}

/** Show the Face ID prompt. After failed attempts the phone offers its passcode instead. */
export async function authenticate(): Promise<boolean> {
  const test = testBiometrics();
  if (test) return test.authenticate();
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock FinTrack",
      cancelLabel: "Cancel",
    });
    return result.success;
  } catch {
    return false;
  }
}
