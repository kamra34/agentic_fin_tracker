import { Alert } from "react-native";

export type ConfirmRequest = { title: string; text: string; actionLabel: string; resolve: (ok: boolean) => void };

/** The pop-up that shows these questions (`ConfirmHost` in the root layout). */
let host: ((request: ConfirmRequest) => void) | null = null;

export function setConfirmHost(next: ((request: ConfirmRequest) => void) | null): void {
  host = next;
}

/**
 * Ask before something that cannot be undone. Resolves true when the user goes
 * ahead, false when they cancel or tap outside the question.
 */
export function confirmDestructive(title: string, text: string, actionLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (host) {
      host({ title, text, actionLabel, resolve });
      return;
    }
    // No host mounted (should not happen): the system's own dialog.
    Alert.alert(
      title,
      text,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: actionLabel, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
