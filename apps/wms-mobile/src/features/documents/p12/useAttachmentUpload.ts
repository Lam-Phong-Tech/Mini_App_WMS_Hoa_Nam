import { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureSessionScope,
  isSessionScopeCurrent,
  subscribeSession,
} from '../../../auth/session';
import { AppError, messageForUser, toAppError } from '../../../errors/AppError';
import { pickP12Attachment } from '../../../native/p12AttachmentPicker';
import { getAppStorage } from '../../../storage/storage';
import { createP03RequestId } from '../../../services/wms/p03Drafts';
import { uploadJournalKey } from '../../warranty/p18UploadJournal';
import {
  hashAttachmentFile,
  uploadOwnerAttachment,
  reconcileOwnerAttachment,
  type OwnerAttachmentOwner,
} from '../../../services/wms/warrantyWrite';
import {
  documentUploadMimes,
  validateDocumentSelection,
  type DocumentSelection,
} from './attachmentUploadPolicy';

type Proof = { key: string; sha256: string };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
type Scope = ReturnType<typeof captureSessionScope>;
function journalKey(
  owner: OwnerAttachmentOwner,
  parentId: string,
  warehouseId: string,
  scope: Scope,
): string {
  if (
    ![parentId, warehouseId, scope.userId, scope.authSessionId].every(
      v => typeof v === 'string' && uuid.test(v),
    ) ||
    scope.warehouseId !== warehouseId
  )
    throw new Error('Chưa xác minh phiên, kho hoặc mã chứng từ để tải tệp.');
  // The existing warranty media screen must see this same pending request
  // after navigation; a second UI must not create a fresh upload identity.
  if (owner === 'warranty') return uploadJournalKey(parentId, scope)!;
  return (
    'owner-attachment-pending/v1/' +
    [scope.userId, scope.authSessionId, warehouseId, owner, parentId].join('/')
  );
}
function readJournal(key: string): Proof[] {
  const raw = getAppStorage().getString(key);
  if (raw === undefined) return [];
  const rows: unknown = JSON.parse(raw);
  if (
    !Array.isArray(rows) ||
    rows.some(
      row => !row || !uuid.test(row.key) || !/^[a-f0-9]{64}$/.test(row.sha256),
    )
  )
    throw new Error('Chưa đọc được yêu cầu tải tệp đang chờ đối chiếu.');
  return rows.map(row => ({ key: row.key, sha256: row.sha256 }));
}
/** Store operation identity only: no names, bytes, paths or credentials. */
function writeJournal(key: string, rows: readonly Proof[]) {
  const value = JSON.stringify(
    rows.map(row => ({ key: row.key, sha256: row.sha256 })),
  );
  getAppStorage().setString(key, value);
  if (getAppStorage().getString(key) !== value)
    throw new Error('Chưa lưu được yêu cầu tải tệp để đối chiếu.');
}
export interface AttachmentUploadProps {
  readonly owner: OwnerAttachmentOwner;
  readonly parentId: string;
  readonly warehouseId: string;
  readonly enabled?: boolean;
  readonly onUploaded: () => void;
  readonly onBusyChange?: (busy: boolean) => void;
}
interface UploadState {
  binding: string;
  selected?: DocumentSelection;
  unknown: readonly Proof[];
  phase: 'idle' | 'picking' | 'hashing' | 'uploading' | 'reconciling';
  error?: string;
  notice?: string;
  blocked?: boolean;
}
export function useAttachmentUpload(
  props: AttachmentUploadProps,
  deps: { pick?: typeof pickP12Attachment } = {},
) {
  const { owner, parentId, warehouseId, enabled = true } = props;
  const [, revise] = useState(0);
  const scope = captureSessionScope();
  const binding = [
    owner,
    parentId,
    warehouseId,
    scope.userId,
    scope.authSessionId,
    scope.warehouseId,
    scope.generation,
  ].join('/');
  const activeBinding = useRef(binding);
  activeBinding.current = binding;
  const mounted = useRef(true),
    epoch = useRef(0),
    latch = useRef(false);
  const controller = useRef<AbortController | undefined>(undefined);
  const operationScope = useRef<Scope | undefined>(undefined);
  const proofs = useRef<Proof[]>([]);
  const callbacks = useRef(props);
  callbacks.current = props;
  const [state, setState] = useState<UploadState>({
    binding,
    phase: 'idle',
    unknown: [],
  });
  useEffect(
    () =>
      subscribeSession(() => {
        if (
          operationScope.current &&
          !isSessionScopeCurrent(operationScope.current)
        )
          controller.current?.abort();
        revise(n => n + 1);
      }),
    [],
  );
  useEffect(() => {
    const epochs = epoch;
    mounted.current = true;
    epochs.current++;
    latch.current = false;
    callbacks.current.onBusyChange?.(false);
    let unknown: Proof[] = [],
      error: string | undefined;
    try {
      unknown = readJournal(
        journalKey(owner, parentId, warehouseId, captureSessionScope()),
      );
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Chưa đọc được yêu cầu tải tệp.';
    }
    proofs.current = unknown;
    setState({
      binding,
      phase: 'idle',
      unknown,
      error,
      blocked: Boolean(error),
    });
    return () => {
      mounted.current = false;
      epochs.current++;
      controller.current?.abort();
      controller.current = undefined;
      callbacks.current.onBusyChange?.(false);
    };
  }, [binding, owner, parentId, warehouseId]);
  const visible =
    state.binding === binding
      ? state
      : { binding, phase: 'idle' as const, unknown: [] };
  const busy = visible.phase !== 'idle';
  const accepts = useCallback(
    (captured: Scope, ticket: number, bound: string) =>
      mounted.current &&
      epoch.current === ticket &&
      activeBinding.current === bound &&
      isSessionScopeCurrent(captured),
    [],
  );
  const begin = () => {
    if (!enabled || latch.current || state.binding !== binding || state.blocked)
      return undefined;
    const captured = captureSessionScope();
    if (
      captured.warehouseId !== warehouseId ||
      !isSessionScopeCurrent(captured)
    )
      return undefined;
    const next = new AbortController();
    controller.current = next;
    operationScope.current = captured;
    latch.current = true;
    callbacks.current.onBusyChange?.(true);
    return { captured, ticket: epoch.current, bound: binding, abort: next };
  };
  const choose = async () => {
    if (proofs.current.length) return;
    const operation = begin();
    if (!operation) return;
    const current = () =>
      accepts(operation.captured, operation.ticket, operation.bound);
    setState(s => ({
      ...s,
      phase: 'picking',
      error: undefined,
      notice: undefined,
    }));
    try {
      const selected = await (deps.pick ?? pickP12Attachment)(
        documentUploadMimes(owner),
        operation.abort.signal,
      );
      if (!current() || operation.abort.signal.aborted || !selected) return;
      const error = validateDocumentSelection(owner, selected);
      setState(s => ({ ...s, selected: error ? undefined : selected, error }));
    } catch (cause) {
      if (current())
        setState(s => ({
          ...s,
          error:
            cause instanceof Error
              ? cause.message
              : messageForUser(toAppError(cause)),
        }));
    } finally {
      if (current()) {
        latch.current = false;
        controller.current = undefined;
        callbacks.current.onBusyChange?.(false);
        setState(s => ({ ...s, phase: 'idle' }));
      }
    }
  };
  const upload = async () => {
    if (proofs.current.length || !state.selected) return;
    const operation = begin();
    if (!operation) return;
    const current = () =>
      accepts(operation.captured, operation.ticket, operation.bound);
    const selected = state.selected;
    let dispatched = false;
    let key: string | undefined, proof: Proof | undefined;
    setState(s => ({
      ...s,
      phase: 'hashing',
      error: undefined,
      notice: undefined,
    }));
    try {
      const problem = validateDocumentSelection(owner, selected);
      if (problem) throw new Error(problem);
      key = journalKey(owner, parentId, warehouseId, operation.captured);
      const sha256 = await hashAttachmentFile(selected.file);
      if (!current() || operation.abort.signal.aborted) return;
      proof = { key: createP03RequestId(), sha256 };
      await uploadOwnerAttachment(owner, parentId, selected.file, {
        warehouseId,
        expectedScope: operation.captured,
        expectedSha256: sha256,
        idempotencyKey: proof.key,
        signal: operation.abort.signal,
        attachmentType: owner === 'warranty' ? 'OTHER' : 'SOURCE_DOCUMENT',
        beforeDispatch: () => {
          if (!current() || operation.abort.signal.aborted)
            throw new AppError({
              kind: 'cancelled',
              message: 'Đã đóng lượt tải tệp.',
            });
          // Verify durable identity before any network request. A lost response
          // may only be checked using this original key/hash.
          writeJournal(key!, [proof!]);
          proofs.current = [proof!];
          dispatched = true;
          setState(s => ({ ...s, phase: 'uploading', unknown: [proof!] }));
        },
      });
      // Complete the journal for the ORIGINAL scope even when it just became
      // hidden; never clear or publish into a newer owner/parent binding.
      writeJournal(key, []);
      if (!current()) return;
      proofs.current = [];
      setState(s => ({
        ...s,
        selected: undefined,
        unknown: [],
        notice: 'Đã tải tệp lên.',
      }));
      callbacks.current.onUploaded();
    } catch (cause) {
      const error = toAppError(cause);
      // After dispatch, transport/parse/HTTP failures do not prove non-commit.
      // Only the service's verified terminal rejection can settle this proof.
      const verifiedRejected = error.kind === 'http' &&
        error.code === 'P18_UPLOAD_REJECTED_VERIFIED';
      if (dispatched && key && proof && verifiedRejected) {
        try {
          writeJournal(key, []);
        } catch {
          /* Keep the persisted proof for a later check. */
        }
        if (current()) {
          try {
            proofs.current = readJournal(key);
          } catch {
            proofs.current = [proof];
          }
        }
      }
      if (current())
        setState(s => ({
          ...s,
          unknown: [...proofs.current],
          selected: dispatched ? undefined : s.selected,
          error:
            dispatched && proofs.current.length
              ? 'Chưa xác định kết quả tải tệp. Đối chiếu yêu cầu gốc trước khi chọn tệp khác. ' +
                messageForUser(error)
              : verifiedRejected
              ? (error.message &&
                error.message !==
                  'Owner đã xác nhận từ chối upload. Không gửi lại tự động.'
                  ? `${error.message} Có thể chọn tệp khác.`
                  : 'Máy chủ đã từ chối tệp. Có thể chọn tệp khác.')
              : error.code === 'P18_FILE_TOO_LARGE'
              ? 'Tệp vượt giới hạn dung lượng. Chọn tệp nhỏ hơn.'
              : error.code === 'P18_FILE_CHANGED'
              ? 'Tệp đã thay đổi. Chọn lại tệp trước khi tải lên.'
              : messageForUser(error),
        }));
    } finally {
      if (current()) {
        latch.current = false;
        controller.current = undefined;
        callbacks.current.onBusyChange?.(false);
        setState(s => ({ ...s, phase: 'idle' }));
      }
    }
  };
  const reconcile = async () => {
    const proof = proofs.current[0];
    if (!proof) return;
    const operation = begin();
    if (!operation) return;
    const current = () =>
      accepts(operation.captured, operation.ticket, operation.bound);
    setState(s => ({ ...s, phase: 'reconciling', error: undefined, notice: undefined }));
    const clearOrphaned = (notice: string) => {
      writeJournal(
        journalKey(owner, parentId, warehouseId, operation.captured),
        [],
      );
      proofs.current = [];
      setState(s => ({
        ...s,
        unknown: [],
        selected: undefined,
        notice,
      }));
    };
    try {
      const result = await reconcileOwnerAttachment(
        owner,
        parentId,
        proof.key,
        warehouseId,
        proof.sha256,
      );
      if (!current()) return;
      if (result.outcome === 'UNKNOWN') {
        setState(s => ({
          ...s,
          notice:
            'Máy chủ chưa xác định kết quả. Giữ yêu cầu gốc và đối chiếu lại sau.',
        }));
        return;
      }
      clearOrphaned(
        result.outcome === 'SUCCEEDED'
          ? 'Đã đối chiếu tải tệp thành công.'
          : typeof (result.receipt as { message?: unknown } | null)?.message ===
              'string' &&
            String(
              (result.receipt as { message?: unknown } | null)?.message,
            ).trim()
          ? `${String(
              (result.receipt as { message?: unknown }).message,
            ).trim()} Có thể chọn tệp khác.`
          : 'Máy chủ đã từ chối tệp. Có thể chọn tệp khác.',
      );
      if (result.outcome === 'SUCCEEDED') callbacks.current.onUploaded();
    } catch (cause) {
      if (current()) {
        const err = toAppError(cause);
        setState(s => ({ ...s, error: messageForUser(err) }));
      }
    } finally {
      if (current()) {
        latch.current = false;
        controller.current = undefined;
        callbacks.current.onBusyChange?.(false);
        setState(s => ({ ...s, phase: 'idle' }));
      }
    }
  };
  const cancel = () => {
    controller.current?.abort();
    if (!latch.current)
      setState(s => ({
        ...s,
        selected: undefined,
        error: undefined,
        notice: undefined,
      }));
  };
  return { ...visible, busy, choose, upload, reconcile, cancel };
}
