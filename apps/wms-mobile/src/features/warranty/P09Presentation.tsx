import { P09_PRESENTATION_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI, UI_KIT_COLORS} from '../../theme/uiKitV3';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { SCANNER_ARIAL_FAMILY } from '../../theme/scannerTypography';
// Geometry from ScannerHNApp P09 r12 actual; S02 reuses P04/P05's compact header.
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { HnHomeIcon } from '../../ui/HnHomeIcon';
import { AppIcon } from '../../ui/AppIcon';
import { P04Icon } from '../inbound/P04Icon';
import { P04Frame } from '../inbound/P04Frame';
import { Button, type ButtonProps } from '../../ui/Button';
import { Dialog, type DialogProps } from '../../ui/Dialog';
import type { P09Case, P09Event } from '../../services/wms/p09Warranty';
import { displayPii } from './warrantyPolicy';
import { colors } from '../../theme/tokens';
import { HN_OPERATIONS } from '../../ui/hnHomeTokens';
import { useTheme } from '../../theme/ThemeProvider';
import { p09Date } from './p09Date';

const FrameBounds = createContext<
  { left: number; top: number; width: number; height: number } | undefined
>(undefined);
export const P09FrameBounds = FrameBounds;
const DialogActionContext = createContext(false);
export function P09Dialog(props: DialogProps) {
  const bounds = useContext(FrameBounds);
  return (
    <Dialog
      {...props}
      footer={props.footer === undefined ? undefined : <DialogActionContext.Provider value>{props.footer}</DialogActionContext.Provider>}
      bounds={props.bounds ?? bounds}
      panelMaxWidth={
        props.panelMaxWidth ?? (props.placement === 'bottom' ? undefined : 450)
      }
      dismissOnBackdrop={false}
    />
  );
}

