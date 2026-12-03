import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { HN_UI } from '../../../theme/uiKitV3';
import { subscribeSession } from '../../../auth/session';
import { pushContent } from './pushPolicy';
import type { PushContent } from './types';
interface Notice { open(): void; token: object; content: PushContent }
const listeners = new Set<(notice: Notice, update: boolean) => void>();
export function publishForegroundNotification(open: () => void, content = pushContent()) {
  const token = {};
  listeners.forEach(f => f({ open, token, content }, false));
  // A slow GET can update its queued banner but cannot resurrect a dismissed one.
  return (next: PushContent) => listeners.forEach(f => f({ open, token, content: next }, true));
}
export function ForegroundNotification() {
  const [queue, setQueue] = useState<Notice[]>([]);
  const notice = queue[0] ?? null;
  useEffect(() => {
    // Android displays foreground delivery through its native notification channel.
    if (Platform.OS === 'android') return;
    const receive = (next: Notice, update: boolean) =>
      setQueue(current => update
        ? current.map(item => item.token === next.token ? next : item)
        : [...current, next]);
    listeners.add(receive);
    const stop = subscribeSession(() => setQueue([]));
    return () => {
      listeners.delete(receive);
      stop();
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const token = notice.token;
    const timer = setTimeout(() => setQueue(current => current[0]?.token === token ? current.slice(1) : current), 10000);
    return () => clearTimeout(timer);
  }, [notice?.token]);
  if (Platform.OS === 'android' || !notice) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        top: 48,
        left: 16,
        right: 16,
        zIndex: 1000,
        backgroundColor: HN_UI.surface,
        borderColor: HN_UI.border,
        borderWidth: 1,
        borderRadius: 12,
        padding: 16,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontWeight: '700', color: HN_UI.textPrimary }}>{notice.content.title}</Text>
        {queue.length > 1 ? (
          <View
            style={{
              backgroundColor: HN_UI.selected,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: HN_UI.primary }}>
              {`1/${queue.length} trong ngăn xếp`}
            </Text>
          </View>
        ) : null}
      </View>
      <Text>{notice.content.body}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xem thông báo mới"
          onPress={() => {
            setQueue(current => current[0]?.token === notice.token ? current.slice(1) : current);
            notice.open();
          }}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ color: HN_UI.primary, fontWeight: '600' }}>Xem thông báo</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          {queue.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng tất cả thông báo"
              onPress={() => setQueue([])}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={{ color: HN_UI.textMuted }}>Đóng tất cả</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng thông báo mới"
            onPress={() => setQueue(current => current[0]?.token === notice.token ? current.slice(1) : current)}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text>Đóng</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
