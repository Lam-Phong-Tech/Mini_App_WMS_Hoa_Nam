import React, {useRef} from 'react';
import {Pressable, ScrollView, View} from 'react-native';
import {HN_UI} from '../../theme/uiKitV3';
import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {P04Text as Text} from './P04Text';
import {P04Icon} from './P04Icon';
import {p04} from './P04Frame';
import {P04_INBOUND_CHOICES, type P04InboundChoice} from './p04Choices';
import {P04DropdownOption, P04SelectOverlay, p04DropdownStyles, useP04SelectOverlay, type P04SelectViewport} from './P04SelectOverlay';

/** Measured native popup; its three canonical categories never reflow the form. */
export function P04TypeSelect({value, disabled = false, operationLabel, onChange, scopeKey, viewport}: {
  value?: P04InboundChoice; disabled?: boolean; operationLabel?: string;
  onChange: (value: P04InboundChoice) => void; scopeKey?: string; viewport?: P04SelectViewport;
}) {
  const select = useP04SelectOverlay({disabled, scopeKey, viewport, desiredHeight: P04_INBOUND_CHOICES.length * 54 + 12});
  const latestChange = useRef(onChange);
  latestChange.current = onChange;
  const label = P04_INBOUND_CHOICES.find(choice => choice.id === value)?.label ?? 'Chọn loại nhập';
  return <>
    <View ref={select.trigger} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Loại nhập: ${label}`}
        accessibilityHint={operationLabel ? `Loại chứng từ: ${operationLabel}` : undefined}
        accessibilityState={{expanded: select.open, disabled}} disabled={disabled} onPress={select.show}
        style={[p04.control, select.open && {borderColor: SCANNER_REFERENCE_COLORS.dropdown.expandedBorder, backgroundColor: SCANNER_REFERENCE_COLORS.dropdown.expandedSurface}, disabled && {backgroundColor: HN_UI.disabled}]}>
        <P04Icon name="box" color={HN_UI.textLink} size={23}/>
        <Text style={[p04.value, disabled && {color: HN_UI.textMuted}]}>{label}</Text>
        <View style={{transform: [{rotate: select.open ? '-90deg' : '90deg'}]}}><P04Icon name="chevron-right" color={HN_UI.textSecondary} size={18}/></View>
      </Pressable>
    </View>
    <P04SelectOverlay select={select} label="Chọn loại nhập" dismissLabel="Đóng lựa chọn loại nhập">
      <View accessibilityRole="radiogroup" accessibilityLabel="Chọn loại nhập" style={[p04DropdownStyles.popup, select.placement]}>
        <ScrollView style={{flexShrink: 1}} keyboardShouldPersistTaps="handled" nestedScrollEnabled bounces={false}>
          {P04_INBOUND_CHOICES.map(choice => <P04DropdownOption key={choice.id} label={choice.label} name={choice.label}
            selected={choice.id === value} onPress={() => {
              if (!select.acceptsAction() || latestChange.current !== onChange) return;
              select.close();
              latestChange.current(choice.id);
            }}/>) }
        </ScrollView>
      </View>
    </P04SelectOverlay>
  </>;
}
