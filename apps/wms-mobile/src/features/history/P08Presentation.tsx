import {SCANNER_ARIAL_FAMILY} from '../../theme/scannerTypography';
import {HN_UI} from '../../theme/uiKitV3';
import {HN_OPERATIONS} from '../../ui/hnHomeTokens';
import React from 'react';
import { Platform, View, type StyleProp, type TextStyle } from 'react-native';
import { Text, type TextProps } from '../../ui/Text';
import type { BadgeProps, BadgeTone } from '../../ui/Badge';
import { HnHomeIcon, type HnHomeIconName } from '../../ui/HnHomeIcon';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';

/** Single SVG paths avoid the split circle/handle of the legacy View icon. */
export function P08ControlIcon({
  name,
  size = 22,
  color = HN_UI.textPrimary,
  reference = false,
  width,
  height,
}: {
  name: 'search' | 'down' | 'sort' | 'chevron' | 'filter' | 'calendar' | 'history';
  size?: number;
  color?: string;
  reference?: boolean;
  width?: number;
  height?: number;
}) {
  const paths = {
    search: reference ? 'm21 21-4.34-4.34' : 'M21 21l-5.2-5.2M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15',
    down: 'm6 9 6 6 6-6',
    sort: 'M7 4v16m-3-3 3 3 3-3M14 6h6M14 12h4M14 18h2',
    chevron: 'm9 6 6 6-6 6',
    filter: 'M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z',
    calendar: 'M8 2v3M16 2v3M3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01',
    history: 'M3 5v5h5M3 10a9 9 0 1 1 1 8M12 7v5l3 2',
  };
  return (
    <Svg
      accessible={false}
      width={width ?? size}
      height={height ?? size}
      viewBox="0 0 24 24"
      fill="none"
    >
      {name==='search'&&reference?<Circle cx={11} cy={11} r={8} stroke={color} strokeWidth={2}/>:null}
      {name==='calendar'?<Rect x={3} y={3} width={18} height={18} rx={2} stroke={color} strokeWidth={2}/>:null}
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function P08Text({ variant = 'body', style, ...props }: TextProps) {
  const sizes = {
    body: { fontSize: 16, lineHeight: 24 },
    caption: { fontSize: 14, lineHeight: 20 },
    cardTitle: { fontSize: 18, lineHeight: 25 },
    metric: { fontSize: 28, lineHeight: 34 },
    screenTitle: { fontSize: 26, lineHeight: 32 },
  };
  return (
    <Text
      {...props}
      variant={variant}
      style={[
        Platform.OS === 'web' ? { fontFamily: SCANNER_ARIAL_FAMILY } : undefined,
        sizes[variant],
        style,
      ]}
    />
  );
}

export function P08Badge({ label, tone = 'primary', style,ink,soft,labelStyle }: BadgeProps&{ink?:string;soft?:string;labelStyle?:StyleProp<TextStyle>}) {
  const theme = useTheme();
  const colors: Record<BadgeTone, [string, string]> = {
    primary: [HN_UI.selected, HN_UI.textLink],
    neutral: [HN_UI.selected, HN_UI.textMuted],
    success: [theme.colors.successSoft, theme.colors.successText],
    warning: [theme.colors.warningSoft, theme.colors.warningText],
    danger: [theme.colors.dangerSoft, theme.colors.dangerText],
  };
  return (
    <View
      style={[
        {
          alignSelf: 'center',
          borderRadius: 8,
          paddingHorizontal: 8,
          paddingVertical: 3,
          backgroundColor: soft??colors[tone][0],
          maxWidth: '100%',
        },
        style,
      ]}
    >
      <P08Text variant="caption" style={[{ color: ink??colors[tone][1] },labelStyle]}>
        {label}
      </P08Text>
    </View>
  );
}

export const P08_OPERATIONS = {
  INBOUND: { name: 'down', ...HN_OPERATIONS.inbound },
  OUTBOUND: { name: 'up', ...HN_OPERATIONS.outbound },
  WARRANTY: { name: 'tool', ...HN_OPERATIONS.warranty },
  NFC: { name: 'nfc', ink: HN_OPERATIONS.nfc.ink, soft: HN_OPERATIONS.nfc.soft },
  SCAN: { name: 'scan', ink: HN_UI.textSecondary, soft: HN_UI.canvas },
  OTHER: { name: 'document', ...HN_OPERATIONS.documents },
} as const;

export function P08OperationIcon({
  business,
  size = 30,
}: {
  business: string;
  size?: number;
}) {
  const op =
    P08_OPERATIONS[business as keyof typeof P08_OPERATIONS] ??
    P08_OPERATIONS.OTHER;
  return (
    <HnHomeIcon
      name={op.name as HnHomeIconName}
      size={size}
      color={op.ink}
      strokeWidth={2}
    />
  );
}
