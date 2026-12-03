import {HN_UI} from '../../theme/uiKitV3';
import { P04Text as Text } from './P04Text';
import React, { useContext, useRef, useEffect, useState } from 'react';
import {ScannerTextInput as TextInput} from '../../ui/ScannerTextInput';
import {View} from 'react-native';
import { getActiveSession } from '../../auth/session';
import { P04Icon as AppIcon } from './P04Icon';
import { Input } from '../../ui/Input';
import {
  canContinueToScan,
  setDraftName,
  setDraftWarehouse,
  type InboundDraft,
} from './inboundDraft';
import { useWarehouses, warehouseLabel } from './useWarehouses';
import { P04Frame, P04Action, P04Heading, P04Info, p04 } from './P04Frame';
import {
  fetchP04Suppliers,
} from './p04Directory';
import { P04TypeSelect } from './P04TypeSelect';
import { P04SupplierSelect } from './P04SupplierSelect';
import type { P04SelectViewport } from './P04SelectOverlay';
import type { P04ViewState } from './p04View';
import { KeyboardViewportContext } from '../../ui/Page';
import { generateP04DocumentNo } from '../../services/wms/p03DraftPolicy';
function P04NoteInput({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null),
    reveal = useContext(KeyboardViewportContext),
    overLimit = Array.from(value).length > 200;
  return (
    <TextInput
      ref={input}
      accessibilityLabel="Ghi chú"
      multiline
      scrollEnabled
      invalid={overLimit}
      maxLength={overLimit ? undefined : 200}
      editable={!disabled}
      value={value}
      placeholder="Nhập ghi chú (nếu có)"
      onChangeText={onChange}
      onFocus={() => reveal?.(input.current)}
      style={[
        p04.control,
        {
          minHeight: 74,
          textAlignVertical: 'top',
          paddingVertical: 10,
          fontSize: 14,
          lineHeight: 20,
          color: disabled ? HN_UI.disabledForeground : HN_UI.textPrimary,
          borderColor: overLimit
            ? HN_UI.inputInvalid
            : disabled
              ? HN_UI.border
              : HN_UI.inputBorder,
          backgroundColor: disabled ? HN_UI.disabled : HN_UI.input,
          outlineWidth: 0,
        },
      ]}
    />
  );
}

