import { P09_INTAKE_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI, UI_KIT_COLORS} from '../../theme/uiKitV3';
import { ScannerNativeText as NativeText } from '../../ui/ScannerNativeText';
/**
 * P09.S02 tiếp nhận theo mẫu đã khóa: xác định sản phẩm, chọn lỗi, ghi chú.
 * Chỉ bổ sung khách hàng khi đã xác định sản phẩm cần tiếp nhận hoặc chọn
 * TEMP_ONLY; không coi trạng thái chưa tra cứu là thiếu dữ liệu khách hàng.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, View } from 'react-native';
import { toAppError, messageForUser } from '../../errors/AppError';
import { useProvinces, useWards } from '../../services/geo/useGeo';
import type { WarrantyCase } from '../../services/wms/types';
import { Box } from '../../ui/Box';
import { Button } from '../../ui/Button';
import { P09Dialog as Dialog } from './P09Presentation';
import {
  P09Frame,
  P09Action,
  P09Card,
  P09Value,
  p09,
} from './P09Presentation';
import { P09_SYMPTOMS, p09Fold } from './p09Symptoms';
import { P09ScanEntry } from './P09ScanEntry';
import type { P09ProductPresentation } from './p09ProductRead';
import { Input } from '../../ui/Input';
import { P04Icon } from '../inbound/P04Icon';

import { Select } from '../../ui/Select';
import { Banner } from '../../ui/Banner';
import { Text } from '../../ui/Text';
import { sanitisePhone } from '../outbound/outboundDraft';
import { fetchDefects, toDefectOptions } from './WarrantyIntakeFlow';
import type { DefectOption } from './warrantyIntake';

import {
  lockedP09Service,
  type P09Service,
  type P09Resolved,
} from '../../services/wms/p09Warranty';
import { useP09Command } from './useP09Command';
import { P09Recovery, P09Error } from './P09Support';
import type { AppError } from '../../errors/AppError';

const DESCRIPTION_DEFECT_PREFIX = 'Bệnh/lỗi: ';

interface WarrantyForm {
  readonly customerName: string;
  readonly customerPhone: string;
  readonly street: string;
  readonly description: string;
  readonly accessoriesReceived: string;
  readonly receivedCondition: string;
  readonly missingCodeReason: string;
  readonly manualProductDescription: string;
}

const initialForm: WarrantyForm = {
  customerName: '',
  customerPhone: '',
  street: '',
  description: '',
  accessoriesReceived: '',
  receivedCondition: '',
  missingCodeReason: 'Mất tem/mã',
  manualProductDescription: '',
};

type FormErrors = Readonly<Record<string, string | undefined>>;

export interface WarrantyIntakeScreenProps {
  /** Mã chuyển từ camera. Nhập tay vẫn dùng cùng màn này như Mini App. */
  initialCode?: string;
  /** Lối "Mất tem/mã" từ danh sách. */
  initialTempOnly?: boolean;
  onBack: () => void;
  onScan: () => void;
  scanAvailable?: boolean;
  onLookup?: (code: string) => void;
  /** Verified owner projection only. Not an assumed resolve-code response field. */
  resolvedPresentation?: P09ProductPresentation;
  loadResolvedPresentation?: (
    resolved: P09Resolved,
  ) => Promise<P09ProductPresentation>;
  onCreated?: (warrantyCase: WarrantyCase) => void;
  onOpenExisting?: (warrantyCase: WarrantyCase) => void;
  /** Điểm tiêm cho test, không gọi WMS. */
  loadDefects?: typeof fetchDefects;
  service?: P09Service;
}

/** Đồng bộ cách Mini App đưa các lỗi đã chọn vào phần mô tả. */
export function mergeDefectSuggestions(
  description: string,
  defectNames: readonly string[],
): string {
  const manualLines = description
    .split('\n')
    .filter(line => !line.trimStart().startsWith(DESCRIPTION_DEFECT_PREFIX));
  const defectLine =
    defectNames.length === 0
      ? ''
      : DESCRIPTION_DEFECT_PREFIX + defectNames.join(', ');
  return [defectLine, ...manualLines].filter(Boolean).join('\n').trimStart();
}

export function composeP09Description(note: string, symptom: string): string {
  return [symptom ? `${DESCRIPTION_DEFECT_PREFIX}${symptom}` : '', note]
    .filter(Boolean)
    .join('\n');
}
function normaliseCustomerPhone(raw?: string | null): string {
  if (!raw) return '';
  const compact = raw.trim().replace(/[\s.-]+/g, '');
  const local = compact.startsWith('+84') ? `0${compact.slice(3)}` : compact;
  return sanitisePhone(local);
}

function resolveDescription(result: P09Resolved): string {
  const reason = result.active_warranty_exists
    ? 'Sản phẩm đang có hồ sơ bảo hành hoạt động.'
    : result.eligible_for_warranty === true
    ? 'Đã xác định đúng serial sản phẩm.'
    : 'Chưa xác minh được điều kiện bảo hành của sản phẩm.';
  return [reason, result.serial_number].filter(Boolean).join(' · ');
}

