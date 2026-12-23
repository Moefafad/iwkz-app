import { Check, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { AppText, useAppTheme } from './Card';

export type ActionButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary';
  /** When defined the button behaves as a radio chip. */
  selected?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  /** Outline with `iconMuted` where the border must reach 3:1 contrast. */
  strongBorder?: boolean;
  testID?: string;
};

export function ActionButton({
  label,
  onPress,
  variant = 'secondary',
  selected,
  disabled = false,
  icon,
  strongBorder = false,
  testID,
}: ActionButtonProps) {
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);
  const isChip = selected !== undefined;
  const filled = selected === true || (!isChip && variant === 'primary');

  let background = filled ? tokens.primary : tokens.surface;
  if (pressed) background = filled ? tokens.primaryPressed : tokens.surfaceElevated;
  let color = filled ? tokens.onPrimary : tokens.textPrimary;
  if (disabled) {
    background = tokens.disabledBg;
    color = tokens.disabledText;
  }
  const Icon = selected ? Check : icon;

  return (
    <Pressable
      accessibilityRole={isChip ? 'radio' : 'button'}
      accessibilityState={isChip ? { checked: selected, disabled } : { disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID={testID}
      style={{
        minHeight: 48,
        minWidth: 48,
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: filled && !disabled ? background : strongBorder ? tokens.iconMuted : tokens.border,
        backgroundColor: background,
      }}
    >
      {Icon ? <Icon size={16} color={color} strokeWidth={1.75} /> : null}
      <AppText font="sansSemiBold" color={color} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </AppText>
    </Pressable>
  );
}
