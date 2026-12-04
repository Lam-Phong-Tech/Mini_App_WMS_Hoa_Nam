import { P09_CASE_DETAIL_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import { ScannerNativeText as NativeText } from '../../ui/ScannerNativeText';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppError, toAppError } from '../../errors/AppError';
import {
  lockedP09Service,
  p09CommandReviewsCase,
  type P09Service,
  type P09Case,
  type P09Update,
  type P09Attachment,
  type P09Component,
  type P09Handover,
} from '../../services/wms/p09Warranty';
import type { WarrantyCase } from '../../services/wms/types';
import { fetchPostedWarrantyComponentHistoryPage } from '../../services/wms/warrantyComponentRead';
import {
  Pressable,
  Platform,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { P09Dialog as Dialog } from './P09Presentation';
import { HnHomeIcon } from '../../ui/HnHomeIcon';
import { P04Icon } from '../inbound/P04Icon';
import { useHardwareBack } from '../../app/useHardwareBack';
import {
  P09Frame,
  P09Action,
  P09Card,
  P09Value,
  P09Hero,
  P09Photo,
  P09Status,
  p09,
  p09Date,
  p09Status,
  p09ActorName,
  p09EventActorPresentation,
} from './P09Presentation';
import { useP09Command } from './useP09Command';
import { canEnterP19 } from './p19/p19Entry';
import { useWarrantyTransition } from './useWarrantyTransition';
import { P18HandoverScreen } from './P18HandoverScreen';
import { vietnamDateKey } from '../../time/vietnamTime';
import { useAttachments } from './useAttachments';
import { createP09Pager } from './p09Controller';
import { useProductPhotos } from '../documents/p12/useProductPhotos';
import {
  saveP12Binary,
  cancelP12Save,
  p12SaveMessage,
  p12SaveTitle,
} from '../../native/p12Files';
import { captureSessionScope, isSessionScopeCurrent } from '../../auth/session';
import {ownerUuid} from '../../app/ownerNavigation';
import {
  P09Error,
  P09Recovery,
  P09PageFooter,
  useP09Pager,
} from './P09Support';

import { Box } from '../../ui/Box';
import { Text } from '../../ui/Text';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { P18ViewerScreen } from './P18ViewerScreen';
import { ATTACHMENT_TYPES } from '../../services/wms/warrantyWrite';
import { inferWarrantyAttachmentMimeFromName } from '../documents/p12/attachmentUploadPolicy';
import {
  ATTACHMENT_LIMITS,
  isCaseAnonymized,
  displayPii,
  nextStatuses,
  requiresNote,
  requiresConfirmedDefect,
} from './warrantyPolicy';

const ATTACHMENT_TYPE_OPTIONS = ATTACHMENT_TYPES.map(item => ({
  value: item.value,
  label: item.label,
}));

/** Note table columns; values still grow fully inside the scrollable frame. */
function P09ResultValue({label, value, icon, qualifier}: {
  label: string;
  value?: string | null;
  qualifier?: string;
  icon: string;
}) {
  return (
    <View style={[p09.divider, {paddingVertical: 7}]}>
      <View style={{flexDirection: 'row', alignItems: 'flex-start', gap: 10, minWidth: 0}}>
        <View style={{width: '36%', flexShrink: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 6}}>
          <View style={{width: 20, height: 20, borderRadius: 6, backgroundColor: HN_UI.canvas, alignItems: 'center', justifyContent: 'center'}}>
            <P04Icon name={icon} size={16} color={HN_UI.textMuted} />
          </View>
          <NativeText style={[p09.label, {fontSize: 12, lineHeight: 18, flex: 1, minWidth: 0}]}>
            {label}
          </NativeText>
        </View>
        <View style={{flex: 1, minWidth: 0, gap: 4}}>
          <NativeText selectable style={[p09.text, {fontSize: 13, lineHeight: 19, fontWeight: '500'}]}>
            {displayPii(value) ?? 'Chưa có dữ liệu'}
          </NativeText>
          {qualifier ? <NativeText style={[p09.small, {fontSize: 11, lineHeight: 16}]}>{qualifier}</NativeText> : null}
        </View>
      </View>
    </View>
  );
}

function defaultAttachmentTypeForStatus(status?: string): string {
  if (status === 'CHECKING' || status === 'REPAIRING') return 'DIAGNOSTIC';
  if (status === 'COMPLETED' || status === 'RETURNED') return 'RETURN';
  return 'INTAKE';
}

function attachmentTypeLabel(value?: string | null): string | undefined {
  if (!value) return undefined;
  return ATTACHMENT_TYPES.find(item => item.value === value)?.label ?? value;
}

function formatAttachmentBytes(bytes?: number | null): string | undefined {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return undefined;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

function resolvedAttachmentMime(
  contentType?: string | null,
  fileName?: string | null,
): string {
  const base = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (base && base !== 'application/octet-stream') return base;
  return inferWarrantyAttachmentMimeFromName(fileName ?? '');
}

function isVideoAttachment(file: P09Attachment): boolean {
  const mime = resolvedAttachmentMime(file.content_type, file.file_name);
  return ATTACHMENT_LIMITS.videoTypes.includes(mime);
}

function isViewerPreviewableAttachment(file: P09Attachment): boolean {
  const mime = resolvedAttachmentMime(file.content_type, file.file_name);
  return (
    mime === 'application/pdf' ||
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp'
  );
}

export function stepForStatus(status?: string) {
  return Math.max(
    0,
    ['RECEIVED', 'CHECKING', 'REPAIRING', 'COMPLETED', 'RETURNED'].indexOf(
      status ?? '',
    ),
  ) > 2
    ? 3
    : Math.max(0, ['RECEIVED', 'CHECKING', 'REPAIRING'].indexOf(status ?? ''));
}
function repairOutcomeSummary(
  current: P09Case,
  events: ReadonlyArray<{
    to_status: string | null;
    event_at: string | null;
    message: string | null;
    message_redacted: boolean;
  }>,
) {
  const latestOutcome = [...events]
    .sort((a, b) => (b.event_at ?? '').localeCompare(a.event_at ?? ''))
    .find(event =>
      ['REPAIRING', 'COMPLETED'].includes((event.to_status ?? '').toUpperCase()),
    );
  if (current.free_text_redacted || latestOutcome?.message_redacted)
    return 'Nội dung được ẩn theo quyền';
  return latestOutcome?.message ?? undefined;
}

function transitionBannerCopy(
  fromStatus: string,
  toStatus: string,
  actionLabels: Readonly<Record<string, string>>,
) {
  const fromLabel = actionLabels[fromStatus] ?? p09Status(fromStatus);
  if (toStatus === 'NOTE') {
    return {
      transition: `${fromLabel} → Giữ nguyên trạng thái`,
      title: 'Chỉ thêm ghi chú xử lý',
      description: 'Ghi chú mới được lưu vào lịch sử; trạng thái hồ sơ không đổi.',
    };
  }
  const toLabel = actionLabels[toStatus] ?? p09Status(toStatus);
  const byTarget: Record<string, { title: string; description: string }> = {
    CHECKING: {
      title: 'Chuyển sang Đang kiểm tra',
      description: 'Kỹ thuật viên có thể kiểm tra lỗi và xuất linh kiện sửa chữa.',
    },
    REPAIRING: {
      title: 'Chuyển sang Đang sửa chữa',
      description: 'Hồ sơ tiếp tục sửa chữa và có thể xuất thêm linh kiện.',
    },
    COMPLETED: {
      title: 'Chờ bàn giao',
      description: 'Hồ sơ vẫn mở để bàn giao cho khách hàng.',
    },
    CANCELLED: {
      title: 'Hủy hồ sơ bảo hành',
      description: 'Hồ sơ sẽ đóng lại và không thể cập nhật thêm.',
    },
  };
  return {
    transition: `${fromLabel} → ${toLabel}`,
    ...(byTarget[toStatus] ?? {
      title: toLabel,
      description: 'Thông tin xử lý sẽ được cập nhật theo quy trình.',
    }),
  };
}

export interface WarrantyCaseDetailProps {
  warrantyCase: WarrantyCase;
  onBack: () => void;
  /** Explicit list intent is independent of the document caller's Back route. */
  onReturnToList?: () => void;
  created?: boolean;
  /** Same-scope navigation intent after a verified receipt; not case data. */
  initialTab?: 'info' | 'parts' | 'events';
  service?: P09Service;
  productImage?: ImageSourcePropType;
  /** Already verified P20 owner projections, keyed by exact POSTED document ID. Absent means unknown quantity. */
  componentPresentation?: Readonly<
    Record<
      string,
      {
        number: string;
        postedAt: string;
        lines: readonly { code: string; name: string; quantity: number }[];
      }
    >
  >;
  onIssueComponents?: (c: WarrantyCase) => void;
  onOpenComponent?: (link: P09Component) => void;
  onOpenComponentHistory?: (caseId: string) => void;
  onDownloadAttachment?: (
    file: P09Attachment,
    bytes: Blob,
  ) => void | Promise<void>;
}
export function WarrantyCaseDetail({
  service = lockedP09Service,
  ...props
}: WarrantyCaseDetailProps) {
  const [current, setCurrent] = useState<P09Case>(),
    [error, setError] = useState<AppError>(),
    [reload, setReload] = useState(0);
  const recovery = useP09Command(service),
    priorPhase = useRef(recovery.phase);
  useEffect(() => {
    const was = priorPhase.current;
    priorPhase.current = recovery.phase;
    if (
      was === 'saved-unloaded' &&
      recovery.phase === 'succeeded' &&
      recovery.detail?.warranty_case_id === props.warrantyCase.warranty_case_id
    ) {
      setCurrent(recovery.detail);
      setError(undefined);
    }
  }, [recovery.phase, recovery.detail, props.warrantyCase.warranty_case_id]);
  const context = service.contextKey();
  const verifiedHistoryContext = useRef<{
    context: string; scope: ReturnType<typeof captureSessionScope>;
  } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const readScope = captureSessionScope();
    setCurrent(undefined);
    setError(undefined);
    service
      .detail(props.warrantyCase.warranty_case_id)
      .then(c => {
        if (active && service.contextKey() === context) {
          verifiedHistoryContext.current = c.warranty_case_id === props.warrantyCase.warranty_case_id &&
            isSessionScopeCurrent(readScope) ? {context, scope: readScope} : undefined;
          setCurrent(c);
        }
      })
      .catch(e => {
        if (active && service.contextKey() === context) setError(toAppError(e));
      });
    return () => {
      active = false;
    };
  }, [service, props.warrantyCase.warranty_case_id, reload, context]);
  if (!current)
    return (
      <P09Frame panel={3} onBack={props.onBack}>
        <P09Recovery
          service={service}
          caseId={props.warrantyCase.warranty_case_id}
          onBack={props.onBack}
          onOpen={setCurrent}
        />
        {error ? (
          <>
            <P09Error error={error} onBack={props.onBack} />
            <Button
              label="Tải lại hồ sơ"
              onPress={() => setReload(n => n + 1)}
            />
          </>
        ) : (
          <Text>Đang tải hồ sơ…</Text>
        )}
      </P09Frame>
    );
  return (
    <CanonicalDetail
      key={context + current.warranty_case_id}
      {...props}
      current={current}
      historyReadContext={verifiedHistoryContext.current?.context === context &&
        isSessionScopeCurrent(verifiedHistoryContext.current.scope) ? context : undefined}
      service={service}
      onReload={() => setReload(n => n + 1)}
      onCurrent={setCurrent}
    />
  );
}
function CanonicalDetail({
  current,
  service,
  onCurrent,
  onReload,
  historyReadContext,
  ...props
}: WarrantyCaseDetailProps & {
  current: P09Case;
  service: P09Service;
  onCurrent: (c: P09Case) => void;
  onReload: () => void;
  historyReadContext?: string;
}) {
  const command = useWarrantyTransition(current, service);
  const retained = useMemo(
    () => detailDraft(service, current.warranty_case_id),
    [service, current.warranty_case_id],
  );
  const [tab, setTab] = useState<'info' | 'parts' | 'events'>(
      props.initialTab ?? retained.tab,
    ),
    [updateOpen, setUpdateOpen] = useState(false),
    [handoverOpen, setHandoverOpen] = useState(false),
    [showResult, setShowResult] = useState(false),
    [targetStatus, setTargetStatus] = useState<string>('');
  const [note, setNote] = useState(retained.note),
    [diagnosis, setDiagnosis] = useState(
      retained.diagnosis || current.confirmed_defect || '',
    ),
    [error, setError] = useState<AppError>();
  const [handoverDraft, setHandoverDraft] = useState<P09Handover>(
    retained.handover ?? {
      receiver: '',
      handover_date: vietnamDateKey(Date.now()) ?? '',
      handover_checked: false,
      note: '',
    },
  );
  useEffect(() => {
    retained.handover = handoverDraft;
  }, [retained, handoverDraft]);
  useEffect(() => {
    retained.note = note;
    retained.diagnosis = diagnosis;
  }, [retained, note, diagnosis]);
  useEffect(() => {
    retained.tab = tab;
  }, [retained, tab]);
  const mounted = useRef(true);
  const fileLatch = useRef(false);
  const videoPreviewUrlRef = useRef<string | undefined>(undefined);
  const [fileBusy, setFileBusy] = useState(false),
    [fileNotice, setFileNotice] = useState(false),
    [fileError, setFileError] = useState<AppError>(),
    [attachmentType, setAttachmentType] = useState<string>(() =>
      defaultAttachmentTypeForStatus(current.status),
    ),
    [viewerFile, setViewerFile] = useState<P09Attachment>(),
    [videoPreview, setVideoPreview] = useState<{
      name: string;
      url?: string;
      file: P09Attachment;
      mime: string;
    }>();
  const clearVideoPreview = () => {
    if (
      videoPreviewUrlRef.current &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(videoPreviewUrlRef.current);
      videoPreviewUrlRef.current = undefined;
    }
    setVideoPreview(undefined);
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (fileLatch.current) cancelP12Save();
      if (
        videoPreviewUrlRef.current &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(videoPreviewUrlRef.current);
        videoPreviewUrlRef.current = undefined;
      }
    };
  }, []);
  const pagers = useMemo(
    () => ({
      events: createP09Pager(
        p =>
          service.events(current.warranty_case_id, {
            sort: 'event_at_desc',
            ...p,
          }),
        r => r.event_id,
        service.contextKey,
      ),
      components: createP09Pager(
        p => service.components(current.warranty_case_id, p),
        r => r.component_issue_document_id,
        service.contextKey,
      ),
      files: createP09Pager(
        p => service.attachments(current.warranty_case_id, p),
        r => r.attachment_id,
        service.contextKey,
      ),
    }),
    [service, current.warranty_case_id],
  );
  const events = useP09Pager(pagers.events),
    components = useP09Pager(pagers.components),
    files = useP09Pager(pagers.files);
  const [hydratedPresentation, setHydratedPresentation] =
    useState<WarrantyCaseDetailProps['componentPresentation']>();
  useEffect(() => {
    setHydratedPresentation(undefined);
    if (
      props.componentPresentation ||
      current.capabilities?.posted_component_issues_read !== true ||
      components.items.length === 0
    ) {
      return;
    }
    const captured = captureSessionScope();
    const abort = new AbortController();
    let active = true;
    fetchPostedWarrantyComponentHistoryPage(
      current.warranty_case_id,
      { query: { page: 1 } },
    )
      .then(page => {
        if (!active || abort.signal.aborted || !isSessionScopeCurrent(captured))
          return;
        const mapped: Record<
          string,
          {
            number: string;
            postedAt: string;
            lines: readonly { code: string; name: string; quantity: number }[];
          }
        > = {};
        for (const doc of page.documents) {
          if (doc.detailUnavailable && !doc.documentNumber) continue;
          const lines = doc.detailUnavailable
            ? []
            : doc.lines
                .filter(l => typeof l.quantity === 'number')
                .map(l => ({
                  code: l.skuCode ?? l.id,
                  name: l.skuName ?? 'Linh kiện',
                  quantity: l.quantity!,
                }));
          if (!doc.detailUnavailable && lines.length === 0) continue;
          mapped[doc.id] = {
            number: doc.documentNumber ?? doc.id,
            postedAt: doc.postedAt ?? '',
            lines,
          };
        }
        if (Object.keys(mapped).length > 0) setHydratedPresentation(mapped);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      abort.abort();
    };
  }, [
    props.componentPresentation,
    current.warranty_case_id,
    current.capabilities?.posted_component_issues_read,
    components.items.length,
  ]);
  const effectivePresentation =
    props.componentPresentation ?? hydratedPresentation;
  const detailSkuId =
    typeof current.product_id === 'string'
      ? current.product_id
      : typeof current.sku_id === 'string'
      ? current.sku_id
      : null;
  const skuPhotos = useProductPhotos(
    [detailSkuId],
    service.contextKey(),
    !props.productImage && !!detailSkuId,
  );
  const resolvedProductImage: ImageSourcePropType | undefined = (() => {
    if (props.productImage) return props.productImage;
    const direct =
      current.sku_image_url ?? current.product_image_url ?? current.image_url;
    if (typeof direct === 'string' && /^https:\/\//i.test(direct.trim())) {
      return { uri: direct.trim() };
    }
    const uri = detailSkuId ? skuPhotos[detailSkuId] : undefined;
    return uri ? { uri } : undefined;
  })();
  const p18Attachments = useAttachments(current.warranty_case_id, {
    onUploaded: () => {
      pagers.files.load().catch(() => undefined);
    },
  });
  const canUploadP18 = (() => {
    try {
      const scope = service.scope();
      return (
        !isCaseAnonymized(current) &&
        !current.free_text_redacted &&
        scope.permissions.includes('documents.read') &&
        scope.permissions.includes('warranty.manage')
      );
    } catch {
      return false;
    }
  })();
  const canDownloadP18 = (() => {
    try {
      const scope = service.scope();
      return (
        !isCaseAnonymized(current) &&
        scope.permissions.includes('documents.read') &&
        scope.permissions.includes('warranty.pii.view')
      );
    } catch {
      return false;
    }
  })();
  const handleDownloadAttachment = (file: P09Attachment) => {
    if (fileLatch.current) return;
    fileLatch.current = true;
    setFileError(undefined);
    setFileBusy(true);
    const key = service.contextKey();
    const scope = captureSessionScope();
    const valid = () =>
      mounted.current &&
      key === service.contextKey() &&
      isSessionScopeCurrent(scope);
    service
      .download(file, current.warranty_case_id)
      .then(async bytes => {
        if (!valid()) return;
        if (props.onDownloadAttachment) {
          await props.onDownloadAttachment(file, bytes);
          return;
        }
        const mime =
          resolvedAttachmentMime(bytes.type || file.content_type, file.file_name) ||
          'application/octet-stream';
        await saveP12Binary(
          bytes,
          file.file_name ?? 'tep-' + file.attachment_id,
          mime,
        );
        if (valid()) setFileNotice(true);
      })
      .catch(e => {
        if (mounted.current && key === service.contextKey())
          setFileError(toAppError(e));
      })
      .finally(() => {
        fileLatch.current = false;
        if (valid()) setFileBusy(false);
      });
  };
  const handlePreviewAttachment = (file: P09Attachment) => {
    if (isViewerPreviewableAttachment(file)) {
      setFileError(undefined);
      setViewerFile(file);
      return;
    }
    if (!isVideoAttachment(file) || fileLatch.current) return;
    fileLatch.current = true;
    setFileError(undefined);
    setFileBusy(true);
    const key = service.contextKey();
    const scope = captureSessionScope();
    const valid = () =>
      mounted.current &&
      key === service.contextKey() &&
      isSessionScopeCurrent(scope);
    service
      .download(file, current.warranty_case_id)
      .then(blob => {
        if (!valid()) return;
        const mime =
          resolvedAttachmentMime(blob.type || file.content_type, file.file_name) ||
          'video/mp4';
        if (!blob.size) {
          throw new AppError({
            kind: 'parse',
            message: 'Tệp video trả về trống.',
          });
        }
        const normalizedBlob =
          blob.type && blob.type.split(';')[0].trim().toLowerCase() === mime
            ? blob
            : typeof blob.slice === 'function'
            ? blob.slice(0, blob.size, mime)
            : blob;
        if (videoPreviewUrlRef.current && typeof URL !== 'undefined') {
          URL.revokeObjectURL(videoPreviewUrlRef.current);
          videoPreviewUrlRef.current = undefined;
        }
        const url =
          Platform.OS === 'web' &&
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(normalizedBlob)
            : undefined;
        if (url) videoPreviewUrlRef.current = url;
        setVideoPreview({
          name: file.file_name ?? 'video-' + file.attachment_id,
          url,
          file,
          mime,
        });
      })
      .catch(e => {
        if (mounted.current && key === service.contextKey())
          setFileError(toAppError(e));
      })
      .finally(() => {
        fileLatch.current = false;
        if (valid()) setFileBusy(false);
      });
  };
  useEffect(() => {
    if (
      command.phase === 'succeeded' &&
      command.detail?.warranty_case_id === current.warranty_case_id &&
      command.detail.version > current.version
    ) {
      onCurrent(command.detail);
      setNote('');
      setDiagnosis(command.detail.confirmed_defect ?? '');
      pagers.events.load().catch(() => undefined);
    }
  }, [command.phase, command.detail, current, onCurrent, pagers]);
  const blocked =
    !service.canWrite() ||
    command.busy ||
    !(
      ['idle', 'succeeded'].includes(command.phase) ||
      (command.phase === 'failed' &&
        command.receipt?.may_create_new_request === true)
    ) ||
    !service.scope().permissions.includes('warranty.manage');
  const resultReady =
    command.phase === 'succeeded' &&
    command.command?.operation === 'UPDATE' &&
    command.command.target === current.warranty_case_id &&
    command.detail?.warranty_case_id === current.warranty_case_id &&
    command.receipt?.warranty_case_id === current.warranty_case_id &&
    command.receipt.version === command.detail.version &&
    command.receipt.status === command.detail.status &&
    command.detail.version === current.version;
  const issueContext = service.contextKey();
  const historyEntry = useMemo(() => ({current, context: issueContext,
    readContext: historyReadContext, scope: captureSessionScope(),
    callback: props.onOpenComponentHistory}),
  [current, issueContext, historyReadContext, props.onOpenComponentHistory]);
  const latestHistoryEntry = useRef({entry: historyEntry, command});
  latestHistoryEntry.current = {entry: historyEntry, command};
  const canOpenComponentHistory = () => {
    try {
      const scope = service.scope();
      const parts = pagers.components.snapshot();
      const liveCommand = latestHistoryEntry.current.command;
      const request = liveCommand.owner?.snapshot() ?? liveCommand;
      return latestHistoryEntry.current.entry === historyEntry && mounted.current &&
        !!historyEntry.callback && !!historyReadContext &&
        historyReadContext === service.contextKey() && issueContext === historyReadContext &&
        isSessionScopeCurrent(historyEntry.scope) && scope.actorId === historyEntry.scope.userId &&
        scope.authSessionId === historyEntry.scope.authSessionId && scope.warehouseId === historyEntry.scope.warehouseId &&
        ownerUuid(current.warranty_case_id) && current.warranty_case_id === props.warrantyCase.warranty_case_id &&
        current.capabilities?.posted_component_issues_read === true &&
        scope.permissions.includes('documents.read') && scope.permissions.includes('warranty.component_issue') &&
        !parts.loading && !parts.error && !!parts.meta &&
        !(liveCommand.owner?.busy ?? liveCommand.busy) && ['idle', 'succeeded'].includes(request.phase) && !fileLatch.current;
    } catch {
      return false;
    }
  };
  const canOpenP19 =
    !!props.onIssueComponents &&
    canEnterP19(service, current) &&
    !command.busy &&
    !['unknown', 'saved-unloaded'].includes(command.phase);
  useEffect(() => {
    if (
      resultReady &&
      command.command &&
      retained.seenResult !== command.command.requestId
    ) {
      setUpdateOpen(false);
      setHandoverOpen(false);
      setShowResult(true);
    }
  }, [resultReady, command.command, retained]);
  function leaveResult() {
    retained.seenResult = command.command?.requestId;
    setShowResult(false);
  }
  function back() {
    if (videoPreview) {
      clearVideoPreview();
      return;
    }
    if (viewerFile) {
      setViewerFile(undefined);
      return;
    }
    if (handoverOpen) {
      if (!command.busy) setHandoverOpen(false);
      return;
    }
    if (updateOpen) {
      if (!command.busy) setUpdateOpen(false);
      return;
    }
    if (showResult) {
      leaveResult();
      return;
    }
    props.onBack();
  }
  useHardwareBack(() => {
    if (videoPreview || viewerFile || updateOpen || showResult || handoverOpen) {
      back();
      return true;
    }
    return false;
  });
  function update(values: P09Update) {
    setError(undefined);
    const key = service.contextKey();
    command.run(values).catch(e => {
      if (mounted.current && key === service.contextKey())
        setError(toAppError(e));
    });
  }
  const componentQuantity =
    components.meta &&
    components.items.length > 0 &&
    !components.meta.hasMore &&
    components.items.length === components.meta.total &&
    components.items.every(
      link => effectivePresentation?.[link.component_issue_document_id] && effectivePresentation[link.component_issue_document_id]!.lines.length > 0,
    )
      ? components.items.reduce(
          (total, link) =>
            total +
            effectivePresentation![
              link.component_issue_document_id
            ]!.lines.reduce((n, line) => n + line.quantity, 0),
          0,
        )
      : null;
  const labels: Record<string, string> = {
    CHECKING: 'Kiểm tra',
    REPAIRING: 'Sửa chữa',
    COMPLETED: 'Hoàn tất',
    CANCELLED: 'Hủy hồ sơ',
  };
  useEffect(() => {
    setTargetStatus(
      nextStatuses(current.status).includes('COMPLETED')
        ? 'COMPLETED'
        : nextStatuses(current.status).find(s => s !== 'RETURNED') ?? 'NOTE',
    );
  }, [current.warranty_case_id, current.status]);
  const invalidUpdate =
    !targetStatus ||
    (targetStatus === 'NOTE' && !note.trim()) ||
    (requiresNote(current.status, targetStatus) && !note.trim()) ||
    (requiresConfirmedDefect(current.status, targetStatus) &&
      !diagnosis.trim());
  const closed = ['RETURNED', 'CANCELLED'].includes(current.status);
  const sections = {
    command: (() => {
      const actionLabels: Record<string, string> = {
        NOTE: 'Chỉ ghi chú',
        RECEIVED: 'Tiếp nhận',
        ...labels,
        RETURNED: 'Đã trả',
      };
      const statusOptions = [
        'NOTE',
        ...nextStatuses(current.status).filter(s => s !== 'RETURNED'),
      ];
      const isCancel = targetStatus === 'CANCELLED';
      const needDiagnosis = requiresConfirmedDefect(
        current.status,
        targetStatus,
      );
      const needNote =
        targetStatus === 'NOTE' ||
        requiresNote(current.status, targetStatus);
      const preview = transitionBannerCopy(
        current.status,
        targetStatus,
        actionLabels,
      );
      return (
        <View style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <NativeText style={{ fontSize: 13, fontWeight: '600', color: HN_UI.textPrimary }}>
              Thao tác / Trạng thái tiếp theo *
            </NativeText>
            <View
              accessibilityRole="radiogroup"
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
            >
              {statusOptions.map(option => {
                const checked = targetStatus === option;
                const optionLabel = actionLabels[option] ?? option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ checked, disabled: blocked }}
                    accessibilityLabel={optionLabel}
                    disabled={blocked}
                    onPress={() => setTargetStatus(option)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 44,
                      gap: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: checked ? HN_UI.primary : HN_UI.borderControl,
                      backgroundColor: checked ? HN_UI.selected : HN_UI.surface,
                    }}
                  >
                    <NativeText
                      style={{
                        fontSize: 13,
                        fontWeight: checked ? '700' : '500',
                        color: checked ? HN_UI.primary : HN_UI.textPrimary,
                      }}
                    >
                      {checked ? '◉ ' : '○ '}
                      {optionLabel}
                    </NativeText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {!isCancel ? (
            <View style={{ gap: 6 }}>
              <Input
                label="Kết quả kiểm tra"
                helperText={
                  needDiagnosis
                    ? `Bắt buộc khi chuyển bước · ${diagnosis.length}/200`
                    : `Không bắt buộc · ${diagnosis.length}/200`
                }
                placeholder="Nhập kết quả kiểm tra / chẩn đoán kỹ thuật..."
                value={diagnosis}
                onChangeText={setDiagnosis}
                multiline
                fieldHeight={96}
                maxLength={200}
                editable={!blocked}
                inputStyle={{ textAlignVertical: 'top', paddingVertical: 10, fontSize: 15, lineHeight: 22 }}
              />
            </View>
          ) : null}

          <View style={{ gap: 6 }}>
            <Input
              label="Ghi chú mới / lý do hủy"
              helperText={
                needNote
                  ? `Bắt buộc · ${note.length}/200`
                  : `Không bắt buộc · ${note.length}/200`
              }
              placeholder={
                isCancel
                  ? 'Nhập lý do hủy hồ sơ bảo hành...'
                  : targetStatus === 'COMPLETED'
                  ? 'Mô tả việc đã sửa và tình trạng sau sửa chữa...'
                  : 'Nhập ghi chú xử lý / tình trạng kiểm tra...'
              }
              value={note}
              onChangeText={setNote}
              multiline
              fieldHeight={96}
              maxLength={200}
              editable={!blocked}
              inputStyle={{ textAlignVertical: 'top', paddingVertical: 10, fontSize: 15, lineHeight: 22 }}
            />
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 10,
              backgroundColor: isCancel ? P09_CASE_DETAIL_PAINTS.cancelNoticeSurface : P09_CASE_DETAIL_PAINTS.transitionNoticeSurface,
              borderWidth: 1,
              borderColor: isCancel ? P09_CASE_DETAIL_PAINTS.cancelNoticeBorder : P09_CASE_DETAIL_PAINTS.transitionNoticeBorder,
              borderLeftWidth: 3,
              borderLeftColor: isCancel ? HN_UI.danger : P09_CASE_DETAIL_PAINTS.transitionNoticeAccent,
              borderRadius: 8,
              padding: 10,
            }}
          >
            <HnHomeIcon name="clock" size={18} color={isCancel ? HN_UI.danger : P09_CASE_DETAIL_PAINTS.transitionAndUpdateIcon} />
            <View style={{ flex: 1, gap: 2 }}>
              <NativeText style={{ fontSize: 11, color: HN_UI.textSecondary }}>
                {preview.transition}
              </NativeText>
              <NativeText
                style={{
                  fontSize: 14,
                  fontWeight: '700',
                  color: isCancel ? HN_UI.danger : P09_CASE_DETAIL_PAINTS.transitionNoticeTitle,
                }}
              >
                {preview.title}
              </NativeText>
              <NativeText style={{ fontSize: 12, color: HN_UI.textSecondary }}>
                {preview.description}
              </NativeText>
            </View>
          </View>
          {error && <P09Error error={error} onBack={props.onBack} />}
        </View>
      );
    })(),
    events: (
      <P09Card
        title={`Quá trình xử lý${events.meta ? ` (${events.meta.total})` : ''}`}
      >
        {events.items.map(event => (
          <View
            key={event.event_id}
            style={[p09.row, { alignItems: 'flex-start', paddingVertical: 12 }]}
          >
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 7,
                borderWidth: 3,
                borderColor: HN_UI.border,
                marginTop: 6,
              }}
            />
            <View style={p09.fill}>
              <NativeText style={p09.heading}>
                {event.to_status ? p09Status(event.to_status) : 'Cập nhật'}
              </NativeText>
              <NativeText style={p09.small}>
                {p09Date(event.event_at)}
              </NativeText>
              <NativeText style={p09.small}>
                {p09EventActorPresentation(event.actor).name}
              </NativeText>
              {p09EventActorPresentation(event.actor).qualifier ? (
                <NativeText style={p09.small}>{p09EventActorPresentation(event.actor).qualifier}</NativeText>
              ) : null}
              <P09Value
                table
                label="Chi tiết hoạt động"
                value={
                  event.message_redacted
                    ? 'Nội dung được ẩn theo quyền'
                    : event.message
                }
                long
              />
            </View>
          </View>
        ))}
        {events.meta?.total === 0 && (
          <NativeText style={p09.small}>Chưa có sự kiện.</NativeText>
        )}
        <P09PageFooter pager={pagers.events} onBack={props.onBack} />
      </P09Card>
    ),
    components: (() => {
      const firstOpenableComponent = components.items.find(
        link => link.can_open && link.detail_url,
      );
      return (
        <P09Card>
          <View style={[p09.between, { alignItems: 'center', marginBottom: 4 }]}>
            <NativeText style={[p09.heading, p09.fill]}>
              Linh kiện đã xuất
            </NativeText>
            <View
              style={{
                backgroundColor: P09_CASE_DETAIL_PAINTS.badgeSurface,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
              }}
            >
              <NativeText
                style={{
                  color: HN_UI.primary,
                  fontSize: 12,
                  fontWeight: '600',
                }}
              >
                {components.meta ? `${components.meta.total} phiếu` : '—'}
              </NativeText>
            </View>
          </View>
          <NativeText style={[p09.small, { marginBottom: 12 }]}>
            {components.meta?.total === 0
              ? 'Chưa có linh kiện đã xuất.'
              : componentQuantity !== null
              ? `${componentQuantity} linh kiện trong ${components.meta?.total ?? components.items.length} phiếu đã tải`
              : 'Chưa đủ dữ liệu số lượng linh kiện.'}
          </NativeText>
          {components.items.map(link => {
            const projection =
              effectivePresentation?.[link.component_issue_document_id];
            const linkDocNo = (link as { document_no?: string }).document_no;
            return (
              <View
                key={link.component_issue_document_id}
                style={{ gap: 12, paddingVertical: 12 }}
              >
                <View style={p09.between}>
                  <NativeText style={[p09.heading, p09.fill]}>
                    {projection?.number ??
                      linkDocNo ??
                      link.component_issue_document_id}
                  </NativeText>
                  <NativeText style={p09.small}>Đã xuất</NativeText>
                </View>
                {projection && (
                  <NativeText style={p09.small}>
                    {p09Date(projection.postedAt)}
                  </NativeText>
                )}
                {projection?.lines.map(line => (
                  <View key={line.code} style={[p09.row, p09.divider]}>
                    <View style={p09.fill}>
                      <NativeText style={p09.heading}>{line.code}</NativeText>
                      <NativeText style={p09.small}>{line.name}</NativeText>
                    </View>
                    <NativeText style={p09.text}>{line.quantity}</NativeText>
                  </View>
                ))}
                {link.can_open && props.onOpenComponent ? (
                  <P09Action
                    label="Mở phiếu linh kiện"
                    onPress={() => props.onOpenComponent?.(link)}
                  />
                ) : null}
              </View>
            );
          })}
          {components.meta?.total === 0 && (
            <NativeText style={p09.small}>
              Chưa có phiếu linh kiện đã xuất.
            </NativeText>
          )}
          {props.onOpenComponentHistory ? (
            <P09Action label="Xem lịch sử phiếu linh kiện"
              disabled={!canOpenComponentHistory()}
              onPress={() => {
                if (canOpenComponentHistory()) historyEntry.callback?.(current.warranty_case_id);
              }} />
          ) : null}
          {!props.onOpenComponentHistory && ((props.onOpenComponent && firstOpenableComponent) ||
          components.items.length > 0) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xem lịch sử phiếu linh kiện"
              onPress={() => {
                if (props.onOpenComponent && firstOpenableComponent) {
                  props.onOpenComponent(firstOpenableComponent);
                } else {
                  setTab('events');
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: P09_CASE_DETAIL_PAINTS.linkedDocumentSurface,
                borderWidth: 1,
                borderColor: P09_CASE_DETAIL_PAINTS.linkedDocumentBorder,
                borderRadius: 8,
                paddingVertical: 10,
                marginTop: 8,
              }}
            >
              <NativeText
                style={{
                  color: P09_CASE_DETAIL_PAINTS.linkedDocumentText,
                  fontSize: 14,
                  fontWeight: '600',
                }}
              >
                {props.onOpenComponent && firstOpenableComponent
                  ? 'Mở phiếu linh kiện gần nhất →'
                  : 'Xem lịch sử phiếu linh kiện →'}
              </NativeText>
            </Pressable>
          ) : null}
          <P09PageFooter pager={pagers.components} onBack={props.onBack} />
        </P09Card>
      );
    })(),
    attachments: (
      <Box card padding="lg" gap="md">
        <View style={[p09.between, { alignItems: 'center' }]}>
          <Text variant="cardTitle">
            Tệp đính kèm {files.meta ? `(${files.meta.total})` : ''}
          </Text>
          <View
            style={{
              backgroundColor: HN_UI.selected,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
            }}
          >
            <NativeText
              style={{
                color: HN_UI.textLink,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              {`${p18Attachments.counts.images}/${ATTACHMENT_LIMITS.maxImages} ảnh · ${p18Attachments.counts.videos}/${ATTACHMENT_LIMITS.maxVideos} video`}
            </NativeText>
          </View>
        </View>
        <Text variant="caption" tone="muted">
          Ảnh JPG/PNG/WEBP tối đa 10MB · Video MP4/MOV/WEBM tối đa 300MB (≤ 5 phút).
        </Text>
        {fileError ? <P09Error error={fileError} onBack={props.onBack} /> : null}
        {files.items.map(file => {
          const isVideo = isVideoAttachment(file);
          const canPreview =
            isVideo || isViewerPreviewableAttachment(file);
          const typeLabel = attachmentTypeLabel(file.attachment_type);
          const sizeLabel =
            formatAttachmentBytes(file.file_size_bytes) ??
            (file.file_size_bytes != null
              ? `${file.file_size_bytes} bytes`
              : undefined);
          return (
            <Box
              key={file.attachment_id}
              style={{
                backgroundColor: HN_UI.canvas,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: HN_UI.border,
                padding: 12,
                gap: 8,
              }}
            >
              <View style={[p09.between, { alignItems: 'center' }]}>
                <View style={p09.fill}>
                  <Text numberOfLines={2}>
                    {file.file_name_redacted
                      ? 'Tên tệp được ẩn theo quyền'
                      : file.file_name ?? '—'}
                  </Text>
                </View>
                <View
                  style={{
                    backgroundColor: HN_UI.surface,
                    borderWidth: 1,
                    borderColor: HN_UI.border,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 6,
                  }}
                >
                  <NativeText
                    style={{
                      fontSize: 11,
                      fontWeight: '600',
                      color: HN_UI.textLink,
                    }}
                  >
                    {isVideo ? 'Video' : 'Ảnh/Tài liệu'}
                  </NativeText>
                </View>
              </View>
              <Text variant="caption" tone="muted">
                {[
                  typeLabel,
                  file.content_type,
                  sizeLabel,
                  file.status === 'ACTIVE' ? 'Sẵn sàng' : file.status,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {file.status === 'ACTIVE' && file.can_download && canDownloadP18 ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {canPreview ? (
                    <View style={p09.fill}>
                      <Button
                        label={isVideo ? 'Xem video' : 'Xem'}
                        variant="secondary"
                        disabled={fileBusy}
                        onPress={() => handlePreviewAttachment(file)}
                      />
                    </View>
                  ) : null}
                  <View style={p09.fill}>
                    <Button
                      label="Tải tệp"
                      disabled={fileBusy}
                      onPress={() => handleDownloadAttachment(file)}
                    />
                  </View>
                </View>
              ) : (
                <Text variant="caption" tone="muted">
                  {isCaseAnonymized(current)
                    ? 'Hồ sơ đã ẩn danh; tệp đính kèm không còn khả dụng.'
                    : file.can_download
                    ? 'Cần quyền xem thông tin bảo hành để mở hoặc tải tệp.'
                    : 'Tệp không khả dụng để tải theo quyền hiện tại.'}
                </Text>
              )}
            </Box>
          );
        })}
        {canUploadP18 && !closed ? (
          <Box card padding="md" gap="sm">
            <Text variant="cardTitle">Thêm ảnh và video</Text>
            <Text variant="caption" tone="muted">
              Chọn nhóm tệp và đính kèm ảnh/video minh chứng. Không xoá được tệp đã gửi lên hệ thống.
            </Text>
            <Select
              label="Nhóm tệp đính kèm"
              value={attachmentType}
              options={ATTACHMENT_TYPE_OPTIONS}
              disabled={
                closed ||
                p18Attachments.uploading ||
                !!p18Attachments.reconciling
              }
              onChange={setAttachmentType}
            />
            {p18Attachments.error ? (
              <Text tone="danger">{p18Attachments.error}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={p09.fill}>
                <Button
                  label="Chọn ảnh/video"
                  variant="secondary"
                  disabled={
                    closed ||
                    p18Attachments.uploading ||
                    !!p18Attachments.reconciling
                  }
                  onPress={p18Attachments.addFromLibrary}
                />
              </View>
              <View style={p09.fill}>
                <Button
                  label="Chụp ảnh"
                  variant="secondary"
                  disabled={
                    closed ||
                    p18Attachments.uploading ||
                    !!p18Attachments.reconciling
                  }
                  onPress={p18Attachments.addFromCamera}
                />
              </View>
            </View>
            {p18Attachments.pending.map(item => (
              <View
                key={item.file.uri}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingVertical: 4,
                  borderTopWidth: 1,
                  borderColor: HN_UI.border,
                }}
              >
                <View style={p09.fill}>
                  <Text variant="caption" numberOfLines={2}>
                    {item.file.name}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {[
                      item.isVideo ? 'Video' : 'Ảnh',
                      formatAttachmentBytes(item.bytes),
                      item.seconds ? `${Math.round(item.seconds)}s` : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {p18Attachments.unknown?.some(
                    value => value.uri === item.file.uri,
                  ) ? (
                    <Button
                      label={
                        p18Attachments.reconciling
                          ? 'Đang đối chiếu…'
                          : 'Đối chiếu'
                      }
                      variant="secondary"
                      loading={!!p18Attachments.reconciling}
                      disabled={
                        !!p18Attachments.reconciling || p18Attachments.uploading
                      }
                      onPress={() =>
                        p18Attachments
                          .reconcile(item.file.uri)
                          .catch(() => undefined)
                      }
                    />
                  ) : null}
                  <Button
                    label="Bỏ"
                    variant="secondary"
                    disabled={
                      p18Attachments.uploading ||
                      !!p18Attachments.reconciling ||
                      !!p18Attachments.unknown?.some(
                        value => value.uri === item.file.uri,
                      )
                    }
                    onPress={() => p18Attachments.removePending(item.file.uri)}
                  />
                </View>
              </View>
            ))}
            {p18Attachments.uploading && p18Attachments.progress ? (
              <Text variant="caption" tone="muted">
                {`Đang tải tệp ${p18Attachments.progress.done}/${p18Attachments.progress.total}…`}
              </Text>
            ) : null}
            {p18Attachments.unknown?.length ? (
              <Text tone="muted" variant="caption">
                Có tệp chưa rõ kết quả tải lên. Nhấn “Đối chiếu” để kiểm tra với
                máy chủ và mở khóa tải tệp.
              </Text>
            ) : null}
            {p18Attachments.pending.length > 0 ? (
              <Button
                label={
                  p18Attachments.uploading ? 'Đang tải…' : 'Tải lên tệp đã chọn'
                }
                loading={p18Attachments.uploading}
                disabled={
                  closed ||
                  p18Attachments.uploading ||
                  !!p18Attachments.reconciling ||
                  !!p18Attachments.unknown?.length
                }
                onPress={() =>
                  !closed &&
                  p18Attachments.uploadAll(attachmentType).catch(() => undefined)
                }
              />
            ) : null}
            {p18Attachments.notice ? (
              <Text tone="muted">{p18Attachments.notice}</Text>
            ) : null}
          </Box>
        ) : null}
        {files.meta?.total === 0 ? <Text>Chưa có tệp.</Text> : null}
        <P09PageFooter pager={pagers.files} onBack={props.onBack} />
      </Box>
    ),
  };
  const visibleText = (value?: string | null) =>
    current.free_text_redacted ? 'Nội dung được ẩn theo quyền' : value;
  const summaryFields = (
    <>
      <P09Value table label="Khách hàng" value={current.customer_name} />
      <P09Value table label="Liên hệ" value={current.customer_phone} />
      <P09Value
        table
        label="Lỗi tiếp nhận"
        value={visibleText(current.reported_defect ?? current.description)}
        long
        inline
      />
      <P09Value
        table
        label="Phụ kiện"
        value={visibleText(current.accessories_received)}
        long
        inline
      />
      <P09Value
        table
        label="Ghi chú"
        value={visibleText(current.description)}
        long
        inline
      />
    </>
  );
  const intakeExtras = (
    <P09Card title="Thông tin tiếp nhận khác">
      <P09Value
        table
        label="Tình trạng khi nhận"
        value={visibleText(current.received_condition)}
        long
      />
    </P09Card>
  );
  if (handoverOpen)
    return (
      <P18HandoverScreen
        current={current}
        draft={handoverDraft}
        onChange={setHandoverDraft}
        onBack={back}
        blocked={
          blocked ||
          (command.phase === 'failed' &&
            command.receipt?.error_code === 'STALE_VERSION' &&
            p09CommandReviewsCase(command.command, current))
        }
        busy={command.busy}
        error={error}
        onConfirm={() => {
          setError(undefined);
          const scope = service.contextKey();
          command.handover(handoverDraft).catch(cause => {
            if (mounted.current && scope === service.contextKey())
              setError(toAppError(cause));
          });
        }}
        recovery={
          <>
            {command.phase === 'failed' &&
            command.receipt?.error_code === 'STALE_VERSION' ? (
              <P09Action
                label="Đọc lại phiên bản hồ sơ"
                variant="secondary"
                disabled={command.busy}
                onPress={onReload}
              />
            ) : null}
            <P09Recovery
              service={service}
              caseId={current.warranty_case_id}
              onBack={back}
            />
          </>
        }
      />
    );
  if (viewerFile)
    return (
      <P18ViewerScreen
        name={viewerFile.file_name ?? 'tep-' + viewerFile.attachment_id}
        fileSize={viewerFile.file_size_bytes}
        ownerKey={JSON.stringify([
          service.contextKey(),
          'warranty',
          current.warranty_case_id,
          viewerFile.attachment_id,
          viewerFile.checksum ?? viewerFile.status ?? '',
        ])}
        isCurrent={() => mounted.current && canDownloadP18}
        load={async () => {
          const blob = await service.download(
            viewerFile,
            current.warranty_case_id,
          );
          const mime =
            resolvedAttachmentMime(
              blob.type || viewerFile.content_type,
              viewerFile.file_name,
            ) || 'application/octet-stream';
          return { blob, mime };
        }}
        onDownload={
          !fileBusy && canDownloadP18
            ? () => handleDownloadAttachment(viewerFile)
            : undefined
        }
        onBack={() => setViewerFile(undefined)}
      />
    );
  if (showResult && resultReady)
    return (
      <P09Frame
        panel={4}
        onBack={leaveResult}
        footer={
          <View style={{gap: 10}}>
            <P09Action
              label="Xem hồ sơ"
              fitLabel
              variant="secondary"
              style={{minHeight: 48, paddingVertical: 10}}
              labelStyle={{fontSize: 14, lineHeight: 20}}
              onPress={leaveResult}
            />
            <P09Action
              label="Về danh sách bảo hành"
              fitLabel
              style={{minHeight: 48, paddingVertical: 10}}
              labelStyle={{fontSize: 14, lineHeight: 20}}
              onPress={() => {
                leaveResult();
                (props.onReturnToList ?? props.onBack)();
              }}
            />
          </View>
        }
      >
        <View
          style={{
            backgroundColor: HN_UI.surface,
            borderRadius: 14,
            padding: 14,
            alignItems: 'center',
            gap: 10,
          }}
        >
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              borderWidth: 9,
              borderColor: HN_UI.successBorder,
              backgroundColor: HN_UI.success,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <NativeText style={{ fontSize: 32, lineHeight: 40, color: HN_UI.onBrand }}>
              ✓
            </NativeText>
          </View>
          <NativeText
            style={[
              p09.heading,
              { fontSize: Platform.OS==='web'?24:18, lineHeight: Platform.OS==='web'?32:25, color: Platform.OS==='web'?SCANNER_REFERENCE_COLORS.metadata.warrantyValue:HN_UI.textPrimary },
            ]}
          >
            {current.status === 'RETURNED'
              ? 'Đã bàn giao khách hàng'
              : 'Đã cập nhật kết quả'}
          </NativeText>
          <P09Status status={current.status} />
          <NativeText
            style={[
              p09.text,
              { fontSize: 15, textAlign: 'center', color: HN_UI.textSecondary, paddingHorizontal: 12 },
            ]}
          >
            {current.status === 'COMPLETED'
              ? 'Thiết bị đang chờ bàn giao cho khách hàng theo quy trình.'
              : 'Thông tin xử lý đã được lưu theo hồ sơ.'}
          </NativeText>
        </View>
        <P09Card style={{ paddingVertical: 4 }}>
          <P09ResultValue
            label="Mã hồ sơ"
            value={current.warranty_case_code ?? current.warranty_case_id}
            icon="document"
          />
          <P09ResultValue
            label="Khách hàng"
            value={current.customer_name}
            icon="user"
          />
          <P09ResultValue
            label="Sản phẩm"
            value={current.sku_name ?? current.manual_product_description}
            icon="box"
          />
          <P09ResultValue
            label="Serial"
            value={current.serial_number}
            icon="scan"
          />
          <P09ResultValue
            label={
              current.status === 'RETURNED'
                ? 'Ghi chú bàn giao'
                : 'Kết quả sửa chữa'
            }
            value={
              current.free_text_redacted
                ? 'Nội dung được ẩn theo quyền'
                : String(
                    command.command?.body.note ??
                      current.confirmed_defect ??
                      '',
                  )
            }
            icon="tool"
          />
          <P09ResultValue
            label="Linh kiện đã xuất"
            value={
              components.meta && !components.loading && !components.error &&
              components.meta.total === 0 && !components.meta.hasMore && components.items.length === 0
                ? '0 linh kiện'
                : components.meta
                ? componentQuantity !== null
                  ? `${componentQuantity} linh kiện`
                  : `${components.meta.total} phiếu · Chưa có dữ liệu số lượng`
                : 'Chưa có dữ liệu'
            }
            icon="box"
          />
          <P09ResultValue
            label="Ngày cập nhật"
            value={p09Date(current.updated_at)}
            icon="calendar"
          />
          <P09ResultValue
            label="Người thực hiện"
            value={p09EventActorPresentation(
              [...events.items].sort((a,b)=>(b.event_at ?? '').localeCompare(a.event_at ?? ''))
                .find(event=>event.actor.user_id === command.command?.scope.actorId)?.actor,
            ).name}
            qualifier={p09EventActorPresentation(
              [...events.items].sort((a,b)=>(b.event_at ?? '').localeCompare(a.event_at ?? ''))
                .find(event=>event.actor.user_id === command.command?.scope.actorId)?.actor,
            ).qualifier}
            icon="user"
          />
          <P09ResultValue
            label="Trạng thái"
            value={p09Status(current.status)}
            icon="check"
          />
        </P09Card>
      </P09Frame>
    );
  return (
    <P09Frame
      panel={3}
      onBack={back}
      scrollKey={tab}
      initialScrollY={retained.positions[tab] ?? 0}
      onScrollPositionChange={y => {
        retained.positions[tab] = y;
      }}
      footer={
        <View style={p09.actionRow}>
          <P09Action
            label={
              current.status === 'COMPLETED'
                ? 'Về danh sách bảo hành'
                : tab === 'parts'
                ? 'Thông tin hồ sơ'
                : 'Xem linh kiện'
            }
            variant="secondary"
            style={p09.fill}
            onPress={() => {
              if (current.status === 'COMPLETED') (props.onReturnToList ?? props.onBack)();
              else setTab(tab === 'parts' ? 'info' : 'parts');
            }}
          />
          <P09Action
            label={
              current.status === 'COMPLETED'
                ? 'Bàn giao khách hàng'
                : 'Cập nhật xử lý'
            }
            style={p09.fill}
            disabled={closed || blocked}
            onPress={() => {
              if (closed || blocked) return;
              if (current.status === 'COMPLETED') {
                setHandoverOpen(true);
                return;
              }
              setDiagnosis(d => d || current.confirmed_defect || '');
              setUpdateOpen(true);
            }}
          />
        </View>
      }
    >
      <P09Hero row={current} image={resolvedProductImage} />
      <View accessibilityRole="tablist" style={p09.tabs}>
        {(['info', 'parts', 'events'] as const).map((key, i) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            aria-selected={tab === key}
            accessibilityLabel={['Thông tin', 'Linh kiện', 'Lịch sử'][i]}
            {...(Platform.OS === 'web'
              ? {
                  onKeyDown: (nativeEvent: unknown) => {
                    const event = nativeEvent as {
                      key: string;
                      preventDefault: () => void;
                      currentTarget?: {
                        parentElement?: {
                          querySelectorAll: (
                            s: string,
                          ) => ArrayLike<{ focus: () => void }>;
                        };
                      };
                    };
                    const target = event.currentTarget;
                    const keys = ['info', 'parts', 'events'] as const;
                    if (
                      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                        event.key,
                      )
                    )
                      return;
                    event.preventDefault();
                    const next =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                        ? 2
                        : (i + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
                    setTab(keys[next]!);
                    requestAnimationFrame(() =>
                      target?.parentElement
                        ?.querySelectorAll('[role=tab]')
                        [next]?.focus(),
                    );
                  },
                }
              : {})}
            onPress={() => setTab(key)}
            style={[p09.tab, tab === key && p09.tabActive]}
          >
            <NativeText
              numberOfLines={1}
              style={[
                p09.text,
                {
                  color: tab === key ? HN_UI.textLink : HN_UI.textSecondary,
                  fontWeight: tab === key ? '600' : '400',
                  flexShrink: 1,
                },
              ]}
            >
              {['Thông tin', 'Linh kiện', 'Lịch sử'][i]}
            </NativeText>
            {key !== 'info' && (
              <NativeText
                style={[p09.count, tab === key && p09.countActive]}
              >
                {key === 'parts'
                  ? componentQuantity ?? components.meta?.total ?? '—'
                  : events.meta?.total ?? '—'}
              </NativeText>
            )}
          </Pressable>
        ))}
      </View>
      {closed && (
        <NativeText style={p09.small}>
          Hồ sơ đã đóng · Chỉ xem thông tin
        </NativeText>
      )}
      {tab === 'info' ? (
        <>
          {current.status === 'COMPLETED' && !closed && !blocked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bàn giao khách hàng"
              testID="warranty-handover-shortcut-btn"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: P09_CASE_DETAIL_PAINTS.linkedDocumentSurface,
                borderWidth: 1,
                borderColor: P09_CASE_DETAIL_PAINTS.linkedDocumentBorder,
                borderRadius: 8,
                paddingVertical: 10,
                paddingHorizontal: 16,
                marginHorizontal: 16,
                marginTop: 12,
                marginBottom: 8,
              }}
              onPress={() => setHandoverOpen(true)}
            >
              <NativeText
                style={{
                  color: P09_CASE_DETAIL_PAINTS.linkedDocumentText,
                  fontSize: 14,
                  fontWeight: '600',
                }}
              >
                Bàn giao khách hàng →
              </NativeText>
            </Pressable>
          ) : null}
          <P09Card title="Thông tin tiếp nhận">
            {summaryFields}
          </P09Card>
          <P09Card title="Xử lý sửa chữa">
            <P09Value table label="Chẩn đoán" value={visibleText(current.confirmed_defect)} long inline />
            {/* No dedicated persisted repair-result projection in P09 yet. */}
            <P09Value
              table
              label="Kết quả sửa chữa"
              value={repairOutcomeSummary(current, events.items)}
              long
              inline
            />
          </P09Card>
          <P09Card>
            <View
              style={[p09.between, { alignItems: 'center', marginBottom: 8 }]}
            >
              <NativeText style={[p09.heading, p09.fill]}>
                {`Linh kiện đã xuất (${components.meta?.total === 0 ? 0 : componentQuantity ?? '—'})`}
              </NativeText>
              <View
                style={{
                  backgroundColor: P09_CASE_DETAIL_PAINTS.badgeSurface,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                }}
              >
                <NativeText
                  style={{
                    color: HN_UI.primary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {components.meta
                    ? componentQuantity !== null
                      ? `${componentQuantity} linh kiện`
                      : `${components.meta.total} phiếu`
                    : '—'}
                </NativeText>
              </View>
            </View>
            {components.items
              .flatMap(
                link =>
                  effectivePresentation?.[
                    link.component_issue_document_id
                  ]?.lines ?? [],
              )
              .slice(0, 2)
              .map((line, index) => (
                <View
                  key={line.code + index}
                  style={[p09.card, p09.row, { marginBottom: 8, padding: 10 }]}
                >
                  <P09Photo compact />
                  <View style={p09.fill}>
                    <NativeText style={p09.heading}>{line.code}</NativeText>
                    <NativeText style={p09.small}>{line.name}</NativeText>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <NativeText style={p09.small}>Số lượng</NativeText>
                    <NativeText style={p09.heading}>{line.quantity}</NativeText>
                  </View>
                </View>
              ))}
            {components.meta?.total === 0 ? (
              <NativeText style={p09.small}>
                Chưa có linh kiện đã xuất.
              </NativeText>
            ) : componentQuantity === null ? (
              <NativeText style={p09.small}>
                Chưa đủ dữ liệu số lượng linh kiện.
              </NativeText>
            ) : null}
            <P09Action
              label="Xem tất cả →"
              accessibilityLabel="Xem tất cả →"
              variant="secondary"
              onPress={() => setTab('parts')}
              style={{
                backgroundColor: P09_CASE_DETAIL_PAINTS.linkedDocumentSurface,
                borderColor: P09_CASE_DETAIL_PAINTS.linkedDocumentBorder,
                marginTop: 8,
              }}
              labelStyle={{
                color: P09_CASE_DETAIL_PAINTS.linkedDocumentText,
                fontSize: 14,
                fontWeight: '600',
              }}
            />
          </P09Card>
          {current.handover ? (
            <P09Card title="Thông tin bàn giao">
              <P09Value
                table
                label="Người nhận"
                value={current.handover.receiver}
              />
              <P09Value
                table
                label="Ngày bàn giao"
                value={current.handover.handover_date}
              />
              <P09Value
                table
                label="Đã kiểm tra hoạt động"
                value={
                  current.handover.handover_checked
                    ? 'Đã xác nhận'
                    : 'Chưa xác nhận'
                }
              />
              <P09Value
                table
                label="Ghi chú bàn giao"
                value={
                  current.handover.note_redacted
                    ? 'Nội dung được ẩn theo quyền'
                    : current.handover.note
                }
                long
              />
              <P09Value
                table
                label="Thời điểm BE ghi nhận trả khách"
                value={p09Date(current.handover.returned_at)}
              />
            </P09Card>
          ) : null}
          {intakeExtras}
          {sections.attachments}
        </>
      ) : tab === 'parts' ? (
        <>
          {sections.components}
          <NativeText style={[p09.small, { marginHorizontal: 16, marginTop: 4, marginBottom: 8 }]}>
            Chỉ hiển thị phiếu đã xác nhận xuất. Phiếu dở được theo dõi riêng.
          </NativeText>
          {props.onIssueComponents ? (
            <P09Card title="Tác vụ linh kiện">
              <View style={{ gap: 10 }}>
                <P09Action
                  label="Xuất linh kiện"
                  disabled={!canOpenP19}
                  onPress={() => {
                    if (
                      !canOpenP19 ||
                      issueContext !== service.contextKey() ||
                      !canEnterP19(service, current)
                    )
                      return;
                    props.onIssueComponents?.(current);
                  }}
                />
                <P09Action
                  label="Phiếu dở / Tiếp tục"
                  variant="secondary"
                  disabled={!canOpenP19}
                  onPress={() => {
                    if (
                      !canOpenP19 ||
                      issueContext !== service.contextKey() ||
                      !canEnterP19(service, current)
                    )
                      return;
                    props.onIssueComponents?.(current);
                  }}
                />
              </View>
              <NativeText style={[p09.small, { marginTop: 8 }]}>
                {canOpenP19
                  ? 'Xuất linh kiện trực tiếp; phiếu dở được giữ trong phiên đang làm.'
                  : 'Chỉ xuất linh kiện khi hồ sơ ở trạng thái Đang kiểm tra hoặc Đang sửa.'}
              </NativeText>
            </P09Card>
          ) : null}
        </>
      ) : (
        sections.events
      )}
      {command.phase !== 'idle' &&
        command.phase !== 'succeeded' &&
        !updateOpen && (
          <P09Recovery
            service={service}
            caseId={current.warranty_case_id}
            onBack={props.onBack}
          />
        )}
      {updateOpen && (
        <Dialog
          visible
          title="Cập nhật xử lý"
          showHeader={false}
          showCloseButton
          dismissible={!command.busy}
          dismissOnBackdrop={false}
          onDismiss={() => setUpdateOpen(false)}
          footer={
            <View style={{ gap: 8 }}>
              <NativeText style={{ fontSize: 12, color: HN_UI.textMuted }}>
                {targetStatus === 'CANCELLED'
                  ? 'Nhập lý do hủy hồ sơ trước khi xác nhận.'
                  : requiresConfirmedDefect(current.status, targetStatus)
                  ? 'Nhập kết quả kiểm tra và ghi chú xử lý trước khi xác nhận.'
                  : 'Chọn trạng thái và nhập ghi chú cập nhật.'}
              </NativeText>
              <View style={p09.actionRow}>
                <P09Action
                  label="Hủy"
                  variant="secondary"
                  disabled={command.busy}
                  onPress={() => setUpdateOpen(false)}
                  style={p09.fill}
                />
                <P09Action
                  label={command.busy ? 'Đang lưu…' : 'Xác nhận cập nhật'}
                  disabled={blocked || command.busy || invalidUpdate}
                  style={p09.fill}
                  onPress={() => {
                    if (blocked || command.busy || invalidUpdate) return;
                    const isCancel = targetStatus === 'CANCELLED';
                    update({
                      ...(targetStatus !== 'NOTE'
                        ? { status: targetStatus as P09Update['status'] }
                        : {}),
                      ...(isCancel
                        ? { cancel_reason: note }
                        : note.trim()
                        ? { note }
                        : {}),
                      ...(requiresConfirmedDefect(current.status, targetStatus) ||
                      (!isCancel && diagnosis.trim())
                        ? { confirmed_defect: diagnosis }
                        : {}),
                    });
                  }}
                />
              </View>
            </View>
          }
        >
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: P09_CASE_DETAIL_PAINTS.updateIconSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <HnHomeIcon name="tool" size={18} color={P09_CASE_DETAIL_PAINTS.transitionAndUpdateIcon} />
                </View>
                <NativeText style={{ fontSize: 18, fontWeight: '700', color: HN_UI.textPrimary }}>
                  Cập nhật xử lý
                </NativeText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                onPress={() => setUpdateOpen(false)}
                hitSlop={8}
                style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
              >
                <NativeText style={{ fontSize: 20, fontWeight: '600', color: HN_UI.textSecondary }}>✕</NativeText>
              </Pressable>
            </View>

            <View
              style={{
                backgroundColor: P09_CASE_DETAIL_PAINTS.updateSummarySurface,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: P09_CASE_DETAIL_PAINTS.updateSummaryBorder,
                padding: 12,
                gap: 4,
              }}
            >
              <NativeText style={{ fontSize: 13, fontWeight: '700', color: HN_UI.textPrimary }}>
                {[
                  current.warranty_case_code ?? current.warranty_case_id,
                  visibleText(current.sku_name ?? current.manual_product_description),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </NativeText>
              <NativeText style={{ fontSize: 12, color: HN_UI.textSecondary }}>
                {`Serial: ${visibleText(current.serial_number) || '—'}`}
              </NativeText>
            </View>

            {sections.command}
          </View>
        </Dialog>
      )}
      <Dialog
        visible={fileNotice}
        title={p12SaveTitle}
        message={p12SaveMessage}
        dismissOnBackdrop={false}
        onDismiss={() => setFileNotice(false)}
        footer={<P09Action label="Đóng" onPress={() => setFileNotice(false)} />}
      />
      {videoPreview ? (
        <Dialog
          visible
          title={videoPreview.name}
          dismissOnBackdrop
          onDismiss={clearVideoPreview}
          footer={
            <View style={p09.actionRow}>
              <P09Action
                label="Tải video"
                variant="secondary"
                disabled={fileBusy}
                style={p09.fill}
                onPress={() => handleDownloadAttachment(videoPreview.file)}
              />
              <P09Action
                label="Đóng"
                style={p09.fill}
                onPress={clearVideoPreview}
              />
            </View>
          }
        >
          <View style={{ gap: 10 }}>
            {Platform.OS === 'web' && videoPreview.url ? (
              React.createElement('video', {
                src: videoPreview.url,
                controls: true,
                playsInline: true,
                autoPlay: true,
                style: {
                  width: '100%',
                  maxHeight: 360,
                  borderRadius: 10,
                  backgroundColor: HN_UI.textPrimary,
                },
              })
            ) : (
              <Text variant="caption" tone="muted">
                Thiết bị di động hỗ trợ phát qua trình tải tệp ngoại tuyến. Nhấn “Tải video” để lưu và mở.
              </Text>
            )}
          </View>
        </Dialog>
      ) : null}
    </P09Frame>
  );
}

const detailDrafts = new WeakMap<
  P09Service,
  Map<
    string,
    {
      note: string;
      diagnosis: string;
      tab: 'info' | 'parts' | 'events';
      positions: Partial<Record<'info' | 'parts' | 'events', number>>;
      handover?: P09Handover;
      seenResult?: string;
    }
  >
>();
function detailDraft(service: P09Service, caseId: string) {
  let entries = detailDrafts.get(service);
  if (!entries) {
    entries = new Map();
    detailDrafts.set(service, entries);
  }
  const key = service.contextKey() + caseId;
  let draft = entries.get(key);
  if (!draft) {
    draft = { note: '', diagnosis: '', tab: 'info', positions: {} };
    entries.set(key, draft);
  }
  return draft;
}
