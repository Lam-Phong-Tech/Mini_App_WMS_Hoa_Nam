import {HN_UI} from '../theme/uiKitV3';
/**
 * `Button` — `Pressable` đã chuẩn hoá (Prompt 2 §3).
 *
 * UI Kit v3: touch48, CTA chính56, trạng thái màu theo semantic token.
 */

import React, {useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
  type ViewProps,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';
import {UI_KIT_COLORS,UI_KIT_METRICS} from '../theme/uiKitV3';

const styles = StyleSheet.create({
  label: {
    fontWeight: '600',
    fontSize:14,
    lineHeight:20,
    flexShrink:1,
    minWidth:0,
    textAlign:'center',
  },
});

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps {
  testID?: string;
  onLayout?: ViewProps['onLayout'];
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  /** Nhãn cho trình đọc màn hình khi `label` chưa đủ nghĩa. */
  accessibilityLabel?: string;
  /** Gợi ý ngữ cảnh cho trình đọc màn hình, không hiển thị thành copy mới. */
  accessibilityHint?: string;
  /** Icon tùy chọn ở trước nhãn, dùng cho các CTA đã có trong board LOCKED. */
  leading?: React.ReactNode;
  /** Icon tùy chọn ở sau nhãn, dùng cho affordance điều hướng. */
  trailing?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Keep a short action caption on one native line, fitting only when needed. */
  fitLabel?: boolean;
  /** Optional approved primary paint, while preserving disabled and pressed states. */
  primaryPaint?: string;
  /** Explicit48dp dialog action; ordinary primary CTAs keep their56dp floor. */
  size?: 'default' | 'compact';
}

export function Button({
  testID,
  onLayout,
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  leading,
  trailing,
  style,
  labelStyle,
  fitLabel = false,
  primaryPaint,
  size = 'default',
}: ButtonProps): React.ReactElement {
  const theme = useTheme();
  const inactive = disabled || loading;
  const [hovered,setHovered]=useState(false);
  const suppliedMinimum=StyleSheet.flatten(style)?.minHeight;
  const labelOverrides=StyleSheet.flatten(labelStyle);
  const labelFontSize=labelOverrides?.fontSize??styles.label.fontSize;
  // A font-size-only override must not inherit a smaller label line box.
  // Explicit caller line heights retain their existing presentation contract.
  const labelLineHeight=labelOverrides?.lineHeight??Math.max(
    styles.label.lineHeight,
    Math.ceil(labelFontSize*styles.label.lineHeight/styles.label.fontSize),
  );

  const background: Record<ButtonVariant, string> = {
    primary: theme.colors.primary,
    secondary: theme.colors.surface,
    danger: theme.colors.danger,
  };
  const labelColor: Record<ButtonVariant, string> = {
    primary: HN_UI.onBrand,
    secondary: UI_KIT_COLORS['action.secondary.fg'],
    danger: HN_UI.onBrand,
  };
  const visualDisabled=disabled&&!loading;
  const foreground=visualDisabled?UI_KIT_COLORS['action.disabled.fg']:labelColor[variant];
  const labelForeground=visualDisabled?foreground:labelOverrides?.color??foreground;
  const minimumHeight=size==='compact'?UI_KIT_METRICS.touch:
    variant==='primary'?UI_KIT_METRICS.primaryCta:UI_KIT_METRICS.touch;
  const flattened=StyleSheet.flatten(style);
  const styleBg=flattened?.backgroundColor;
  const styleBorderWidth=flattened?.borderWidth;
  const styleBorderColor=flattened?.borderColor;
  const backgroundPaint=visualDisabled?UI_KIT_COLORS['action.disabled.bg']:variant==='primary' && primaryPaint && !hovered ? primaryPaint : UI_KIT_COLORS[`action.${variant}.${!loading&&hovered?'hover':'bg'}`];
  const actionIcon=(node:React.ReactNode)=>React.isValidElement<{color?:string}>(node)?React.cloneElement(node,{color:foreground}):node;

  return (
    <Pressable
      testID={testID}
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      onHoverIn={()=>setHovered(true)}
      onHoverOut={()=>setHovered(false)}
      style={({ pressed }) => [
        {
          minHeight: minimumHeight,
          maxWidth: '100%',
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.md,
          borderRadius: theme.radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: theme.spacing.sm,
          backgroundColor: background[variant],
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: UI_KIT_COLORS['action.secondary.border'],
        },
        style,
        {
          minHeight:Math.max(minimumHeight,typeof suppliedMinimum==='number'?suppliedMinimum:0),
          opacity:1,
          backgroundColor:visualDisabled?UI_KIT_COLORS['action.disabled.bg']:!disabled&&!loading&&pressed?UI_KIT_COLORS[`action.${variant}.pressed`]:(styleBg !== undefined ? String(styleBg) : backgroundPaint),
          ...(styleBorderWidth !== undefined ? { borderWidth: styleBorderWidth } : {}),
          ...(styleBorderColor !== undefined ? { borderColor: styleBorderColor } : {}),
          ...(visualDisabled?{borderColor:UI_KIT_COLORS['action.disabled.border']}:{}),
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : (
        actionIcon(leading)
      )}
      <Text
        variant="body"
        {...(fitLabel ? {numberOfLines:1,adjustsFontSizeToFit:true,minimumFontScale:0.9} : {})}
        style={[styles.label,labelStyle,{lineHeight:labelLineHeight,color:labelForeground}]}
      >
        {label}
      </Text>
      {loading ? null : actionIcon(trailing)}
    </Pressable>
  );
}
