import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Small key-value store for the sign-in token. On a phone it uses the
 * system's encrypted storage; in a browser (used only for development) it
 * falls back to localStorage.
 */
export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage unavailable: the user just has to sign in again next time.
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing to remove.
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
