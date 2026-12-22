import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { AppText, useAppTheme } from './Card';

export type BadgeProps = {
  label: string;
  icon?: LucideIcon;
  variant?: 'neutral' | 'primary';
};

export function Badge({ label, icon: Icon, variant = 'neutral' }: BadgeProps) {
  const { tokens } = useAppTheme();
  const primary = variant === 'primary';
  const color = primary ? tokens.primaryTextOnSubtle : tokens.textSecondary;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        flexShrink: 1,
        maxWidth: '100%',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: tokens.border,
        backgroundColor: primary ? tokens.primarySubtle : tokens.surfaceElevated,
      }}
    >
      {Icon ? <Icon size={16} color={color} strokeWidth={1.75} /> : null}
      <AppText font="sansSemiBold" size={12} lineHeight={16} color={color} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
    </View>
  );
}
