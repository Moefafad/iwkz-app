import type { LucideIcon } from 'lucide-react-native';
import { Pressable } from 'react-native';

import { useAppTheme } from './Card';

export type IconButtonProps = {
  icon: LucideIcon;
  accessibilityLabel: string;
  onPress: () => void;
  color?: string;
  testID?: string;
};

export function IconButton({ icon: Icon, accessibilityLabel, onPress, color, testID }: IconButtonProps) {
  const { tokens } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      android_ripple={{ color: tokens.border }}
      style={{
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tokens.border,
        backgroundColor: tokens.surface,
        overflow: 'hidden',
      }}
    >
      <Icon size={20} color={color ?? tokens.textPrimary} strokeWidth={1.75} />
    </Pressable>
  );
}
