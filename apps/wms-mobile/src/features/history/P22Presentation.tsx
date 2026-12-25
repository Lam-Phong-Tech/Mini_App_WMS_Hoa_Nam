import { HN_UI } from '../../theme/uiKitV3';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { HnHomeIcon, type HnHomeIconName } from '../../ui/HnHomeIcon';
import { HN_OPERATIONS } from '../../ui/hnHomeTokens';

export function P22IconTile({
  name,
  large = false,
}: {
  name: HnHomeIconName;
  large?: boolean;
}) {
  // Sessions palette is locked in UI_STANDARD; native shared tokens do not yet
  // export it. Keep the scoped port here until the parent unifies that token.
  const tone =
    name === 'tool'
      ? HN_OPERATIONS.warranty
      : name === 'scan'
      ? { ink: HN_UI.textSecondary, soft: HN_UI.canvas }
      : HN_OPERATIONS.documents;
  return (
    <View
      style={[
        styles.iconTile,
        large && styles.iconLarge,
        { backgroundColor: tone.soft },
      ]}
    >
      <HnHomeIcon
        name={name}
        size={large ? 30 : 26}
        strokeWidth={2}
        color={tone.ink}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconLarge: { width: 56, height: 56, borderRadius: 12 },
  hero: { alignItems: 'center', paddingVertical: 24, gap: 14 },
  heroTitle: {
    textAlign: 'center',
    fontSize: 22,
    lineHeight: 31,
    color: HN_UI.textPrimary,
    fontWeight: '700',
  },
});
