import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export function Field(props: TextInputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      selectionColor={theme.primary}
      cursorColor={theme.primary}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[
        styles.input,
        {
          color: theme.text,
          backgroundColor: theme.backgroundElement,
          borderColor: focused ? theme.primary : 'transparent',
        },
        props.style,
      ]}
    />
  );
}

export function Button({
  title,
  onPress,
  busy,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  /** primary: magenta fill · secondary: purple fill · outline: brand border · ghost: text only */
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
}) {
  const theme = useTheme();
  const filled = variant === 'primary' || variant === 'secondary';
  const fill = variant === 'primary' ? theme.primary : variant === 'secondary' ? theme.secondary : 'transparent';
  const textColor =
    variant === 'primary' ? theme.onPrimary : variant === 'secondary' ? theme.onSecondary : variant === 'outline' ? theme.accent : theme.secondary;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill },
        variant === 'outline' && { borderWidth: 1.5, borderColor: theme.primary },
        filled && styles.shadow,
        { opacity: busy ? 0.7 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}>
      {busy ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <ThemedText type="smallBold" style={{ color: textColor, fontSize: 15 }}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, borderWidth: 1.5 },
  button: { borderRadius: 14, paddingVertical: 15, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  shadow: {
    shadowColor: '#31005B',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
});
