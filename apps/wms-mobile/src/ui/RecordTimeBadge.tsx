import { RECORD_TIME_BADGE_PAINTS } from '../theme/reference/presenterPaints';
import React from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { ScannerNativeText as Text } from './ScannerNativeText';

export interface RecordTimeBadgeProps {
  /**
   * Nội dung suffix giờ phút giây, ví dụ `#112233` hoặc `#102602`.
   * Tự động thêm `#` ở đầu nếu chưa có.
   */
  suffix: string;
  scale?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Khung hiển thị 6 số cuối (giờ phút giây theo giờ Việt Nam) chuẩn UI Kit:
 * - Màu nền: Xanh đậm #00597E
 * - Bo góc mềm: borderRadius 4px kèm hiệu ứng đổ bóng nhẹ shadow/elevation
 * - Kích thước & đệm: paddingHorizontal 6px, paddingVertical 2px, ôm vừa khít mã 6 số
 * - Chữ: Màu trắng #FFFFFF, đậm (fontWeight: 700)
 */
export function RecordTimeBadge({
  suffix,
  scale = 1,
  style,
  textStyle,
}: RecordTimeBadgeProps): React.ReactElement | null {
  const clean = (suffix || '').trim();
  if (!clean) return null;

  const displaySuffix = clean.startsWith('#') ? clean : `#${clean}`;
  const p = (n: number) => Math.round(n * scale);

  return (
    <View
      style={[
        styles.badge,
        {
          borderRadius: p(4),
          paddingHorizontal: p(6),
          paddingVertical: p(2),
          marginTop: p(2),
          marginBottom: p(2),
          shadowRadius: p(1.5),
        },
        Platform.OS === 'web' ? ({ boxShadow: RECORD_TIME_BADGE_PAINTS.webShadow } as any) : undefined,
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          {
            fontSize: p(12),
            lineHeight: p(16),
          },
          textStyle,
        ]}
      >
        {displaySuffix}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: RECORD_TIME_BADGE_PAINTS.surface,
    shadowColor: RECORD_TIME_BADGE_PAINTS.nativeShadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    elevation: 2,
  },
  text: {
    color: RECORD_TIME_BADGE_PAINTS.text,
    fontWeight: '700',
  },
});
