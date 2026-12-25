import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {ScannerNativeText as Text} from '../../ui/ScannerNativeText';
import {Input} from '../../ui/Input';
import {Checkbox} from '../../ui/Checkbox';
import {HN_UI} from '../../theme/uiKitV3';
import {P04Action, P04Frame, P04Info, p04} from '../inbound/P04Frame';
import {P05SourceField} from '../outbound/P05Information';
import {shippingAmounts, type ShippingDiscountKind} from './shippingAmounts';

export interface ShippingDetailsDraft {
  carrierType: 'INTERNAL' | 'EXTERNAL' | '';
  carrierName: string;
  receiverName: string;
  packageCount: string;
  trackingNo: string;
  fee: string;
  discountKind: ShippingDiscountKind;
  discount: string;
  discountReason: string;
  confirmed: boolean;
}
export interface ShippingDetailsLimits {
  maxFeeVnd: number;
  maxPackages: number;
  maxNameLength: number;
  maxTrackingLength: number;
  maxReasonLength: number;
}
export const emptyShippingDetails = (): ShippingDetailsDraft => ({
  carrierType: '', carrierName: '', receiverName: '', packageCount: '1', trackingNo: '',
  fee: '', discountKind: 'PERCENT', discount: '0', discountReason: '', confirmed: false,
});
export function shippingDetailsErrors(draft: ShippingDetailsDraft, limits: ShippingDetailsLimits,
  carrierTypes: readonly string[], canDiscount: boolean) {
  const amounts = shippingAmounts(draft, limits.maxFeeVnd);
  const errors: Partial<Record<keyof ShippingDetailsDraft, string>> = {...amounts.errors};
  if ((['maxFeeVnd', 'maxPackages', 'maxNameLength', 'maxTrackingLength', 'maxReasonLength'] as const)
    .some(key => !Number.isSafeInteger(limits[key]) || (key === 'maxFeeVnd' ? limits[key] < 0 : limits[key] < 1)))
    errors.fee = 'Chưa xác minh giới hạn bàn giao vận chuyển.';
  if (!carrierTypes.includes(draft.carrierType)) errors.carrierType = 'Chọn hình thức vận chuyển được phép.';
  for (const key of ['carrierName', 'receiverName'] as const)
    if (!draft[key].trim() || draft[key].trim().length > limits.maxNameLength)
      errors[key] = 'Nhập đầy đủ tên trong giới hạn cho phép.';
  const packages = /^\d+$/.test(draft.packageCount.trim()) ? Number(draft.packageCount) : NaN;
  if (!Number.isSafeInteger(packages) || packages < 1 || packages > limits.maxPackages)
    errors.packageCount = 'Số kiện phải là số nguyên dương trong giới hạn cho phép.';
  if (draft.trackingNo.trim().length > limits.maxTrackingLength) errors.trackingNo = 'Mã vận đơn/chuyến xe quá dài.';
  if (draft.discountReason.trim().length > limits.maxReasonLength) errors.discountReason = 'Lý do giảm phí quá dài.';
  if (amounts.valid && amounts.amounts.discountValue > 0) {
    if (!canDiscount) errors.discount = 'Tài khoản chưa có quyền giảm phí vận chuyển.';
    if (!draft.discountReason.trim()) errors.discountReason = 'Nhập lý do giảm phí vận chuyển.';
  }
  if (!draft.confirmed) errors.confirmed = 'Cần đối chiếu trước khi xác nhận bàn giao.';
  return errors;
}
const styles = StyleSheet.create({
  heading: {marginTop: 8, marginBottom: 4},
  row: {flexDirection: 'row', gap: 8, alignItems: 'stretch'},
  choice: {flex: 1, minHeight: 44, padding: 10, justifyContent: 'center', alignItems: 'center',
    borderRadius: 9, borderWidth: 1, borderColor: HN_UI.border, backgroundColor: HN_UI.surface},
  selected: {backgroundColor: HN_UI.selected, borderColor: HN_UI.primary},
  choiceText: {fontSize: 13, lineHeight: 19, color: HN_UI.textLink, textAlign: 'center'},
  total: {padding: 14, gap: 12, borderWidth: 1, borderColor: HN_UI.border,
    borderRadius: 12, backgroundColor: HN_UI.surface},
  totalRow: {flexDirection: 'row', justifyContent: 'space-between', gap: 16},
  totalLabel: {flex: 1, color: HN_UI.textSecondary, fontSize: 13, lineHeight: 20},
  totalValue: {flexShrink: 1, color: HN_UI.textPrimary, fontSize: 14, lineHeight: 21, textAlign: 'right'},
});
const money = (value: number | undefined) => value === undefined ? '—'
  : `${new Intl.NumberFormat('vi-VN').format(value)} đ`;