function validateForm(input: {
  form: WarrantyForm;
  faultText: string;
  rawCode: string;
  tempOnly: boolean;
  resolved?: P09Resolved;
  provinceName?: string;
  wardName?: string;
}): FormErrors {
  const { form, rawCode, tempOnly, resolved, provinceName, wardName } = input;
  const errors: Record<string, string> = {};

  if (!tempOnly) {
    if (rawCode.trim() === '') {
      errors.code = 'Vui lòng nhập hoặc quét mã sản phẩm.';
    } else if (
      !(
        resolved?.eligible_for_warranty === true &&
        resolved.active_warranty_exists === false
      )
    ) {
      errors.code =
        'Vui lòng kiểm tra mã và bảo đảm sản phẩm đủ điều kiện bảo hành.';
    }
  }
  if (!form.customerName.trim() || form.customerName.length > 200) {
    errors.customerName = 'Tên khách hàng bắt buộc, tối đa 200 ký tự.';
  }
  const cleanPhone = form.customerPhone.replace(/\s+/g, '');
  if (!cleanPhone || cleanPhone.length < 10 || cleanPhone.length > 15 || !/^(0|\+84)[0-9]{9,13}$/.test(cleanPhone)) {
    errors.customerPhone = 'Số điện thoại hợp lệ từ 10 - 15 chữ số, bắt đầu bằng 0 hoặc +84.';
  }
  const address = [form.street.trim(), wardName, provinceName]
    .filter(Boolean)
    .join(', ');
  if (address.length > 500) errors.street = 'Địa chỉ tối đa 500 ký tự.';
  if (form.description.trim() === '' && !input.faultText.trim()) {
    errors.description =
      'Vui lòng nhập mô tả yêu cầu hoặc chọn bệnh/lỗi gợi ý.';
  }
  if (form.description.length > 200)
    errors.description = 'Ghi chú tối đa 200 ký tự. Nội dung đang nhập vẫn được giữ.';
  if (form.accessoriesReceived.length > 200)
    errors.accessoriesReceived = 'Phụ kiện kèm theo tối đa 200 ký tự. Nội dung đang nhập vẫn được giữ.';
  if (tempOnly && form.missingCodeReason.trim() === '') {
    errors.missingCodeReason = 'Vui lòng nhập lý do không có mã sản phẩm.';
  }
  if (tempOnly && form.manualProductDescription.trim() === '') {
    errors.manualProductDescription =
      'Vui lòng mô tả đầy đủ sản phẩm khi không có mã.';
  }
  return errors;
}

