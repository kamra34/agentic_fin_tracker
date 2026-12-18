import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/Icon";
import { Popup, PopupTitle } from "@/components/Sheet";
import { Divider } from "@/components/ui";
import { useTheme, type Theme } from "@/lib/theme";

/** The parts a form in a pop-up is made of: a labelled field, an amount, and a choice from a list. */

export function Label({ theme, children }: { theme: Theme; children: ReactNode }) {
  return <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "600", marginBottom: 6, marginTop: 14 }}>{children}</Text>;
}

export function TextField({ label, value, onChange, placeholder, maxLength = 100, autoFocus = false }: { label: string; value: string; onChange: (text: string) => void; placeholder?: string; maxLength?: number; autoFocus?: boolean }) {
  const theme = useTheme();
  return (
    <View>
      <Label theme={theme}>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.text3}
        accessibilityLabel={label}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="done"
        style={[styles.box, styles.text, { backgroundColor: theme.surface2, borderColor: theme.border, color: theme.text }]}
      />
    </View>
  );
}

export function AmountField({ label, value, onChange, symbol }: { label: string; value: string; onChange: (text: string) => void; symbol: string }) {
  const theme = useTheme();
  return (
    <View>
      <Label theme={theme}>{label}</Label>
      <View style={[styles.box, styles.row, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="0"
          placeholderTextColor={theme.text3}
          keyboardType="decimal-pad"
          accessibilityLabel={`${label} in ${symbol}`}
          maxLength={14}
          style={[styles.amount, { color: theme.text }]}
        />
        <Text style={{ color: theme.text2, fontSize: 16, fontWeight: "500" }}>{symbol}</Text>
      </View>
    </View>
  );
}

export type Option<T> = { value: T; label: string; detail?: string };

/**
 * A choice from a list. It shows what is chosen on one line; tapping it opens
 * the list in a pop-up of its own, on top of the form.
 */
export function Select<T extends string | number | null>({ label, value, options, onChange, title }: { label: string; value: T; options: Option<T>[]; onChange: (next: T) => void; title?: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value);
  return (
    <View>
      <Label theme={theme}>{label}</Label>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen?.label ?? "not set"}. Change`}
        style={({ pressed }) => [styles.box, styles.row, { backgroundColor: theme.surface2, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16 }}>
            {chosen?.label ?? "Not set"}
          </Text>
        </View>
        <Icon name="down" size={18} color={theme.text2} />
      </Pressable>
      <Popup visible={open} onClose={() => setOpen(false)}>
        <PopupTitle theme={theme}>{title ?? label}</PopupTitle>
        <View accessibilityRole="radiogroup">
          {options.map((option, index) => {
            const on = option.value === value;
            return (
              <View key={String(option.value)}>
                {index ? <Divider /> : null}
                <Pressable
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  accessibilityRole="radio"
                  aria-checked={on}
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={option.detail ? `${option.label}, ${option.detail}` : option.label}
                  style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: on ? "600" : "400" }}>
                      {option.label}
                    </Text>
                    {option.detail ? (
                      <Text numberOfLines={1} style={{ color: theme.text2, fontSize: 13 }}>
                        {option.detail}
                      </Text>
                    ) : null}
                  </View>
                  {on ? <Icon name="check" size={20} color={theme.accentText} strokeWidth={2.4} /> : null}
                </Pressable>
              </View>
            );
          })}
        </View>
      </Popup>
    </View>
  );
}

/** The quiet red line at the foot of a form that removes the thing being changed. */
export function RemoveLink({ label, onPress, busy = false }: { label: string; onPress: () => void; busy?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={({ pressed }) => [styles.remove, { opacity: busy ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Icon name="trash" size={17} color={theme.down} />
      <Text style={{ color: theme.down, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 50, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14 },
  text: { fontSize: 16, paddingVertical: 0, height: 50 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  amount: { flex: 1, minWidth: 0, fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"], paddingVertical: 0, height: 50 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  remove: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "center", marginTop: 20, paddingVertical: 6 },
});