export const p09 = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: UI_KIT_COLORS['nav.bg'] },
  header: {
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 20,
    paddingHorizontal: 18,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: Platform.OS==='web'?26:24,
    lineHeight: Platform.OS==='web'?26*1.35:32,
    fontWeight: Platform.OS==='web'?'600':'700',
    color: HN_UI.onBrand,
    flex: 1,
  },
  body: {
    flex: 1,
    minHeight: 0,
    marginTop: -12,
    backgroundColor: UI_KIT_COLORS['bg.canvas'],
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 12,
  },
  footer: {
    flexShrink: 0,
    gap: 12,
    padding: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderColor: UI_KIT_COLORS['border.subtle'],
    backgroundColor: UI_KIT_COLORS['surface.default'],
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  between: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  fill: { flex: 1, minWidth: 0 },
  card: {
    backgroundColor: UI_KIT_COLORS['surface.default'],
    borderWidth: 1,
    borderColor: UI_KIT_COLORS['border.subtle'],
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  heading: {
    color: UI_KIT_COLORS['text.primary'],
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '700',
  },
  text: {
    color: UI_KIT_COLORS['text.primary'],
    fontSize: 14,
    lineHeight: 21,
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  small: {
    color: UI_KIT_COLORS['text.secondary'],
    fontSize: 12,
    lineHeight: 18,
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  label: { color: UI_KIT_COLORS['text.muted'], fontSize: 13, lineHeight: 20 },
  divider: {
    borderBottomWidth: 1,
    borderColor: UI_KIT_COLORS['border.subtle'],
    paddingVertical: 8,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_OPERATIONS.documents.soft,
  },
  photo: {
    width: 60,
    height: 64,
    borderRadius: 10,
    backgroundColor: HN_UI.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    flexShrink: 1,
  },
  badgeText: { fontSize: 12, lineHeight: 18 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: HN_UI.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HN_UI.border,
    padding: 3,
    gap: 4,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    paddingHorizontal: 6,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 9,
    backgroundColor: 'transparent',
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  tabActive: {
    backgroundColor: HN_UI.selected,
    borderBottomColor: HN_UI.primary,
  },
  count: {
    backgroundColor: HN_UI.canvas,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: HN_UI.textMuted,
    overflow: 'hidden',
  },
  countActive: {
    backgroundColor: HN_UI.surface,
    color: HN_UI.textLink,
  },
});

export function p09Status(status?: string): string {
  return (
    (
      {
        RECEIVED: 'Đã tiếp nhận',
        CHECKING: 'Đang kiểm tra',
        REPAIRING: 'Đang sửa',
        COMPLETED: 'Chờ bàn giao',
        RETURNED: 'Đã trả khách',
        CANCELLED: 'Đã hủy',
        ALL: 'Tất cả trạng thái',
      } as Record<string, string>
    )[status ?? ''] ?? 'Chưa xác minh'
  );
}
export { p09Date };
export function p09ActorName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  return name &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      name,
    )
    ? name
    : 'Chưa có dữ liệu người thực hiện';
}
/** Optional provenance is positive only for the known directory tuple. */
export function p09EventActorPresentation(actor?: P09Event['actor']) {
  const name = p09ActorName(actor?.display_name);
  const current = typeof actor?.user_id === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(actor.user_id) &&
    actor.user_id_source === 'warranty_event.created_by' &&
    actor.display_name_status === 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT' &&
    actor.display_name_source === 'app_user.display_name' &&
    name !== p09ActorName(undefined);
  const hasProvenance = actor && [actor.user_id_source, actor.display_name_status, actor.display_name_source]
    .some(value => value !== undefined);
  return {name: current || !hasProvenance ? name : p09ActorName(undefined), qualifier: current
    ? 'Tên danh bạ hiện tại; không phải bản chụp lịch sử.' : undefined};
}
export function P09Status({ status }: { status?: string }) {
  const tone =
    status === 'COMPLETED'
      ? [P09_PRESENTATION_PAINTS.completedStatusSurface, P09_PRESENTATION_PAINTS.completedStatusText]
      : status === 'RETURNED'
      ? [P09_PRESENTATION_PAINTS.returnedStatusSurface, P09_PRESENTATION_PAINTS.returnedStatusText]
      : status === 'CANCELLED'
      ? [colors.dangerSoft, HN_UI.danger]
      : [HN_UI.selected, HN_UI.textLink];
  return (
    <View style={[p09.badge, { backgroundColor: tone[0] }]}>
      <Text style={[p09.badgeText, { color: tone[1] }]}>
        {p09Status(status)}
      </Text>
    </View>
  );
}
export function P09Photo({
  source,
  compact = false,
}: {
  source?: ImageSourcePropType;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const sourceKey =
    source && typeof source === 'object' && 'uri' in source
      ? String(source.uri ?? '')
      : String(source ?? '');
  useEffect(() => {
    setFailed(false);
  }, [sourceKey]);
  const w = compact ? 54 : 60;
  const h = compact ? 62 : 64;
  return (
    <View
      style={[
        p09.photo,
        {
          width: w,
          height: h,
          borderRadius: 12,
          backgroundColor: P09_PRESENTATION_PAINTS.photoSurface,
          alignSelf: 'flex-start',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          marginTop: 2,
        },
      ]}
    >
      {source && !failed ? (
        <Image
          source={source}
          resizeMode="contain"
          style={{ width: w - 4, height: h - 4, borderRadius: 10 }}
          accessibilityLabel="Ảnh thiết bị"
          onError={() => setFailed(true)}
        />
      ) : (
        <P04Icon name="box" color={HN_UI.textMuted} size={26} />
      )}
    </View>
  );
}
export function P09Tile({
  name,
  warranty = false,
  large = false,
}: {
  name: string;
  warranty?: boolean;
  large?: boolean;
}) {
  const tileInk = warranty
    ? HN_OPERATIONS.warranty.ink
    : HN_OPERATIONS.documents.ink;
  return (
    <View
      style={[
        p09.tile,
        large && { width: 44, height: 44, borderRadius: 12 },
        warranty && { backgroundColor: HN_OPERATIONS.warranty.soft },
      ]}
    >
      {name === 'check' ? (
        <AppIcon name="check-circle" size={20} color={HN_UI.success} />
      ) : name === 'clock' ? (
        <HnHomeIcon
          name="clock"
          size={20}
          color={tileInk}
          strokeWidth={2}
        />
      ) : (
        <P04Icon name={name} size={20} color={tileInk} />
      )}
    </View>
  );
}
export function P09Action(props: ButtonProps) {
  const theme = useTheme();
  const dialogAction = useContext(DialogActionContext);
  return (
    <Button
      {...props}
      size={props.size ?? (dialogAction ? 'compact' : 'default')}
      style={[
        {
          ...(dialogAction ? {borderWidth: 1} : {}),
          minHeight: dialogAction ? 48 : props.variant === 'primary' || !props.variant ? 54 : 48,
          borderRadius: 8,
          backgroundColor:
            props.variant === 'secondary'
              ? UI_KIT_COLORS['action.secondary.bg']
              : props.variant === 'danger'
              ? UI_KIT_COLORS['action.danger.bg']
              : UI_KIT_COLORS['action.primary.bg'],
          borderColor:
            props.variant === 'secondary'
              ? UI_KIT_COLORS['border.default']
              : dialogAction
              ? UI_KIT_COLORS[props.variant === 'danger' ? 'action.danger.bg' : 'action.primary.bg']
              : UI_KIT_COLORS['border.subtle'],
        },
        props.style,
      ]}
      labelStyle={[
        {
          fontSize: 16,
          lineHeight: 23,
          fontWeight: '600',
          fontFamily:
            Platform.OS === 'web'
              ? theme.typography.fontFamily
              : SCANNER_ARIAL_FAMILY,
          textAlign: 'center',
          flexShrink: 1,
        },
        props.variant === 'secondary' && { color: UI_KIT_COLORS['text.primary'] },
        props.labelStyle,
      ]}
    />
  );
}
export function P09Frame({
  panel,
  children,
  onBack,
  footer,
  headerRight,
  initialScrollY = 0,
  onScrollPositionChange,
  onEndReached,
  scrollKey,
}: {
  panel: 1 | 2 | 3 | 4;
  children: ReactNode;
  onBack?: () => void;
  footer?: ReactNode;
  headerRight?: ReactNode;
  initialScrollY?: number;
  onScrollPositionChange?: (y: number) => void;
  onEndReached?: () => void;
  scrollKey?: string;
}) {
  const surface = useRef<React.ComponentRef<typeof View>>(null),
    [bounds, setBounds] = React.useState<{
      left: number;
      top: number;
      width: number;
      height: number;
    }>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    pending = useRef(initialScrollY > 0 ? initialScrollY : undefined);
  useEffect(() => {
    pending.current = initialScrollY > 0 ? initialScrollY : undefined;
    scroll.current?.scrollTo({ y: initialScrollY, animated: false });
    // Scroll positions are restored on navigation, not on each scroll notification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, scrollKey]);
  if (panel === 2)
    return (
      <FrameBounds.Provider value={bounds}>
        <View
          ref={surface}
          testID="P09.S02"
          style={{ flex: 1, minHeight: 0 }}
          onLayout={() =>
            surface.current?.measureInWindow((left, top, width, height) =>
              setBounds({ left, top, width, height }),
            )
          }
        >
          <P04Frame
            title="Tiếp nhận bảo hành"
            appearance="warranty"
            headerRight={
              <Text style={{ color: HN_UI.onBrand, fontSize: 16, lineHeight: 32 }}>
                Bước 1/2
              </Text>
            }
            onBack={onBack}
            footer={footer}
            revealWithinScroll
            contentStyle={{ gap: 14 }}
          >
            {children}
          </P04Frame>
        </View>
      </FrameBounds.Provider>
    );
  return (
    <FrameBounds.Provider value={bounds}>
      <View
        ref={surface}
        style={{ flex: 1, minHeight: 0 }}
        onLayout={() =>
          surface.current?.measureInWindow((left, top, width, height) =>
            setBounds({ left, top, width, height }),
          )
        }
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={p09.screen}
          testID={`P09.S0${panel}`}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <SvgXml
              width="100%"
              height="100%"
              xml={
                `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><defs><linearGradient id="p09-brand" x1="0" y1="0" x2="1" y2="0.5"><stop offset="0" stop-color="${HN_UI.shell}"/><stop offset="1" stop-color="${HN_UI.shell}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#p09-brand)"/></svg>`
              }
            />
          </View>
          <View style={p09.header}>
            {onBack && (
              <Pressable
                style={p09.back}
                accessibilityRole="button"
                accessibilityLabel="Quay lại"
                onPress={onBack}
                disabled={!onBack}
              >
                <P04Icon name="arrow-left" size={24} color={HN_UI.onBrand} />
              </Pressable>
            )}
            <Text
              style={p09.title}
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {panel === 1
                ? 'Bảo hành'
                : panel === 3
                ? 'Hồ sơ bảo hành'
                : 'Kết quả sửa chữa'}
            </Text>
            {headerRight}
          </View>
          <KeyboardAvoidingView
            style={p09.body}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              ref={scroll}
              style={{ flex: 1 }}
              contentContainerStyle={[
                p09.content,
                panel === 1 && { paddingTop: 16, gap: 14 },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={64}
              onContentSizeChange={() => {
                if (pending.current !== undefined)
                  scroll.current?.scrollTo({
                    y: pending.current,
                    animated: false,
                  });
              }}
              onScroll={e => {
                const { contentOffset, contentSize, layoutMeasurement } =
                  e.nativeEvent;
                const y = contentOffset.y;
                if (pending.current !== undefined) {
                  if (Math.abs(y - pending.current) > 1) return;
                  pending.current = undefined;
                }
                onScrollPositionChange?.(y);
                if (y + layoutMeasurement.height >= contentSize.height - 120)
                  onEndReached?.();
              }}
            >
              {children}
            </ScrollView>
            {footer && (
              <View
                style={
                  panel === 1
                    ? { flexShrink: 0 }
                    : [p09.footer, panel === 4 && { gap: 10 }]
                }
              >
                {footer}
              </View>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </FrameBounds.Provider>
  );
}
export function P09Card({
  title,
  children,
  style,
  icon,
  subtitle,
  headerDivider = true,
}: {
  title?: string;
  icon?: string;
  subtitle?: string;
  /** Intake sections use the open heading from the approved S02 form. */
  headerDivider?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[p09.card, { gap: 0 }, style]}>
      {title &&
        (icon ? (
          <View
            style={[
              p09.row,
              {
                paddingBottom: headerDivider ? 14 : 0,
                marginBottom: 16,
                borderBottomWidth: headerDivider ? 1 : 0,
                borderColor: UI_KIT_COLORS['border.subtle'],
              },
            ]}
          >
            <P09Tile name={icon} warranty />
            <View style={p09.fill}>
              <Text style={[p09.heading, { fontSize: 17 }]}>{title}</Text>
              {subtitle && (
                <Text style={[p09.small, { fontSize: 13 }]}>{subtitle}</Text>
              )}
            </View>
          </View>
        ) : (
          <Text style={[p09.heading, { marginBottom: 12 }]}>{title}</Text>
        ))}
      {children}
    </View>
  );
}
export function P09Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={p09.heading}>
        {title}
      </Text>
      {children}
    </View>
  );
}
function useP09FullValueReader(
  label: string,
  output: string,
  valueStyle: StyleProp<TextStyle>,
  identity?: string,
) {
  const sourceKey = JSON.stringify([identity, label, output]);
  const currentSource = useRef(sourceKey);
  currentSource.current = sourceKey;
  const [reading, setReading] = useState<{
    source: string;
    value: string;
    returnFocus?: HTMLElement;
  }>();
  useEffect(() => setReading(undefined), [sourceKey]);
  const openReader = () => {
    const target = Platform.OS === 'web' && typeof document !== 'undefined'
      ? document.activeElement as HTMLElement | null : null;
    setReading({source: sourceKey, value: output,
      ...(target && typeof target.focus === 'function' ? {returnFocus: target} : {})});
  };
  const dismiss = () => {
    const target = reading?.source === sourceKey ? reading.returnFocus : undefined;
    setReading(previous => previous?.source === sourceKey ? undefined : previous);
    if (Platform.OS === 'web' && target)
      requestAnimationFrame(() => {
        if (currentSource.current === sourceKey && target.isConnected) target.focus();
      });
  };
  const reader = reading?.source === sourceKey ? (
    <P09Dialog
      visible
      title={label}
      onDismiss={dismiss}
      dismissOnBackdrop={false}
      footer={<P09Action label="Đóng" onPress={dismiss} />}
    >
      <Text selectable style={valueStyle}>{reading.value}</Text>
    </P09Dialog>
  ) : null;
  return {sourceKey, currentSource, openReader, reader};
}
export function P09Value({
  label,
  value,
  long = false,
  icon,
  compact = false,
  inline = false,
  table = false,
  last = false,
}: {
  label: string;
  value?: string | null;
  long?: boolean;
  icon?: string;
  compact?: boolean;
  /** Keep long, readable values in the Note table's label/value columns. */
  inline?: boolean;
  /** Opt-in Note layout; shared P19 recovery rows retain their prior geometry. */
  table?: boolean;
  last?: boolean;
}) {
  const output = displayPii(value) ?? 'Chưa có dữ liệu';
  const [measurement, setMeasurement] = React.useState({source: '', overflow: false});
  const valueStyle = [
    p09.text,
    !table && { fontSize: 16, lineHeight: 24 },
    table && {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '500' as const,
      color: UI_KIT_COLORS['text.primary'],
    },
  ];
  const {sourceKey, currentSource, openReader, reader} = useP09FullValueReader(label, output, valueStyle);
  const lineHeight = StyleSheet.flatten(valueStyle)?.lineHeight ?? 21;
  const truncated = measurement.source === sourceKey && measurement.overflow;
  const measured = (overflow: boolean) => {
    if (currentSource.current !== sourceKey) return;
    setMeasurement(previous => previous.source === sourceKey && previous.overflow === overflow
      ? previous : {source: sourceKey, overflow});
  };
  const stacked = long && !inline;
  return (
    <View
      style={[
        !last && p09.divider,
        { paddingVertical: compact ? 8 : table ? 10 : 12 },
      ]}
    >
      <View
        style={
          stacked
            ? { gap: table ? 6 : 10 }
            : { flexDirection: 'row', gap: 10, alignItems: 'flex-start' }
        }
      >
        <View
          style={
            stacked
              ? undefined
              : {
                  width: table
                    ? compact
                      ? '38%'
                      : '32%'
                    : compact
                    ? '36%'
                    : '28%',
                  flexDirection: 'row',
                  gap: 8,
                  alignItems: 'center',
                }
          }
        >
          {icon && <P09Tile name={icon} />}
          <Text
            style={[
              p09.label,
              !table && { fontSize: 14, lineHeight: 21 },
              !stacked && { flex: 1, minWidth: 0 },
              compact && {
                fontSize: table ? 14 : 16,
                lineHeight: table ? 20 : 24,
              },
              table && {
                fontSize: 14,
                lineHeight: 20,
                color: UI_KIT_COLORS['text.muted'],
              },
            ]}
          >
            {label}
          </Text>
        </View>
        <View style={[stacked ? undefined : p09.fill, {position: 'relative', minWidth: 0}]}>
          <Text
            selectable
            style={valueStyle}
            numberOfLines={long ? 3 : 1}
            ellipsizeMode="tail"
          >
            {output}
          </Text>
          {long && <View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
            style={{position: 'absolute', left: 0, right: 0, top: 0, height: 0, overflow: 'hidden'}}>
            <Text
              testID={`p09-measure-${label}`}
              accessible={false}
              aria-hidden
              style={valueStyle}
              onTextLayout={event => {
                if (Platform.OS !== 'web') measured(event.nativeEvent.lines.length > 3);
              }}
              onLayout={event => {
                // RN Web does not emit onTextLayout. Measure the unbounded
                // source at the visible text's width and font, never its length.
                if (Platform.OS === 'web') measured(event.nativeEvent.layout.height > lineHeight * 3 + 0.5);
              }}
            >{output}</Text>
          </View>}
          {long && truncated && (
              <P09Action
                label="Xem đầy đủ"
                variant="secondary"
                onPress={openReader}
                style={{ marginTop: 8, minHeight: 44 }}
              />
            )}
        </View>
      </View>
      {reader}
    </View>
  );
}
export function P09Hero({
  row,
  image,
}: {
  row: P09Case;
  image?: ImageSourcePropType;
}) {
  const caseCode = row.warranty_case_code ?? row.warranty_case_id;
  const product = row.sku_name ??
    displayPii(row.manual_product_description) ??
    'Sản phẩm chưa xác định';
  const codeStyle = [p09.heading, {fontSize: 18, lineHeight: 24}];
  const caseReader = useP09FullValueReader('Mã hồ sơ', caseCode, codeStyle, row.warranty_case_id);
  const productReader = useP09FullValueReader('Sản phẩm', product, p09.text, row.warranty_case_id);
  return (
    <P09Card style={{ padding: 0, overflow: 'hidden', borderRadius: 14 }}>
      <View style={[p09.row, { padding: 12, alignItems: 'flex-start' }]}>
        <P09Photo source={image} />
        <View style={p09.fill}>
          <View style={p09.between}>
            <Pressable
              style={p09.fill}
              accessibilityRole="button"
              accessibilityLabel="Xem đầy đủ mã hồ sơ"
              onPress={caseReader.openReader}
            >
              <Text numberOfLines={1} ellipsizeMode="tail" style={codeStyle}>
                {caseCode}
              </Text>
            </Pressable>
            <P09Status status={row.status} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xem đầy đủ sản phẩm"
            onPress={productReader.openReader}
          >
            <Text numberOfLines={2} ellipsizeMode="tail" style={p09.text}>
              {product}
            </Text>
          </Pressable>
          <View style={[p09.row, { gap: 12, flexWrap: 'wrap' }]}>
            <Text style={p09.small}>
              Serial: {row.serial_number ?? 'Chưa có dữ liệu'}
            </Text>
          </View>
        </View>
      </View>
      <View
        style={[
          p09.row,
          {
            padding: 12,
            borderTopWidth: 1,
            borderColor: HN_UI.border,
            backgroundColor: HN_UI.canvas,
            alignItems: 'flex-start',
          },
        ]}
      >
        {[
          ['Ngày tiếp nhận', row.received_at ?? row.created_at, 'calendar'],
          ['Cập nhật gần nhất', row.updated_at, 'clock'],
        ].map(([label, value, name]) => (
          <View key={label} style={[p09.row, p09.fill, { gap: 8 }]}>
            <P09Tile name={name!} />
            <View style={p09.fill}>
              <Text style={[p09.small, { fontSize: 12, lineHeight: 18 }]}>
                {label}
              </Text>
              <Text style={[p09.text, { fontSize: 13, lineHeight: 20 }]}>
                {p09Date(value)}
              </Text>
            </View>
          </View>
        ))}
      </View>
      {caseReader.reader}
      {productReader.reader}
    </P09Card>
  );
}