/** Presentation only; the caller owns authenticated capability, snapshot and receipt. */
export function ShippingDetailsForm({document, draft, limits, carrierTypes, canDiscount,
  eligible, eligibilityMessage, busy = false, unresolved = false, onChange, onConfirm, onBack}: {
  document: {number: string; warehouseName: string; recipient: string | null; address: string | null};
  draft: ShippingDetailsDraft;
  limits: ShippingDetailsLimits;
  carrierTypes: readonly ('INTERNAL' | 'EXTERNAL')[];
  canDiscount: boolean;
  eligible: boolean;
  eligibilityMessage?: string;
  busy?: boolean;
  unresolved?: boolean;
  onChange: (patch: Partial<ShippingDetailsDraft>) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const quote = shippingAmounts(draft, limits.maxFeeVnd);
  const errors = shippingDetailsErrors(draft, limits, carrierTypes, canDiscount);
  const locked = busy || unresolved;
  const allowed = eligible && !locked && Object.keys(errors).length === 0;
  return <P04Frame assetPack appearance="warehouse" title="Bàn giao vận chuyển" onBack={onBack}
    footer={<P04Action label={unresolved ? 'Chờ đối soát kết quả' : 'Xác nhận bàn giao'}
      loading={busy} disabled={!allowed} onPress={() => {if (allowed) onConfirm();}}/>}>
    <P05SourceField label="Phiếu xuất" value={document.number}/>
    <P05SourceField label="Kho xuất" icon="warehouse" value={document.warehouseName}/>
    <P05SourceField label="Người nhận hàng" icon="user" value={document.recipient ?? 'Chưa có trên phiếu'}/>
    <P05SourceField label="Địa chỉ giao hàng" icon="pin" value={document.address ?? 'Chưa có trên phiếu'}/>
    {!eligible && <P04Info title="Chưa thể bàn giao">{eligibilityMessage ?? 'Phiếu chưa đủ điều kiện bàn giao.'}</P04Info>}
    {unresolved && <P04Info title="Cần đối soát yêu cầu đã gửi">Thông tin và yêu cầu gốc vẫn được giữ. Chưa gửi lần mới.</P04Info>}
    <Text style={[p04.h2, styles.heading]}>Thông tin vận chuyển</Text>
    <View accessibilityRole="radiogroup" style={styles.row}>
      {carrierTypes.map(type => <Pressable key={type} accessibilityRole="radio"
        accessibilityLabel={type === 'INTERNAL' ? 'Xe nội bộ' : 'Đơn vị bên ngoài'}
        accessibilityState={{checked: draft.carrierType === type, disabled: locked}}
        disabled={locked} onPress={() => onChange({carrierType: type})}
        style={[styles.choice, draft.carrierType === type && styles.selected]}>
        <Text style={styles.choiceText}>{type === 'INTERNAL' ? 'Xe nội bộ' : 'Đơn vị bên ngoài'}</Text>
      </Pressable>)}
    </View>
    <Input label="Đơn vị vận chuyển *" value={draft.carrierName} editable={!locked}
      maxLength={limits.maxNameLength} onChangeText={carrierName => onChange({carrierName})}/>
    <Input label="Người nhận bàn giao *" value={draft.receiverName} editable={!locked}
      maxLength={limits.maxNameLength} onChangeText={receiverName => onChange({receiverName})}/>
    <Input label="Số kiện *" value={draft.packageCount} keyboardType="number-pad" editable={!locked}
      onChangeText={packageCount => onChange({packageCount})}/>
    <Input label="Vận đơn / Chuyến xe" value={draft.trackingNo} editable={!locked}
      maxLength={limits.maxTrackingLength} onChangeText={trackingNo => onChange({trackingNo})}/>
    <Text style={[p04.h2, styles.heading]}>Phí vận chuyển và chiết khấu</Text>
    <Input label="Phí vận chuyển (đ) *" value={draft.fee} keyboardType="number-pad" editable={!locked}
      errorText={draft.fee ? errors.fee : undefined} onChangeText={fee => onChange({fee})}/>
    <View accessibilityRole="radiogroup" style={styles.row}>
      {(['PERCENT', 'AMOUNT'] as const).map(kind => <Pressable key={kind}
        accessibilityRole="radio" accessibilityLabel={kind === 'PERCENT' ? 'Giảm theo phần trăm' : 'Giảm theo số tiền'}
        accessibilityState={{checked: draft.discountKind === kind, disabled: locked || !canDiscount}}
        disabled={locked || !canDiscount} onPress={() => onChange({discountKind: kind})}
        style={[styles.choice, draft.discountKind === kind && styles.selected]}>
        <Text style={styles.choiceText}>{kind === 'PERCENT' ? 'Phần trăm (%)' : 'Số tiền (đ)'}</Text>
      </Pressable>)}
    </View>
    <Input label={draft.discountKind === 'PERCENT' ? 'Chiết khấu (%)' : 'Chiết khấu (đ)'}
      value={draft.discount} keyboardType={draft.discountKind === 'PERCENT' ? 'decimal-pad' : 'number-pad'}
      editable={!locked && canDiscount} errorText={draft.discount ? errors.discount : undefined}
      helperText={!canDiscount ? 'Tài khoản chưa có quyền giảm phí vận chuyển.' : undefined}
      onChangeText={discount => onChange({discount})}/>
    <Input label="Lý do giảm phí" value={draft.discountReason} editable={!locked && canDiscount}
      maxLength={limits.maxReasonLength} multiline numberOfLines={2}
      onChangeText={discountReason => onChange({discountReason})}/>
    <View style={styles.total}>
      {([['Phí ban đầu', quote.valid ? quote.amounts.feeVnd : undefined],
        ['Giảm phí', quote.valid ? quote.amounts.discountVnd : undefined],
        ['Phí còn lại', quote.valid ? quote.amounts.netFeeVnd : undefined]] as const).map(([label, amount]) =>
        <View key={label} style={styles.totalRow}><Text style={styles.totalLabel}>{label}</Text>
          <Text style={styles.totalValue}>{money(amount)}</Text></View>)}
    </View>
    <Checkbox label="Đã đối chiếu phiếu, hàng hóa và người nhận bàn giao"
      checked={draft.confirmed} disabled={locked} onToggle={() => onChange({confirmed: !draft.confirmed})}/>
  </P04Frame>;
}