export interface InboundCreateScreenProps {
  draft: InboundDraft;
  onChange: (draft: InboundDraft) => void;
  onContinue: () => void;
  onBack?: () => void;
  warehouses?: ReturnType<typeof useWarehouses>;
  busy?: boolean;
  locked?: boolean;
  typeLabel?: string;
  documentRef?: string;
  /** TC06: only a newly stamped owner run may use the verified BE code as its name. */
  hideNameField?: boolean;
  viewState?: P04ViewState;
  onViewChange?: (patch: P04ViewState) => void;
  supplierLoader?: typeof fetchP04Suppliers;
  /** Explicit recovery of a retained, unnumbered draft; never a local number. */
  onRequestDocumentNumber?: () => void;
}
export function InboundCreateScreen({
  draft,
  onChange,
  onContinue,
  onBack,
  warehouses,
  busy = false,
  locked = false,
  typeLabel,
  documentRef,
  hideNameField = false,
  viewState,
  onViewChange,
  supplierLoader = fetchP04Suppliers,
  onRequestDocumentNumber,
}: InboundCreateScreenProps): React.ReactElement {
  const requestNumber = hideNameField && !documentRef && !!onRequestDocumentNumber;
  const loaded = useWarehouses({ enabled: !draft.warehouseId && !warehouses }),
    source = warehouses ?? loaded;
  const [selectViewport, setSelectViewport] = useState<P04SelectViewport>();
  useEffect(() => {
    const active = getActiveSession()?.activeWarehouseId;
    const warehouse = warehouses
      ? source.warehouses[0]
      : source.warehouses.find(w => w.id === active);
    if (draft.warehouseId === undefined && warehouse)
      onChange(
        setDraftWarehouse(draft, warehouse.id, warehouseLabel(warehouse)),
      );
  }, [draft, onChange, source.warehouses, warehouses]);
  function field(
    label: string,
    value: string,
    icon: 'home' | 'document' | 'box',
  ) {
    return (
      <View
        testID={label === 'Mã phiếu nhập' ? 'P04.document.number' : undefined}
        style={[p04.field, { gap: 0 }]}
      >
        <Text style={p04.label}>
          {label} <Text style={p04.required}>*</Text>
        </Text>
        <View style={[p04.control, p04.locked, { height: 48, alignItems: 'center' }]}>
          <AppIcon name={icon} color={HN_UI.textLink} size={20} />
          <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
            <Text
              selectable
              style={[
                p04.value,
                {
                  textAlignVertical: 'center',
                  includeFontPadding: false,
                  paddingVertical: 0,
                },
              ]}
            >
              {value}
            </Text>
          </View>
          <AppIcon
            name="lock"
            color={HN_UI.textSecondary}
            size={16}
          />
        </View>
      </View>
    );
  }
  return (
    <P04Frame
      assetPack
      step={1}
      onContentViewport={setSelectViewport}
      initialScrollY={viewState?.scroll?.[1]}
      onScrollPositionChange={y => onViewChange?.({ scroll: { 1: y } })}
      onBack={onBack}
      footer={
        <P04Action
          label={requestNumber ? 'Lấy mã phiếu nhập' : 'Tiếp tục quét mã'}
          trailing={<AppIcon name="arrow" color={HN_UI.onBrand} size={20} />}
          onPress={requestNumber ? onRequestDocumentNumber! : onContinue}
          loading={busy}
          disabled={
            busy ||
            locked ||
            Array.from(draft.note ?? '').length>200 ||
            (requestNumber ? !draft.warehouseId : (
              !draft.inboundCategory ||
              !draft.supplierId ||
              !canContinueToScan(draft)
            ))
          }
        />
      }
    >
      <P04Heading
        title="Thông tin phiếu nhập"
        subtitle="Vui lòng nhập đầy đủ thông tin trước khi quét mã"
      />
      {field(
        'Kho nhập',
        draft.warehouseName ??
          (source.phase === 'loading' && !draft.warehouseId && !warehouses
            ? 'Đang xác minh kho…'
            : 'Chưa xác nhận kho'),
        'home',
      )}
      {source.phase === 'error' && (
        <P04Info title="Chưa xác minh được kho">
          {source.error?.message ?? 'Không thể tải kho nhận.'}
        </P04Info>
      )}
      <View style={[p04.field, { gap: 0 }]}>
        <Text style={p04.label}>
          Loại nhập <Text style={p04.required}>*</Text>
        </Text>
        <P04TypeSelect
          scopeKey={draft.warehouseId}
          viewport={selectViewport}
          value={draft.inboundCategory}
          operationLabel={typeLabel ? 'Nhập hàng' : undefined}
          disabled={
            busy ||
            locked ||
            !!draft.codes.length ||
            !!draft.scanAttempts?.length
          }
          onChange={inboundCategory => onChange({ ...draft, inboundCategory })}
        />
      </View>
      {field(
        'Mã phiếu nhập',
        documentRef ?? (draft.localDocumentRef || generateP04DocumentNo()),
        'document',
      )}
      {!hideNameField ? (
      <View style={[p04.field, { gap: 0, marginHorizontal: 3 }]}>
        <Text style={p04.label}>
          Tên phiếu <Text style={p04.required}>*</Text>
        </Text>
        <Input
          accessibilityLabel="Tên phiếu"
          fieldHeight={48}
          quietFocus
          inputStyle={{ fontSize: 14, fontWeight: '600', color: HN_UI.textPrimary, outlineWidth: 0 }}
          editable={!busy && !locked}
          maxLength={200}
          value={draft.name}
          placeholder="Nhập tên phiếu"
          onChangeText={v => onChange(setDraftName(draft, v))}
          errorText={draft.nameError}
          returnKeyType="next"
          leftAdornment={<AppIcon name="document" color={HN_UI.textLink} size={23} />}
        />
      </View>
      ) : null}
      <View style={[p04.field, { gap: 0 }]}>
        <Text testID="p04-supplier-label" style={p04.label}>Nhà cung cấp <Text style={p04.required}>*</Text></Text>
        <P04SupplierSelect
          warehouseId={draft.warehouseId}
          value={draft.supplierId}
          name={draft.supplierName}
          code={draft.supplierCode}
          disabled={busy || locked}
          loader={supplierLoader}
          viewport={selectViewport}
          onChange={supplier => onChange({...draft, supplierId: supplier?.id, supplierName: supplier?.name, supplierCode: supplier?.code ?? undefined})}
        />
      </View>
      <View style={[p04.field, { gap: 0 }]}>
        <Text style={p04.label}>Ghi chú</Text>
        <P04NoteInput
          disabled={busy || locked}
          value={draft.note ?? ''}
          onChange={note => onChange({ ...draft, note })}
        />
        <Text style={[p04.small, { textAlign: 'right', fontSize: 12 }]}>{Array.from(draft.note ?? '').length}/200</Text>
        {Array.from(draft.note??'').length>200 ? <Text style={{color:HN_UI.danger}}>Ghi chú tối đa 200 ký tự. Nội dung cũ được giữ nguyên; vui lòng chỉnh trước khi tiếp tục.</Text> : null}
      </View>
      <P04Info title="Lưu ý">
        {
          '• Kiểm tra thông tin trước khi quét mã\n• Scan không làm thay đổi tồn kho\n• Phiếu sẽ được gửi lên Web sau khi kiểm tra'
        }
      </P04Info>
    </P04Frame>
  );
}


