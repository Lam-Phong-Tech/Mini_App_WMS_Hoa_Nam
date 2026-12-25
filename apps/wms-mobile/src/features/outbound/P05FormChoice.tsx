import { P05_FORM_CHOICE_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
import {ScannerNativeText as Text} from '../../ui/ScannerNativeText';
// Native adapter of P05's locked controls: center dialog for recipient/group,
// anchored fixed-height list for province/ward. No form reflow when opening.
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { KeyboardViewportContext } from '../../ui/Page';
import {ScannerTextInput as TextInput} from '../../ui/ScannerTextInput';
import {Keyboard,Modal,Platform,Pressable,ScrollView,StyleSheet,View,useWindowDimensions} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Dialog } from '../../ui/Dialog';
import { p04 } from '../inbound/P04Frame';
import { P04Icon } from '../inbound/P04Icon';
import { P05TextMeasure } from './P05TextMeasure';
import type { P04SelectAnchor } from '../inbound/p04SelectPlacement';
import {
  p05ChoicePlacement,
  type P05ChoiceViewport,
} from './p05ChoicePlacement';
const fold = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ')
    .trim();
const web = Platform.OS === 'web';
const styles = StyleSheet.create({
  field: { marginBottom: web ? 10 : 14, marginHorizontal: web ? 0 : 3 },
  valueArea: { flex: 1, minWidth: 0, justifyContent: 'center' },
  value: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
    color: HN_UI.textPrimary,
    includeFontPadding: false,
  },
  muted: { color: HN_UI.textMuted, fontWeight: '400' },
  reader: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  readerText: {
    color: HN_UI.textLink,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  expanded: { borderColor: HN_UI.primary, backgroundColor: HN_UI.surface },
  disabled: { backgroundColor: HN_UI.disabled, borderColor: HN_UI.border },

  overlay: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill },
  popup: {
    position: 'absolute',
    backgroundColor: HN_UI.surface,
    borderWidth: 1,
    borderColor: HN_UI.borderControl,
    borderRadius: 12,
    padding: 6,
    elevation: 8,
    shadowColor: HN_UI.textPrimary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
  },
  searchContainer: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: HN_UI.inputBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HN_UI.input,
    gap: 8,
    marginBottom: 8,
  },
  dialogSearchContainer: {
    marginBottom: 4,
    marginTop: 6,
    minHeight: 48,
    borderRadius: 8,
    backgroundColor: HN_UI.input,
    borderColor: HN_UI.inputBorder,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: HN_UI.textPrimary,
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  search: {
    height: 42,
    borderWidth: 1,
    borderColor: HN_UI.borderControl,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 14,
    color: HN_UI.textPrimary,
    backgroundColor: HN_UI.canvas,
    marginBottom: 6,
  },
  dialogSearch: {
    marginBottom: 10,
  },
  options: { flexShrink: 1, minHeight: 0 },
  dialogOptions: { maxHeight: 280 },
  option: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: HN_UI.surface,
  },
  dialogOption: {
    minHeight: 48,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HN_UI.borderControl,
    backgroundColor: HN_UI.surface,
    marginBottom: 8,
  },
  dialogOptionSelected: {
    backgroundColor: HN_UI.selected,
    borderColor: HN_UI.borderSelected,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: P05_FORM_CHOICE_PAINTS.radioBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_UI.surface,
  },
  radioCircleSelected: {
    borderColor: HN_UI.primary,
    backgroundColor: HN_UI.primary,
  },
  radioDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: P05_FORM_CHOICE_PAINTS.radioDot,
  },
  optionText: {
    flex: 1,
    minWidth: 0,
    color: HN_UI.textPrimary,
    fontSize: 14,
    lineHeight: 21,
    includeFontPadding: false,
  },
  dialogOptionText: {
    flex: 1,
    minWidth: 0,
    color: HN_UI.textPrimary,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
    includeFontPadding: false,
  },
  selected: { backgroundColor: P05_FORM_CHOICE_PAINTS.selectedSurface },
  selectedText: { color: HN_UI.textLink, fontWeight: '500' },
  dialogSelectedText: { color: HN_UI.textLink, fontWeight: '500' },
  check: {
    width: 20,
    textAlign: 'center',
    color: HN_UI.textLink,
    fontSize: 14,
    fontWeight: '700',
  },
  empty: { color: HN_UI.textMuted, fontSize: 13, lineHeight: 19, padding: 12 },
  error: { color: HN_UI.danger, fontSize: 12, lineHeight: 18, marginTop: 6 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  cancelButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: HN_UI.surface,
    borderWidth: 1,
    borderColor: HN_UI.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: HN_UI.textPrimary,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    includeFontPadding: false,
  },
  applyButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: HN_UI.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButtonDisabled: {
    backgroundColor: HN_UI.disabled,
  },
  applyButtonText: {
    color: HN_UI.onBrand,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
export function P05FormChoice({
  label,
  value,
  fallbackLabel,
  options,
  filterOption,
  onChange,
  placeholder = 'Chọn',
  disabled = false,
  error,
  icon = 'document',
  focusRequest = 0,
  onRead,
  presentation = 'popup',
  contentViewport,
  multiple = false,
  values,
  onChangeMultiple,
}: {
  label: string;
  value: string;
  fallbackLabel?: string;
  options: readonly { id: string; name: string }[];
  filterOption?: (option: { id: string; name: string }, query: string) => boolean;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  icon?: string;
  focusRequest?: number;
  onRead?: (label: string, value: string) => void;
  presentation?: 'dialog' | 'popup';
  contentViewport?: { x: number; y: number; width: number; height: number };
  /** Opt-in for the group dialog. Other choices remain single-select. */
  multiple?: boolean;
  values?: readonly string[];
  onChangeMultiple?: (ids: string[]) => void;
}) {
  const ref = useRef<React.ComponentRef<typeof View>>(null),
    alive = useRef(true),
    opened = useRef(false),
    side = useRef<'above' | 'below' | undefined>(undefined),
    desired = useRef(300);
  const [open, setOpen] = useState(false),
    [anchor, setAnchor] = useState<P04SelectAnchor>(),
    [query, setQuery] = useState(''),
    [draft, setDraft] = useState(value),
    [draftValues, setDraftValues] = useState<readonly string[]>(values ?? []),
    [truncated, setTruncated] = useState(false),
    [keyboardTop, setKeyboardTop] = useState<number>();
  const win = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    reveal = React.useContext(KeyboardViewportContext);
  const close = useCallback(() => {
    opened.current = false;
    side.current = undefined;
    setOpen(false);
    setAnchor(undefined);
  }, []);
  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      if (alive.current && opened.current && width > 0 && height > 0)
        setAnchor({ x, y, width, height });
    });
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      opened.current = false;
    };
  }, []);
  useEffect(() => {
    if (disabled) close();
  }, [disabled, close]);
  // Android changes window.height when the IME opens/closes. Closing the
  // picker on that resize makes Recipient/Group jump, lose their query and
  // reopen at a different position on every keystroke. Width changes are the
  // actual orientation/layout boundary; keep the dialog open across keyboard
  // viewport changes and let p05ChoicePlacement recompute its safe height.
  useEffect(() => {
    close();
  }, [win.width, close]);
  useEffect(() => {
    if (focusRequest) reveal?.(ref.current);
  }, [focusRequest, reveal]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', e =>
        setKeyboardTop(e.endCoordinates.screenY),
      ),
      hidden = Keyboard.addListener('keyboardDidHide', () => {
        setKeyboardTop(undefined);
        measure();
      });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [measure]);
  const multi = multiple && presentation === 'dialog';
  const selectedValues = values ?? (value ? [value] : []);
  const selectedNames = selectedValues.map(id => options.find(v => v.id === id)?.name).filter((v): v is string => v !== undefined);
  const showSearch = true,
    selected = options.find(v => v.id === value),
    shown = options.filter(v =>
      filterOption
        ? filterOption(v, query)
        : !fold(query) || fold(v.name).includes(fold(query)),
    );
  const selectedLabel = multi ? selectedNames.join(', ') : (selected?.name || fallbackLabel);
  const canApply = multi
    ? !!onChangeMultiple && draftValues.length > 0 &&
      new Set(draftValues).size === draftValues.length &&
      draftValues.every(id => options.some(v => v.id === id))
    : options.some(v => v.id === draft);
  const viewport: P05ChoiceViewport = {
    width: win.width,
    height: win.height,
    top: contentViewport?.y ?? insets.top,
    bottom: Math.max(
      insets.bottom,
      win.height -
        Math.min(
          contentViewport
            ? contentViewport.y + contentViewport.height
            : win.height - insets.bottom,
          keyboardTop ?? win.height,
        ),
    ),
  };
  const fallbackAnchor: P04SelectAnchor = {
    x: 16,
    y: Math.min(220, Math.max(80, Math.round((win.height || 800) * 0.28))),
    width: Math.max(240, (win.width || 390) - 32),
    height: 48,
  };
  const place =
    open && presentation === 'popup'
      ? p05ChoicePlacement(
          anchor ?? fallbackAnchor,
          viewport,
          desired.current,
          side.current,
        )
      : null;
  if (place && !side.current) side.current = place.side;
  const show = () => {
    if (disabled) return;
    Keyboard.dismiss();
    setQuery('');
    setDraft(value);
    setDraftValues([...selectedValues]);
    side.current = undefined;
    desired.current = Math.min(
      280,
      Math.max(1, options.length) * 44 + 14 + (showSearch ? 48 : 0),
    );
    opened.current = true;
    setOpen(true);
    measure();
  };
  const filter = showSearch ? (
    <View
      style={[
        styles.searchContainer,
        presentation === 'dialog' && styles.dialogSearchContainer,
      ]}
    >
      <P04Icon name="search" size={18} color={HN_UI.textSecondary} />
      <TextInput
        accessibilityLabel={`Tìm ${label.replace(' *', '')}`}
        placeholder="Tìm nhanh…"
        placeholderTextColor={HN_UI.textMuted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.searchInput}
        underlineColorAndroid="transparent"
      />
      {query.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xóa tìm kiếm"
          onPress={() => setQuery('')}
          hitSlop={8}
        >
          <P04Icon name="x" size={16} color={HN_UI.textMuted} />
        </Pressable>
      ) : null}
    </View>
  ) : null;
  const list = (dialog: boolean) => (
    <ScrollView
      testID="p05-choice-options"
      style={dialog ? styles.dialogOptions : styles.options}
      keyboardShouldPersistTaps="handled"
      bounces={false}
    >
      {shown.map(v => {
        const checked = multi ? draftValues.includes(v.id) : (dialog ? draft : value) === v.id;
        return (
          <Pressable
            key={v.id}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked }}
            accessibilityLabel={v.name}
            disabled={disabled}
            onPress={() => {
              if (disabled) return;
              if (dialog) {
                // Keep the IME open while searching; once a result is chosen,
                // dismiss it deliberately so the fixed Apply footer becomes
                // reachable instead of sitting behind the keyboard.
                Keyboard.dismiss();
                if (multi) setDraftValues(current => current.includes(v.id)
                  ? current.filter(id => id !== v.id) : [...current, v.id]);
                else setDraft(v.id);
              } else {
                close();
                onChange(v.id);
              }
            }}
            style={
              dialog
                ? [styles.dialogOption, checked && styles.dialogOptionSelected]
                : [styles.option, checked && styles.selected]
            }
          >
            {dialog ? (
              <View
                style={[
                  styles.radioCircle,
                  checked && styles.radioCircleSelected,
                ]}
              >
                {checked ? <View style={styles.radioDot} /> : null}
              </View>
            ) : null}
            <Text
              style={
                dialog
                  ? [
                      styles.dialogOptionText,
                      checked && styles.dialogSelectedText,
                    ]
                  : [styles.optionText, checked && styles.selectedText]
              }
            >
              {v.name}
            </Text>
            {!dialog ? (
              <Text style={styles.check}>{checked ? '✓' : ''}</Text>
            ) : null}
          </Pressable>
        );
      })}
      {!shown.length && (
        <Text style={styles.empty}>Không tìm thấy kết quả.</Text>
      )}
    </ScrollView>
  );
  const actions = (
    <View style={styles.footer}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hủy"
        onPress={close}
        style={styles.cancelButton}
      >
        <Text style={styles.cancelButtonText}>Hủy</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Áp dụng"
        accessibilityState={{ disabled: disabled || !canApply }}
        disabled={disabled || !canApply}
        onPress={() => {
          if (disabled || !canApply) return;
          close();
          if (multi) onChangeMultiple?.([...draftValues]);
          else onChange(draft);
        }}
        style={[
          styles.applyButton,
          (disabled || !canApply) && styles.applyButtonDisabled,
        ]}
      >
        <Text style={styles.applyButtonText}>Áp dụng</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={styles.field}>
      <Text style={[p04.label, web && { fontSize: 13, lineHeight: 18, marginBottom: 4 }]}>
        {label.replace(' *', '')}
        {label.endsWith(' *') && <Text style={p04.required}> *</Text>}
      </Text>
      <View ref={ref} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label.replace(' *', '')}
          accessibilityState={{ disabled, expanded: open }}
          disabled={disabled}
          onPress={show}
          style={[
            p04.control,
            web && { minHeight: 42, paddingHorizontal: 10, gap: 10 },
            open && styles.expanded,
            !!error && { borderColor: HN_UI.inputInvalid },
            disabled && styles.disabled,
          ]}
        >
          <P04Icon name={icon} size={web ? 20 : 24} color={disabled ? HN_UI.disabledForeground : HN_UI.textLink} />
          <View style={styles.valueArea}>
            <Text
              testID="p05-choice-value"
              numberOfLines={2}
              style={[
                styles.value,
                !selectedLabel && styles.muted,
                disabled && { color: HN_UI.disabledForeground },
              ]}
            >
              {selectedLabel || placeholder}
            </Text>
            <P05TextMeasure
              value={selectedLabel || placeholder}
              style={styles.value}
              onTruncated={setTruncated}
            />
          </View>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <P04Icon name="chevron-down" size={18} color={HN_UI.textSecondary} />
          </View>
        </Pressable>
      </View>
      {truncated && selectedLabel && onRead && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem đầy đủ ${label.replace(' *', '')}`}
          onPress={() => onRead(label.replace(' *', ''), multi ? selectedNames.join('\n') : selectedLabel)}
          style={styles.reader}
        >
          <Text style={styles.readerText}>Xem đầy đủ</Text>
        </Pressable>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {presentation === 'dialog' ? (
        <Dialog
          visible={open}
          title={label.replace(' *', '')}
          showCloseButton
          onDismiss={close}
          dismissOnBackdrop={false}
          animationType="none"
          headerAccessory={filter}
          footer={actions}
        >
          {list(true)}
        </Dialog>
      ) : (
        <Modal
          transparent
          statusBarTranslucent
          visible={open}
          animationType="none"
          onShow={measure}
          onRequestClose={close}
          accessibilityViewIsModal
        >
          <View style={styles.overlay} onLayout={measure}>
            <Pressable
              accessibilityLabel={`Đóng lựa chọn ${label}`}
              accessibilityRole="button"
              style={styles.backdrop}
              onPress={close}
            />
            {place && (
              <View
                testID="p05-anchored-popup"
                style={[
                  styles.popup,
                  {
                    left: place.left,
                    top: place.top,
                    width: place.width,
                    ...(place.side === 'above'
                      ? { height: place.height }
                      : { maxHeight: place.height }),
                  },
                ]}
              >
                {filter}
                {list(false)}
              </View>
            )}
          </View>
        </Modal>
      )}
    </View>
  );
}