export function WarrantyIntakeScreen({
  initialCode,
  initialTempOnly,
  onBack,
  onLookup,
  scanAvailable = true,
  resolvedPresentation,
  loadResolvedPresentation,
  onCreated,
  onOpenExisting,
  loadDefects = fetchDefects,
  service = lockedP09Service,
}: WarrantyIntakeScreenProps): React.ReactElement {
  const command = useP09Command(service);
  const mounted = useRef(true),
    resolveEpoch = useRef(0),
    initialChecked = useRef<string | undefined>(undefined);
  const [apiError, setApiError] = useState<AppError>();
  useEffect(() => {
    mounted.current = true;
    const epoch = resolveEpoch;
    return () => {
      mounted.current = false;
      epoch.current++;
    };
  }, []);

  const retained = useMemo(() => intakeDraft(service), [service]);
  const restoredCode = useRef(retained.tempOnly ? undefined : retained.rawCode);
  const autoCustomer = useRef(retained.autoCustomer);
  const [rawCode, setRawCode] = useState(initialCode || retained.rawCode || '');
  const [tempOnly, setTempOnly] = useState(
    initialCode ? false : initialTempOnly ?? retained.tempOnly ?? false,
  );
  const [resolved, setResolved] = useState<P09Resolved | undefined>();
  const [resolving, setResolving] = useState(false);
  const [editingProduct, setEditingProduct] = useState(false);
  const lastResolved = useRef<
    | {
        resolved: P09Resolved;
        rawCode: string;
        presentation?: P09ProductPresentation;
        existingCase?: WarrantyCase;
        context: string;
      }
    | undefined
  >(undefined);
  const [existingCase, setExistingCase] = useState<WarrantyCase>();
  const [productPresentation, setProductPresentation] =
    useState<P09ProductPresentation>();
  const [productReadError, setProductReadError] = useState<string>();
  const projection = productPresentation ?? resolvedPresentation;
  const matchedPresentation =
    !tempOnly &&
    resolved &&
    resolved.item_id === projection?.item_id &&
    resolved.serial_number === projection.serial_number
      ? projection
      : undefined;
  const selectedPresentation: P09ProductPresentation | undefined =
    resolved &&
    !tempOnly &&
    (loadResolvedPresentation || matchedPresentation || existingCase)
      ? matchedPresentation ?? {
          item_id: resolved.item_id,
          serial_number: resolved.serial_number ?? null,
          product_name: null,
        }
      : undefined;

  const [submitError, setSubmitError] = useState<string | undefined>();
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<WarrantyForm>(retained.form ?? initialForm);
  const hasIdentifiedProduct = !!selectedPresentation && !editingProduct;
  const showScanEntry = !tempOnly && !hasIdentifiedProduct;
  const resolvedCustomerName = matchedPresentation?.customer_name?.trim() ?? '';
  const resolvedCustomerPhone = normaliseCustomerPhone(
    matchedPresentation?.customer_phone,
  );
  const showCustomerEntry =
    (tempOnly ||
      (hasIdentifiedProduct &&
        !resolving &&
        resolved?.eligible_for_warranty === true &&
        !resolved.active_warranty_exists)) &&
    (!resolvedCustomerName ||
      !resolvedCustomerPhone ||
      form.customerName !== resolvedCustomerName ||
      form.customerPhone !== resolvedCustomerPhone ||
      !/^(0|\+84)[0-9]{9,13}$/.test(form.customerPhone.replace(/\s+/g, '')));
  const formRef = useRef(form);
  formRef.current = form;
  const [catalogDefects, setCatalogDefects] = useState<readonly DefectOption[]>(
    [],
  );
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => loadDefects())
      .then(page => {
        if (!cancelled) setCatalogDefects(toDefectOptions(page.items));
      })
      .catch(() => {
        if (!cancelled) setCatalogDefects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [loadDefects]);
  const [symptoms, setSymptoms] = useState<readonly string[]>(() => {
      const initial =
        retained.symptoms && retained.symptoms.length > 0
          ? [retained.symptoms[retained.symptoms.length - 1]!]
          : retained.symptom
          ? [retained.symptom]
          : [];
      return initial;
    }),
    [other, setOther] = useState(retained.other ?? ''),
    [symptomPicker, setSymptomPicker] = useState(false),
    [symptomSearch, setSymptomSearch] = useState('');
  const [confirmIntake, setConfirmIntake] = useState(false);
  const [showIntakeExtras, setShowIntakeExtras] = useState(false);
  const [acknowledgedCreate, setAcknowledgedCreate] = useState<string>();
  const verifiedCreate =
    command.phase === 'succeeded' &&
    command.command?.operation === 'CREATE' &&
    command.receipt?.warranty_case_id === command.detail?.warranty_case_id &&
    command.receipt?.version === command.detail?.version &&
    command.receipt?.status === command.detail?.status;
  const showCreated =
    verifiedCreate && command.command?.requestId !== acknowledgedCreate;
  const symptomOptions = useMemo<readonly (readonly [string, string])[]>(() => {
    if (catalogDefects.length > 0) {
      const items = catalogDefects.map(d => [d.id, d.name] as const);
      const hasOtherOption = items.some(
        ([id, name]) => id === 'other' || p09Fold(name) === 'khac',
      );
      return hasOtherOption ? items : [...items, ['other', 'Khác'] as const];
    }
    return P09_SYMPTOMS;
  }, [catalogDefects]);
  const selectedSymptoms = useMemo(() => {
    const matched = symptomOptions.filter(([key]) => symptoms.includes(key));
    return matched.length > 0
      ? matched
      : P09_SYMPTOMS.filter(([key]) => symptoms.includes(key));
  }, [symptomOptions, symptoms]);
  const selectedDefectIds = useMemo<readonly string[]>(
    () =>
      symptomOptions
        .filter(([key]) => symptoms.includes(key))
        .map(([key]) => key)
        .filter(key =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            key,
          ),
        ),
    [symptomOptions, symptoms],
  );
  const hasOther =
    symptoms.includes('other') ||
    selectedSymptoms.some(([, name]) => p09Fold(name) === 'khac');
  const faultText = selectedSymptoms
    .map(([key, name]) =>
      key === 'other' || p09Fold(name) === 'khac' ? other.trim() : name,
    )
    .filter(Boolean)
    .join(', ');
  useEffect(() => {
    const name = matchedPresentation?.customer_name?.trim() ?? '';
    const phone = normaliseCustomerPhone(matchedPresentation?.customer_phone);
    if (!name && !phone) return;
    setForm(current => {
      const customerName = current.customerName || name;
      const customerPhone = current.customerPhone || phone;
      return customerName === current.customerName &&
        customerPhone === current.customerPhone
        ? current
        : { ...current, customerName, customerPhone };
    });
    if (
      matchedPresentation &&
      (!formRef.current.customerName || !formRef.current.customerPhone)
    ) {
      autoCustomer.current = {
        item_id: matchedPresentation.item_id,
        name: formRef.current.customerName ? '' : name,
        phone: formRef.current.customerPhone ? '' : phone,
      };
      retained.autoCustomer = autoCustomer.current;
    }
  }, [matchedPresentation, retained]);
  const provinceState = useProvinces();
  const [province, setProvince] = useState(retained.province ?? '');
  const [ward, setWard] = useState(retained.ward ?? '');
  const wardState = useWards(province);
  useEffect(() => {
    Object.assign(retained, {
      form,
      rawCode,
      tempOnly,
      province,
      ward,
      symptoms,
      other,
    });
  }, [retained, form, rawCode, tempOnly, province, ward, symptoms, other]);

  const provinceOptions = useMemo(
    () =>
      provinceState.items.map(item => ({ value: item.code, label: item.name })),
    [provinceState.items],
  );
  const wardOptions = useMemo(
    () => wardState.items.map(item => ({ value: item.code, label: item.name })),
    [wardState.items],
  );
  const provinceName = provinceOptions.find(
    item => item.value === province,
  )?.label;
  const wardName = wardOptions.find(item => item.value === ward)?.label;
  const updateField = useCallback(
    <Key extends keyof WarrantyForm>(key: Key, value: WarrantyForm[Key]) => {
      if (autoCustomer.current) {
        if (key === 'customerName') autoCustomer.current.name = '';
        if (key === 'customerPhone') autoCustomer.current.phone = '';
      }
      setForm(current => ({ ...current, [key]: value }));
      setErrors(current => ({ ...current, [key]: undefined }));
    },
    [],
  );

  const runResolve = useCallback(
    async (candidate = rawCode) => {
      const code = candidate.trim();
      if (code === '') {
        setErrors(current => ({
          ...current,
          code: 'Vui lòng nhập hoặc quét mã sản phẩm.',
        }));
        return;
      }
      setRawCode(code);
      setTempOnly(false);
      setResolving(true);
      setProductPresentation(undefined);
      setProductReadError(undefined);
      setExistingCase(undefined);
      setSubmitError(undefined);
      setErrors(current => ({ ...current, code: undefined }));
      const epoch = ++resolveEpoch.current;
      const context = service.contextKey();
      try {
        const result = await service.resolve({ raw_code: code });
        if (
          !mounted.current ||
          epoch !== resolveEpoch.current ||
          context !== service.contextKey()
        )
          return;
        setResolved(result);
        const oldCustomer = autoCustomer.current;
        if (oldCustomer) {
          setForm(current => ({
            ...current,
            customerName:
              current.customerName === oldCustomer.name
                ? ''
                : current.customerName,
            customerPhone:
              current.customerPhone === oldCustomer.phone
                ? ''
                : current.customerPhone,
          }));
          autoCustomer.current = undefined;
          retained.autoCustomer = undefined;
        }
        let presentation: P09ProductPresentation | undefined;
        if (loadResolvedPresentation) {
          try {
            presentation = await loadResolvedPresentation(result);
          } catch {
            if (
              mounted.current &&
              epoch === resolveEpoch.current &&
              context === service.contextKey()
            )
              setProductReadError(
                'Chưa đọc được tên sản phẩm. Bạn có thể thử tra cứu lại.',
              );
          }
          if (
            !mounted.current ||
            epoch !== resolveEpoch.current ||
            context !== service.contextKey()
          )
            return;
          if (
            presentation &&
            presentation.item_id === result.item_id &&
            presentation.serial_number === result.serial_number
          ) {
            setProductPresentation(presentation);
            const autoName = presentation.customer_name?.trim() ?? '';
            const autoPhone = normaliseCustomerPhone(presentation.customer_phone);
            if (autoName || autoPhone) {
              setForm(current => {
                const customerName = current.customerName || autoName;
                const customerPhone = current.customerPhone || autoPhone;
                return customerName === current.customerName &&
                  customerPhone === current.customerPhone
                  ? current
                  : { ...current, customerName, customerPhone };
              });
            }
          }
        }
        lastResolved.current = {
          resolved: result,
          rawCode: code,
          presentation,
          context,
        };
        setExistingCase(undefined);
        setEditingProduct(false);
        if (result.active_warranty_exists && result.serial_number) {
          const page = await service.list({
            search: result.serial_number,
            status: 'ALL',
            per_page: 100,
          });
          if (
            mounted.current &&
            epoch === resolveEpoch.current &&
            context === service.contextKey() &&
            !page.meta.hasMore
          ) {
            const matches = page.items.filter(
              row =>
                row.serial_number === result.serial_number &&
                !['RETURNED', 'CANCELLED'].includes(row.status),
            );
            if (matches.length === 1) {
              const detail = await service.detail(matches[0]!.warranty_case_id);
              if (
                !mounted.current ||
                epoch !== resolveEpoch.current ||
                context !== service.contextKey()
              )
                return;
              if (
                detail.item_id !== result.item_id ||
                detail.serial_number !== result.serial_number
              )
                return;
              setExistingCase(detail);
              const pii =
                service.scope().permissions.includes('warranty.pii.view') &&
                !detail.pii_masked;
              const casePresentation = {
                item_id: result.item_id,
                serial_number: result.serial_number ?? null,
                product_name:
                  detail.sku_name ?? presentation?.product_name ?? null,
                customer_name: pii ? detail.customer_name : null,
                customer_phone: pii ? detail.customer_phone : null,
              };
              setProductPresentation(casePresentation);
              if (casePresentation.product_name) setProductReadError(undefined);
              lastResolved.current = {
                resolved: result,
                rawCode: code,
                presentation: casePresentation,
                existingCase: detail,
                context,
              };
            }
          }
        }
      } catch (cause) {
        if (
          !mounted.current ||
          epoch !== resolveEpoch.current ||
          context !== service.contextKey()
        )
          return;
        setApiError(toAppError(cause));
        setResolved(undefined);
        setSubmitError(messageForUser(toAppError(cause)));
      } finally {
        if (
          mounted.current &&
          epoch === resolveEpoch.current &&
          context === service.contextKey()
        )
          setResolving(false);
      }
    },
    [rawCode, service, loadResolvedPresentation, retained],
  );

  // A retained form must re-resolve the original identity before permitting a write.
  useEffect(() => {
    const candidate = initialCode || restoredCode.current;
    if (
      (candidate ?? '').trim() !== '' &&
      !['sending', 'unknown', 'saved-unloaded'].includes(command.phase) &&
      initialChecked.current !== candidate
    ) {
      initialChecked.current = candidate;
      runResolve(candidate).catch(() => undefined);
    }
  }, [initialCode, runResolve, command.phase]);

  const submit = useCallback(async () => {
    if (submitting) return;
    const nextErrors = validateForm({
      form,
      faultText,
      rawCode,
      tempOnly,
      resolved,
      provinceName,
      wardName,
    });
    if (symptoms.length === 0)
      (nextErrors as Record<string, string>).symptom =
        'Vui lòng chọn ít nhất một lỗi tiếp nhận.';
    if (faultText.length > 2000)
      (nextErrors as Record<string, string>).symptom = 'Lỗi tiếp nhận tối đa 2000 ký tự.';
    if (hasOther && !other.trim())
      (nextErrors as Record<string, string>).other =
        'Vui lòng mô tả tình trạng khác.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSubmitError(
        'Vui lòng kiểm tra lại các trường bắt buộc trước khi tạo hồ sơ.',
      );
      return;
    }

    const customerAddress = [form.street.trim(), wardName, provinceName]
      .filter(Boolean)
      .join(', ');
    setSubmitting(true);
    setSubmitError(undefined);
    const context = service.contextKey();
    try {
      await command.owner.confirm(() =>
        service.prepareCreate(
          tempOnly
            ? {
                mode: 'TEMP_ONLY',
                missing_code_reason: form.missingCodeReason,
                manual_product_description: form.manualProductDescription,
              }
            : { mode: 'IDENTIFIED', resolved: resolved! },
          {
            customer_name: form.customerName,
            customer_phone: form.customerPhone,
            description: form.description.trim() || faultText.trim() || null,
            reported_defect: faultText.trim() ? faultText.trim() : null,
            ...(customerAddress ? { customer_address: customerAddress } : {}),
            accessories_received: form.accessoriesReceived,
            received_condition: form.receivedCondition,
            defect_ids: selectedDefectIds,
          },
        ),
      );
    } catch (cause) {
      if (mounted.current && context === service.contextKey()) {
        setApiError(toAppError(cause));
        setSubmitError(messageForUser(toAppError(cause)));
      }
    } finally {
      if (mounted.current && context === service.contextKey())
        setSubmitting(false);
    }
  }, [
    form,
    provinceName,
    rawCode,
    resolved,
    selectedDefectIds,
    faultText,
    symptoms,
    hasOther,
    other,
    submitting,
    tempOnly,
    wardName,
    command.owner,
    service,
  ]);

  const canManage = service.scope().permissions.includes('warranty.manage');
  const intakeLocked =
    command.busy ||
    submitting ||
    ['unknown', 'saved-unloaded'].includes(command.phase);
  const validIntake =
    !Object.keys(
      validateForm({
        form,
        faultText,
        rawCode,
        tempOnly,
        resolved,
        provinceName,
        wardName,
      }),
    ).length &&
    symptoms.length > 0 &&
    faultText.length <= 2000 &&
    (!hasOther || !!other.trim());
  const intakeDisabled =
    !validIntake ||
    !service.canWrite() ||
    !canManage ||
    submitting ||
    resolving ||
    command.busy ||
    !(
      ['idle'].includes(command.phase) ||
      (command.phase === 'failed' &&
        command.receipt?.may_create_new_request === true)
    );
  return (
    <P09Frame
      panel={2}
      onBack={onBack}
      footer={
        <View>
          {intakeDisabled && !submitting && !command.busy && (
            <NativeText
              style={[
                p09.small,
                {
                  textAlign: 'center',
                  marginBottom: 8,
                  color: UI_KIT_COLORS['text.muted'],
                },
              ]}
            >
              {!tempOnly && !hasIdentifiedProduct
                ? 'Cần xác định đúng serial sản phẩm.'
                : symptoms.length === 0 || (hasOther && !other.trim())
                ? 'Vui lòng chọn lỗi tiếp nhận.'
                : !form.customerName.trim() ||
                  !/^(0|\+84)[0-9]{9,13}$/.test(
                    form.customerPhone.replace(/\s+/g, ''),
                  )
                ? 'Vui lòng nhập đầy đủ thông tin khách hàng.'
                : 'Vui lòng kiểm tra lại thông tin tiếp nhận.'}
            </NativeText>
          )}
          <P09Action
            label={submitting ? 'Đang tiếp nhận…' : 'Tiếp nhận bảo hành'}
            trailing={
              <NativeText
                style={{
                  color: intakeDisabled
                    ? UI_KIT_COLORS['action.disabled.fg']
                    : UI_KIT_COLORS['action.primary.fg'],
                  fontSize: 18,
                }}
              >
                →
              </NativeText>
            }
            disabled={intakeDisabled}
            onPress={() => setConfirmIntake(true)}
          />
        </View>
      }
    >
      {!verifiedCreate && (
        <P09Recovery service={service} onOpen={onCreated} onBack={onBack} />
      )}
      {command.phase === 'succeeded' ? (
        <Button
          label="Tiếp nhận hồ sơ khác"
          onPress={() => {
            command.owner.newOperation();
            setForm(initialForm);
            setRawCode('');
            setResolved(undefined);
            setProductPresentation(undefined);
            setProductReadError(undefined);
            setSymptoms([]);
            setOther('');
            setProvince('');
            setWard('');
            setApiError(undefined);
          }}
        />
      ) : null}
      {apiError ? <P09Error error={apiError} onBack={onBack} /> : null}
      {showScanEntry && (
        <P09ScanEntry
          value={rawCode}
          identified={hasIdentifiedProduct}
          locked={intakeLocked || symptomPicker || confirmIntake || showCreated}
          resolving={resolving}
          error={errors.code}
          cameraAvailable={scanAvailable}
          onChange={value => {
            resolveEpoch.current++;
            setResolving(false);
            setRawCode(value);
            setResolved(undefined);
            setProductPresentation(undefined);
            setProductReadError(undefined);
            setApiError(undefined);
            setErrors(current => ({ ...current, code: undefined }));
          }}
          onCheck={() => {
            if (!resolving && !intakeLocked)
              runResolve().catch(() => undefined);
          }}
          onRead={value => {
            setRawCode(value);
            setResolved(undefined);
            setApiError(undefined);
            runResolve(value).catch(() => undefined);
          }}
          onLookup={onLookup ? () => onLookup(rawCode.trim()) : undefined}
        />
      )}
      {hasIdentifiedProduct && selectedPresentation ? (
        <P09Card
          title="1. Xác định sản phẩm"
          icon="box"
          subtitle={
            resolvedCustomerName && resolvedCustomerPhone
              ? 'Đã xác định thiết bị và khách hàng'
              : 'Đã xác định thiết bị từ mã bảo hành'
          }
        >
          <View style={{ gap: 2 }}>
            <P09Value
              table
              inline
              compact
              long
              label="Sản phẩm"
              value={selectedPresentation.product_name}
            />
            <P09Value
              table
              inline
              compact
              label="Serial"
              value={selectedPresentation.serial_number}
            />
            <P09Value
              table
              inline
              compact
              long
              label="Khách hàng"
              value={selectedPresentation.customer_name}
            />
            <P09Value
              table
              inline
              compact
              last
              label="Liên hệ"
              value={selectedPresentation.customer_phone}
            />
          </View>
          {productReadError && (
            <NativeText style={[p09.small, { marginTop: 8 }]}>
              {productReadError}
            </NativeText>
          )}
          <P09Action
            label="Đổi sản phẩm"
            variant="secondary"
            disabled={intakeLocked}
            style={{ marginTop: 12 }}
            onPress={() => {
              resolveEpoch.current++;
              setResolving(false);
              setEditingProduct(true);
            }}
          />
        </P09Card>
      ) : (
        <>
          {tempOnly ? (
            <P09Card
              title="Thông tin sản phẩm"
              icon="box"
              subtitle="Không có mã / mất tem"
            >
              <View style={{ gap: 12 }}>
                <Input
                  editable={!intakeLocked}
                  label="Lý do thiếu mã*"
                  placeholder="Mất tem/mã"
                  value={form.missingCodeReason}
                  maxLength={500}
                  errorText={errors.missingCodeReason}
                  onChangeText={value => updateField('missingCodeReason', value)}
                />
                <Input
                  editable={!intakeLocked}
                  label="Mô tả sản phẩm thủ công*"
                  placeholder="Tên/loại máy, nhãn hiệu, màu sắc, đặc điểm nhận dạng…"
                  value={form.manualProductDescription}
                  maxLength={2000}
                  multiline
                  errorText={errors.manualProductDescription}
                  onChangeText={value =>
                    updateField('manualProductDescription', value)
                  }
                />
                <P09Action
                  label="Nhập/quét mã"
                  variant="secondary"
                  disabled={intakeLocked}
                  onPress={() => {
                    resolveEpoch.current++;
                    setResolved(undefined);
                    setResolving(false);
                    setTempOnly(false);
                    setSubmitError(undefined);
                    setErrors(current => ({ ...current, code: undefined }));
                  }}
                />
              </View>
            </P09Card>
          ) : (
            <P09Action
              label="Không có mã / mất tem"
              variant="secondary"
              disabled={intakeLocked}
              onPress={() => {
                resolveEpoch.current++;
                setResolving(false);
                setResolved(undefined);
                setProductPresentation(undefined);
                setExistingCase(undefined);
                setEditingProduct(false);
                setTempOnly(true);
                setApiError(undefined);
                setSubmitError(undefined);
                setErrors(current => ({ ...current, code: undefined }));
              }}
            />
          )}
        </>
      )}
      {resolved &&
        (!hasIdentifiedProduct ||
          resolved.eligible_for_warranty !== true ||
          resolved.active_warranty_exists) && (
          <Banner
            tone={
              resolved.eligible_for_warranty === true &&
              !resolved.active_warranty_exists
                ? 'success'
                : 'warning'
            }
            title={
              resolved.eligible_for_warranty === true &&
              !resolved.active_warranty_exists
                ? 'Mã đủ điều kiện bảo hành'
                : 'Mã chưa đủ điều kiện'
            }
            message={resolveDescription(resolved)}
          />
        )}
      {showCustomerEntry && (
        <Box card padding="lg" gap="md">
          <Text variant="cardTitle" tone="strong">
            Thông tin khách hàng
          </Text>
          <Input
            editable={!intakeLocked}
            label="Tên khách hàng*"
            placeholder="Nhập tên khách hàng"
            value={form.customerName}
            maxLength={200}
            errorText={errors.customerName}
            onChangeText={value => updateField('customerName', value)}
          />
          <Input
            editable={!intakeLocked}
            label="Số điện thoại*"
            placeholder="Nhập số điện thoại"
            keyboardType="phone-pad"
            maxLength={15}
            value={form.customerPhone}
            errorText={errors.customerPhone}
            onChangeText={value =>
              updateField('customerPhone', sanitisePhone(value))
            }
          />
          <Select
            label="Tỉnh/Thành phố (tùy chọn)"
            placeholder="Chọn tỉnh/thành phố"
            disabledPlaceholder={
              provinceState.phase === 'loading'
                ? 'Đang tải tỉnh/thành…'
                : 'Không tải được tỉnh/thành'
            }
            disabled={provinceState.phase !== 'ready'}
            value={province}
            options={provinceOptions}
            errorText={errors.province ?? provinceState.error?.message}
            onChange={value => {
              setProvince(value);
              setWard('');
              setErrors(current => ({
                ...current,
                province: undefined,
                ward: undefined,
              }));
            }}
            sheetTitle="Chọn tỉnh/thành phố"
          />
          <Select
            label="Phường/Xã (tùy chọn)"
            placeholder="Chọn phường/xã"
            disabledPlaceholder={
              province === ''
                ? 'Chọn tỉnh/thành trước'
                : wardState.phase === 'loading'
                ? 'Đang tải phường/xã…'
                : 'Không tải được phường/xã'
            }
            disabled={province === '' || wardState.phase !== 'ready'}
            value={ward}
            options={wardOptions}
            errorText={errors.ward ?? wardState.error?.message}
            onChange={value => {
              setWard(value);
              setErrors(current => ({ ...current, ward: undefined }));
            }}
            sheetTitle="Chọn phường/xã"
          />
          <Input
            editable={!intakeLocked}
            label="Số nhà, tên đường (tùy chọn)"
            placeholder="Số nhà, tên đường, thôn/xóm…"
            value={form.street}
            maxLength={350}
            errorText={errors.street}
            onChangeText={value => updateField('street', value)}
          />
        </Box>
      )}
      {editingProduct && lastResolved.current && (
        <P09Action
          label="Giữ sản phẩm hiện tại"
          variant="secondary"
          disabled={intakeLocked}
          onPress={() => {
            if (lastResolved.current!.context !== service.contextKey()) return;
            resolveEpoch.current++;
            setResolving(false);
            setResolved(lastResolved.current!.resolved);
            setRawCode(lastResolved.current!.rawCode);
            setProductPresentation(lastResolved.current!.presentation);
            setExistingCase(lastResolved.current!.existingCase);
            setEditingProduct(false);
            setApiError(undefined);
            setSubmitError(undefined);
            setErrors(current => ({ ...current, code: undefined }));
          }}
        />
      )}
      {existingCase && (
        <P09Action
          label={`Mở hồ sơ ${
            existingCase.warranty_case_code ?? existingCase.warranty_case_id
          }`}
          variant="secondary"
          disabled={!onOpenExisting || intakeLocked}
          onPress={() => onOpenExisting?.(existingCase)}
        />
      )}
      <P09Card title="2. Chọn lỗi tiếp nhận" icon="tool" subtitle="Chọn lỗi chính để chuyển thông tin kiểm tra">
        <View style={{ gap: 8 }}>
          <NativeText
            style={[
              p09.small,
              {
                fontSize: 13,
                lineHeight: 20,
                fontWeight: '600',
                color: UI_KIT_COLORS['text.primary'],
              },
            ]}
          >
            Lỗi tiếp nhận{' '}
            <NativeText style={{ color: UI_KIT_COLORS['status.danger.fg'] }}>
              *
            </NativeText>
          </NativeText>
          <P09Action
            label={selectedSymptoms[0]?.[1] ?? 'Chọn tình trạng của thiết bị'}
            variant="secondary"
            accessibilityLabel="Lỗi tiếp nhận"
            disabled={intakeLocked}
            style={{
              minHeight: 52,
              justifyContent: 'space-between',
              backgroundColor: UI_KIT_COLORS['input.bg'],
              borderColor: errors.symptom
                ? UI_KIT_COLORS['input.invalidBorder']
                : UI_KIT_COLORS['input.border'],
              paddingHorizontal: 12,
            }}
            labelStyle={{
              fontSize: 15,
              lineHeight: 22,
              fontWeight: symptoms.length ? '600' : '400',
              color: symptoms.length
                ? UI_KIT_COLORS['text.primary']
                : UI_KIT_COLORS['text.muted'],
              textAlign: 'left',
              flex: 1,
            }}
            trailing={
              <P04Icon
                name="chevron-down"
                size={18}
                color={UI_KIT_COLORS['icon.default']}
              />
            }
            onPress={() => {
              setSymptomSearch('');
              setSymptomPicker(true);
            }}
          />
          <NativeText
            style={[
              p09.small,
              { color: UI_KIT_COLORS['text.muted'], marginTop: 2 },
            ]}
          >
            Chọn một lỗi chính; có thể tìm nhanh theo tên.
          </NativeText>
          {errors.symptom && (
            <NativeText
              accessibilityRole="alert"
              style={{ color: UI_KIT_COLORS['status.danger.fg'] }}
            >
              {errors.symptom}
            </NativeText>
          )}
          {hasOther && (
            <Input
              editable={!intakeLocked}
              label="Mô tả tình trạng khác*"
              labelStyle={{
                color: UI_KIT_COLORS['text.primary'],
                fontWeight: '600',
              }}
              restingBorderColor={UI_KIT_COLORS['input.border']}
              fieldHeight={88}
              inputStyle={{
                textAlignVertical: 'top',
                paddingVertical: 10,
                fontSize: 15,
                lineHeight: 22,
              }}
              helperText={`${other.length}/200`}
              placeholder="Nhập biểu hiện lỗi hoặc tình trạng thiết bị"
              value={other}
              maxLength={200}
              multiline
              errorText={errors.other}
              onChangeText={value => {
                setOther(value);
                setErrors(e => ({ ...e, other: undefined }));
              }}
            />
          )}
        </View>

      </P09Card>
      <P09Card title="3. Thông tin bổ sung" icon="document" subtitle="Không bắt buộc · Ghi nhận khi có thông tin">
        <View style={{ gap: 14 }}>
          <Input
            editable={!intakeLocked}
            label="Ghi chú"
            labelStyle={{
              color: UI_KIT_COLORS['text.primary'],
              fontWeight: '600',
            }}
            restingBorderColor={UI_KIT_COLORS['input.border']}
            accessibilityLabel="Ghi chú"
            inputStyle={{
              textAlignVertical: 'top',
              paddingVertical: 10,
              fontSize: 15,
              lineHeight: 22,
            }}
            fieldHeight={88}
            placeholder="Nhập ghi chú (nếu có)…"
            value={form.description}
            helperText={`${form.description.length}/200`}
            maxLength={form.description.length > 200 ? undefined : 200}
            multiline
            errorText={
              form.description.length > 200
                ? 'Ghi chú tối đa 200 ký tự. Nội dung đang nhập vẫn được giữ.'
                : errors.description
            }
            onChangeText={value => updateField('description', value)}
          />
          <Input
            editable={!intakeLocked}
            label="Phụ kiện kèm theo"
            labelStyle={{
              color: UI_KIT_COLORS['text.primary'],
              fontWeight: '600',
            }}
            restingBorderColor={UI_KIT_COLORS['input.border']}
            helperText={`${form.accessoriesReceived.length}/200`}
            multiline
            fieldHeight={72}
            inputStyle={{
              textAlignVertical: 'top',
              paddingVertical: 10,
              fontSize: 15,
              lineHeight: 22,
            }}
            placeholder="Nhập phụ kiện kèm theo (nếu có)…"
            value={form.accessoriesReceived}
            maxLength={form.accessoriesReceived.length > 200 ? undefined : 200}
            errorText={
              form.accessoriesReceived.length > 200
                ? 'Phụ kiện kèm theo tối đa 200 ký tự. Nội dung đang nhập vẫn được giữ.'
                : errors.accessoriesReceived
            }
            onChangeText={value => updateField('accessoriesReceived', value)}
          />
          <P09Action
            label={
              showIntakeExtras
                ? 'Thu gọn thông tin tiếp nhận'
                : 'Thông tin tiếp nhận khác'
            }
            variant="secondary"
            onPress={() => setShowIntakeExtras(current => !current)}
          />
          {showIntakeExtras && (
            <Input
              editable={!intakeLocked}
              label="Tình trạng khi nhận"
              placeholder="Trầy xước nhẹ, còn nguyên tem…"
              value={form.receivedCondition}
              maxLength={500}
              onChangeText={value => updateField('receivedCondition', value)}
            />
          )}
          {submitError === undefined ? null : (
            <Banner
              tone="danger"
              title="Không thể tạo hồ sơ bảo hành"
              message={submitError}
            />
          )}
        </View>
      </P09Card>
      {symptomPicker && (
        <Dialog
          visible
          title="Chọn lỗi tiếp nhận"
          dismissOnBackdrop={false}
          showCloseButton
          onDismiss={() => setSymptomPicker(false)}
          footer={
            <View style={{ gap: 10 }}>
              <NativeText
                style={{
                  fontSize: 13,
                  color: selectedSymptoms[0] ? HN_UI.primary : HN_UI.textMuted,
                  fontWeight: selectedSymptoms[0] ? '600' : '400',
                }}
              >
                {selectedSymptoms[0]
                  ? `Đang chọn: ${selectedSymptoms[0][1]}`
                  : 'Chọn 1 lỗi tiếp nhận chính'}
              </NativeText>
              <P09Action
                label="Đóng"
                variant="secondary"
                onPress={() => setSymptomPicker(false)}
              />
            </View>
          }
        >
          <Input
            editable={!intakeLocked}
            label="Tìm kiếm"
            accessibilityLabel="Tìm lỗi tiếp nhận"
            placeholder="Tìm lỗi: nguồn, giấy, kết nối..."
            value={symptomSearch}
            onChangeText={setSymptomSearch}
          />
          <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
            {symptomOptions
              .filter(([, name]) =>
                p09Fold(name).includes(p09Fold(symptomSearch)),
              )
              .map(([key, name]) => {
                const checked = symptoms[0] === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked, disabled: intakeLocked }}
                    accessibilityLabel={name}
                    disabled={intakeLocked}
                    onPress={() => {
                      if (intakeLocked) return;
                      setSymptoms([key]);
                      setErrors(e => ({
                        ...e,
                        symptom: undefined,
                        other: undefined,
                      }));
                    }}
                    style={[
                      p09.card,
                      p09.row,
                      { padding: 12, gap: 10, alignItems: 'center' },
                      checked && {
                        backgroundColor: HN_UI.selected,
                        borderColor: HN_UI.primary,
                      },
                    ]}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 2,
                        borderColor: checked ? HN_UI.primary : P09_INTAKE_PAINTS.radioBorder,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {checked ? (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: HN_UI.primary,
                          }}
                        />
                      ) : null}
                    </View>
                    <NativeText
                      style={[
                        p09.text,
                        p09.fill,
                        checked && { fontWeight: '700', color: HN_UI.primary },
                      ]}
                    >
                      {name}
                    </NativeText>
                  </Pressable>
                );
              })}
          </View>
        </Dialog>
      )}
      {showCreated && (
        <Dialog
          visible
          title="Đã tiếp nhận bảo hành"
          message={
            command.detail?.warranty_case_code ??
            command.detail?.warranty_case_id
          }
          onDismiss={() => setAcknowledgedCreate(command.command?.requestId)}
          footer={
            <P09Action
              label="Mở hồ sơ đã lưu"
              disabled={!onCreated}
              onPress={() => {
                setAcknowledgedCreate(command.command?.requestId);
                if (command.detail) onCreated?.(command.detail);
              }}
            />
          }
        >
          <NativeText style={p09.text}>
            Hồ sơ đã được xác nhận. Tồn kho chưa thay đổi.
          </NativeText>
        </Dialog>
      )}
      {verifiedCreate && !showCreated && command.detail && (
        <P09Action
          label="Mở hồ sơ đã lưu"
          variant="secondary"
          disabled={!onCreated}
          onPress={() => onCreated?.(command.detail!)}
        />
      )}
      {confirmIntake && (
        <Dialog
          visible
          title="Xác nhận tiếp nhận · Bước 2/2"
          message={
            tempOnly
              ? 'Tạo hồ sơ tạm cho sản phẩm chưa có mã.'
              : `Tiếp nhận sản phẩm ${resolved?.serial_number || rawCode}.`
          }
          dismissOnBackdrop={false}
          onDismiss={() => setConfirmIntake(false)}
          footer={
            <View style={p09.actionRow}>
              <P09Action
                label="Hủy"
                variant="secondary"
                onPress={() => setConfirmIntake(false)}
                style={p09.fill}
              />
              <P09Action
                label="Tạo hồ sơ bảo hành"
                disabled={!service.canWrite() || !canManage || command.busy}
                onPress={() => {
                  setConfirmIntake(false);
                  submit().catch(() => undefined);
                }}
                style={p09.fill}
              />
            </View>
          }
        >
          <NativeText style={p09.text}>
            {form.customerName} · {form.customerPhone}
          </NativeText>
          <NativeText style={p09.text}>
            {faultText || form.description}
          </NativeText>
        </Dialog>
      )}
    </P09Frame>
  );
}

interface IntakeDraft {
  autoCustomer?: { item_id: string; name: string; phone: string };
  symptom?: string;
  symptoms?: readonly string[];
  other?: string;
  scope: string;
  form?: WarrantyForm;
  rawCode?: string;
  tempOnly?: boolean;
  province?: string;
  ward?: string;
}
const drafts = new WeakMap<P09Service, IntakeDraft>();
function intakeDraft(service: P09Service) {
  let draft = drafts.get(service);
  if (!draft || draft.scope !== service.contextKey()) {
    draft = { scope: service.contextKey() };
    drafts.set(service, draft);
  }
  return draft;
}
