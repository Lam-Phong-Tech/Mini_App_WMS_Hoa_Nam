import React from 'react';
import { View, StyleSheet } from 'react-native';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  hiddenLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
});

/** Keep the exact caller/controller/scroll mounted during a child handoff. */
export function OwnerHandoffHost({
  owner,
  handoff,
  keepLayoutWhileHidden = false,
}: {
  owner: React.ReactNode;
  handoff?: React.ReactNode;
  /** Read-only screens retain native geometry through asynchronous child mounts. */
  keepLayoutWhileHidden?: boolean;
}) {
  const hidden = !!handoff;
  return (
    <View testID="owner-handoff-host" collapsable={false} style={styles.fill}>
      <View
        key="owner"
        testID="retained-owner"
        collapsable={false}
        removeClippedSubviews={false}
        style={[styles.fill, hidden && (keepLayoutWhileHidden ? styles.hiddenLayer : styles.hidden)]}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        pointerEvents={hidden ? 'none' : 'auto'}
      >
        {owner}
      </View>
      <View
        key="handoff"
        testID="owner-handoff-child"
        collapsable={false}
        removeClippedSubviews={false}
        style={[styles.fill, !hidden && styles.hiddenLayer]}
        accessibilityElementsHidden={!hidden}
        importantForAccessibility={!hidden ? 'no-hide-descendants' : 'auto'}
        pointerEvents={hidden ? 'auto' : 'none'}
      >
        {handoff}
      </View>
    </View>
  );
}
