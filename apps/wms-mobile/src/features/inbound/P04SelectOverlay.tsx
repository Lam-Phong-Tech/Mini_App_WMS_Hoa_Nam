import React, {useCallback, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {Keyboard, Modal, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {getActiveSession, subscribeSession} from '../../auth/session';
import {HN_UI} from '../../theme/uiKitV3';
import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {P04Text as Text} from './P04Text';
import {p04SelectPlacement, type P04SelectAnchor} from './p04SelectPlacement';
import {P04DropdownScrollContext} from './P04Frame';

/** Existing frame body bounds: exclude the fixed header/stepper and CTA. */
export interface P04SelectViewport {x: number; y: number; width: number; height: number}
function sessionKey() {
  const session = getActiveSession();
  return JSON.stringify([session?.userId, session?.authSessionId, session?.activeWarehouseId]);
}

export function useP04SelectOverlay({disabled, scopeKey, viewport, desiredHeight}: {
  disabled: boolean; scopeKey?: string; viewport?: P04SelectViewport; desiredHeight: number;
}) {
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const isOpen = useRef(false), generation = useRef(0);
  const [open, setOpen] = useState(false), [anchor, setAnchor] = useState<P04SelectAnchor>();
  const window = useWindowDimensions(), insets = useSafeAreaInsets();
  const [overlaySize, setOverlaySize] = useState({width: window.width, height: window.height});
  const [keyboardTop, setKeyboardTop] = useState(Number.POSITIVE_INFINITY);
  const parentScroll = useContext(P04DropdownScrollContext);
  const bottomLimit = useRef(window.height - insets.bottom);
  bottomLimit.current = Math.min(overlaySize.height - insets.bottom, window.height - insets.bottom, keyboardTop,
    viewport ? viewport.y + viewport.height : Number.POSITIVE_INFINITY);
  const latest = useRef({disabled, scopeKey});
  latest.current = {disabled, scopeKey};
  const openedWith = useRef({scopeKey, sessionKey: sessionKey()});
  const current = useCallback(() => isOpen.current && !latest.current.disabled &&
    openedWith.current.scopeKey === latest.current.scopeKey && openedWith.current.sessionKey === sessionKey(), []);
  const close = useCallback(() => {
    const wasOpen = isOpen.current;
    isOpen.current = false;
    generation.current++;
    setOpen(false);
    setAnchor(undefined);
    parentScroll?.release();
    if (wasOpen) Keyboard.dismiss();
  }, [parentScroll]);
  const measure = useCallback(() => {
    const request = generation.current;
    const ready = ({x, y, width, height}: P04SelectAnchor) => {
      if (current() && request === generation.current && width > 0 && height > 0)
        setAnchor({x, y, width, height});
    };
    if (!current() || !trigger.current) return;
    if (parentScroll) parentScroll.prepare(trigger.current, desiredHeight, bottomLimit.current, ready);
    else trigger.current.measureInWindow((x, y, width, height) => ready({x, y, width, height}));
  }, [current, desiredHeight, parentScroll]);
  const show = useCallback(() => {
    if (latest.current.disabled) return;
    Keyboard.dismiss();
    generation.current++;
    openedWith.current = {scopeKey: latest.current.scopeKey, sessionKey: sessionKey()};
    isOpen.current = true;
    setAnchor(undefined);
    setOpen(true);
    measure();
  }, [measure]);
  // Android adjustResize changes height when the search IME opens. Keep the
  // popup alive and clip to that viewport; a width/orientation change closes it.
  useEffect(() => {close();}, [disabled, scopeKey, window.width, close]);
  useEffect(() => {measure();}, [window.height, measure]);
  useEffect(() => subscribeSession(() => {if (!current()) close();}), [close, current]);
  useEffect(() => {
    const showKeyboard = Keyboard.addListener('keyboardDidShow', event => {
      bottomLimit.current = Math.min(bottomLimit.current, event.endCoordinates.screenY);
      setKeyboardTop(event.endCoordinates.screenY);
      // Keep the native search mounted while the parent scroll acknowledges
      // its new position. Clearing the anchor here unmounts the input and
      // dismisses the IME on the first tap when repositioning is asynchronous.
      measure();
    });
    const hideKeyboard = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardTop(Number.POSITIVE_INFINITY);
      measure();
    });
    return () => {isOpen.current = false; generation.current++; showKeyboard.remove(); hideKeyboard.remove();};
  }, [measure]);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    setOverlaySize(previous => previous.width === width && previous.height === height ? previous : {width, height});
    measure();
  }, [measure]);
  const bottom = Math.min(overlaySize.height - insets.bottom, window.height - insets.bottom, keyboardTop,
    viewport ? viewport.y + viewport.height : Number.POSITIVE_INFINITY);
  const placement = anchor ? p04SelectPlacement(anchor, {
    ...overlaySize, top: Math.max(insets.top, viewport?.y ?? 0), bottom: overlaySize.height - bottom,
  }, desiredHeight) : undefined;
  // Actions retain the capability of the render that created them. Reopening
  // in the same scope must not make an old native press callback valid again.
  const opening = generation.current;
  const acceptsAction = () => current() && opening === generation.current;
  return {trigger, open, show, close, current, acceptsAction, measure, onLayout, placement};
}

