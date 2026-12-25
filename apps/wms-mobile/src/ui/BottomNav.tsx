import { BOTTOM_NAV_PAINTS } from '../theme/reference/presenterPaints';
import {HN_UI} from '../theme/uiKitV3';
import {SCANNER_ARIAL_FAMILY} from '../theme/scannerTypography';
/**
 * `BottomNav` — thanh điều hướng 5 tab ở đáy màn.
 *
 * Board 02: **Trang chủ · Chứng từ · Quét mã · Lịch sử · Cá nhân**. Chứng từ
 * chỉ mở danh sách/chi tiết; ghi sổ nhập/xuất vẫn thực hiện trên Web WMS.
 *
 * Kích thước, màu và vòng quét theo footer LOCK của prototype P02.S01,
 * scale từ frame494; safe area đáy được thêm ngoài vùng thiết kế.
 */

import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useWindowDimensions, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HnHomeIcon, type HnHomeIconName } from './HnHomeIcon';
import { HN_HOME, homeScale } from './hnHomeTokens';
import { Text } from './Text';
import {ThemeProvider} from '../theme/ThemeProvider';
import {P08_REFERENCE} from '../theme/reference/p08Layout';
import type { AppIconName } from './AppIcon';

// Geometry is owned by the P02.S01 LOCK reference, scaled from frame494.
const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: HN_HOME.nav,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderTopColor: BOTTOM_NAV_PAINTS.topRule,
    shadowColor: BOTTOM_NAV_PAINTS.elevationShadow,
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 4,
  },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  circle: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_HOME.scan,
    borderColor: HN_UI.surface,
    shadowColor: BOTTOM_NAV_PAINTS.elevationShadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  label: {
    textAlign: 'center',
    fontFamily: SCANNER_ARIAL_FAMILY,
    includeFontPadding: false,
    fontWeight: '400',
  },
  labelStrong: { fontWeight: '600' },
  circleTab: { justifyContent: 'flex-end' },
});

export interface BottomNavItem {
  readonly key: string;
  readonly label: string;
  /** Icon nét, không phụ thuộc glyph mà Android/PDA có thể thiếu. */
  readonly icon: AppIconName;
}

/** Năm tab đúng thứ tự Board 02. */
export const BOTTOM_NAV_ITEMS: readonly BottomNavItem[] = [
  { key: 'home', label: 'Trang chủ', icon: 'home' },
  { key: 'documents', label: 'Chứng từ', icon: 'document' },
  { key: 'scan', label: 'Quét mã', icon: 'scan' },
  { key: 'history', label: 'Lịch sử', icon: 'history' },
  { key: 'profile', label: 'Cá nhân', icon: 'profile' },
];

export interface BottomNavProps {
  activeKey: string;
  onSelect: (key: string) => void;
  items?: readonly BottomNavItem[];
  style?: StyleProp<ViewStyle>;
  /** Embedded native preview/split panes keep the same locked frame494 geometry. */
  layoutWidth?: number;
  /** P06 keeps the selected scan tile from its locked footer; defaults stay unchanged. */
  highlightScan?: boolean;
  /** P12 Note keeps the active label/icon but no filled selection tile. */
  highlightActive?: boolean;
  /** P03.S04 confirmation locks navigation while retaining the Home visual. */
  disabled?: boolean;
  /** P08's measured footer; other boards keep their approved geometry. */
  referenceLayout?: 'P08';
}

export function BottomNav({
  activeKey,
  onSelect,
  items = BOTTOM_NAV_ITEMS,
  style,
  layoutWidth,
  highlightScan = false,
  highlightActive = true,
  disabled = false,
  referenceLayout,
}: BottomNavProps): React.ReactElement {
  const p08 = referenceLayout === 'P08';
  const { width } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    scale = homeScale(layoutWidth ?? width),
    px = (n: number) => n * scale;
  const glyphs: Record<string, HnHomeIconName> = {
    home: 'house',
    documents: 'document',
    scan: 'scan',
    history: 'history',
    profile: 'user',
  };
  const bar = (
    <View
      testID="hn-locked-footer"
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          minHeight: 58 + insets.bottom,
          paddingTop: 4,
          paddingHorizontal: 8,
          paddingBottom: 4 + insets.bottom,
        },
        p08 && {minHeight:P08_REFERENCE.footerHeight+insets.bottom,paddingTop:8,paddingBottom:8+insets.bottom,borderTopWidth:0,borderTopLeftRadius:P08_REFERENCE.footerRadius,borderTopRightRadius:P08_REFERENCE.footerRadius,backgroundColor:'rgba(255,255,255,0.98)',shadowColor:'#174860',shadowOpacity:0.02,shadowRadius:18,shadowOffset:{width:0,height:-5},elevation:0},
        style,
      ]}
    >
      {items.map(item => {
        const active = item.key === activeKey,
          scanner = item.key === 'scan',
          color = scanner ? (p08 ? '#073650' : HN_UI.textPrimary) : active ? HN_HOME.navInk : p08 ? P08_REFERENCE.footerMuted : HN_UI.textMuted;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled }}
            accessibilityLabel={item.label}
            disabled={disabled}
            onPress={() => {
              if (!disabled) onSelect(item.key);
            }}
            style={({ pressed }) => [
              styles.tab,
              {
                height: 48,
                gap: 3,
                borderRadius: 10,
                backgroundColor:
                  active && highlightActive && (!scanner || highlightScan)
                    ? HN_HOME.navSelected
                    : 'transparent',
                opacity: pressed ? 0.93 : 1,
              },
              p08 && {height:59,gap:5,borderRadius:12,paddingVertical:1,paddingHorizontal:6},
              scanner ? styles.circleTab : undefined,
            ]}
          >
            {scanner ? (
              <View
                style={[
                  styles.circle,
                  {
                    width: 52,
                    height: 52,
                    marginTop: -20,
                    borderRadius: 26,
                    borderWidth: 3,
                  },
                  p08 && {width:62,height:62,marginTop:-31,borderRadius:31,backgroundColor:'#007399',shadowColor:'#126079',shadowOpacity:0.125,shadowRadius:6},
                ]}
              >
                <HnHomeIcon name="scan" size={p08 ? 31 : 26} color={HN_UI.onBrand} />
              </View>
            ) : (
              <HnHomeIcon
                name={glyphs[item.key] ?? 'document'}
                size={p08 ? 25 : 22}
                color={color}
              />
            )}
            <Text
              variant="caption"
              numberOfLines={1}
              style={[
                styles.label,
                active || scanner ? styles.labelStrong : undefined,
                {
                  fontSize: p08 ? 12 : 11,
                  lineHeight: p08 ? 17 : 14,
                  ...(p08 ? {fontFamily:Platform.OS==='android'?'Arimo':'Arial'} : {}),
                  color,
                },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  return p08 ? <ThemeProvider fontFamily={Platform.OS === 'android' ? 'Arimo' : 'Arial'} referenceFontMetrics>{bar}</ThemeProvider> : bar;
}