export function P04SelectOverlay({select, label, dismissLabel, children}: {
  select: ReturnType<typeof useP04SelectOverlay>; label: string; dismissLabel: string; children: ReactNode;
}) {
  return <Modal visible={select.open} transparent statusBarTranslucent animationType="none" onShow={select.measure} onRequestClose={select.close}>
    <View style={{flex: 1}} onLayout={select.onLayout}>
      <Pressable accessibilityRole="button" accessibilityLabel={dismissLabel} style={StyleSheet.absoluteFill} onPress={select.close}/>
      {select.placement && <View accessibilityViewIsModal accessibilityLabel={label} style={StyleSheet.absoluteFill} pointerEvents="box-none">{children}</View>}
    </View>
  </Modal>;
}

export const p04DropdownStyles = StyleSheet.create({
  popup: {position: 'absolute', padding: 5, borderWidth: 1, borderColor: SCANNER_REFERENCE_COLORS.dropdown.line, borderRadius: 10,
    backgroundColor: HN_UI.surface, shadowColor: HN_UI.textPrimary, shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.16, shadowRadius: 10, elevation: 8, overflow: 'hidden'},
  option: {minHeight: 54, paddingVertical: 10, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center',
    gap: 10, borderRadius: 6, borderWidth: 1, borderColor: 'transparent', backgroundColor: HN_UI.surface},
  selected: {backgroundColor: SCANNER_REFERENCE_COLORS.dropdown.selected},
  active: {backgroundColor: SCANNER_REFERENCE_COLORS.dropdown.hover},
  focused: {borderColor: SCANNER_REFERENCE_COLORS.dropdown.focus, backgroundColor: SCANNER_REFERENCE_COLORS.dropdown.focusSurface},
  name: {color: SCANNER_REFERENCE_COLORS.dropdown.ink, fontSize: 14, lineHeight: 21, fontWeight: '400'},
  code: {color: SCANNER_REFERENCE_COLORS.dropdown.code, fontSize: 12, lineHeight: 18},
  check: {width: 18, textAlign: 'center', color: SCANNER_REFERENCE_COLORS.dropdown.check, fontSize: 14, fontWeight: '600'},
});

/** Feedback is the actual pressed/hover/focus state; no decorative animation. */
export function P04DropdownOption({label, selected, name, detail, onPress}: {
  label: string; selected: boolean; name: string; detail?: string; onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{checked: selected}}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({pressed}) => [p04DropdownStyles.option, detail !== undefined && {paddingVertical: 6}, selected && p04DropdownStyles.selected,
      (hovered || pressed) && p04DropdownStyles.active, focused && p04DropdownStyles.focused]}>
    <View style={{flex: 1, minWidth: 0}}>
      <Text style={[p04DropdownStyles.name, selected && {fontWeight: '600', color: SCANNER_REFERENCE_COLORS.dropdown.selectedInk}]}>{name}</Text>
      {detail !== undefined && <Text style={p04DropdownStyles.code}>{detail}</Text>}
    </View>
    <Text style={p04DropdownStyles.check}>{selected ? '✓' : ''}</Text>
  </Pressable>;
}
