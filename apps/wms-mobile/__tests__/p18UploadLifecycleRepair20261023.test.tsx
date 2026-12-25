jest.mock('../src/services/wms/warrantyWrite', () => ({
  ...jest.requireActual('../src/services/wms/warrantyWrite'),
  hashAttachmentFile: jest.fn().mockResolvedValue('a'.repeat(64)),
  uploadOwnerAttachment: jest.fn(),
  reconcileOwnerAttachment: jest.fn(),
}));
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { useAttachments } from '../src/features/warranty/useAttachments';
import {
  uploadJournalKey,
  readUploadJournal,
  writeUploadJournal,
} from '../src/features/warranty/p18UploadJournal';
import * as write from '../src/services/wms/warrantyWrite';
import * as queries from '../src/services/wms/queries';
import * as picker from '../src/features/warranty/attachmentPicker';
import { AppProviders } from '../src/app/App';
import { Button } from '../src/ui/Button';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { caseRow, envelope, harness, pageMeta } from './fixtures/p09Mock';
import { AppError } from '../src/errors/AppError';
import { setSession, clearSession, captureSessionScope } from '../src/auth/session';
import {
  getAppStorage,
  createStorage,
  createMemoryBackend,
  setAppStorageForTesting,
} from '../src/storage/storage';
const id = (n: number) =>
  '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
let hook!: ReturnType<typeof useAttachments>, tree!: Renderer.ReactTestRenderer;
const load = jest.fn().mockResolvedValue({ items: [] });
const picked = {
  kind: 'picked',
  items: [
    {
      file: {
        uri: 'file://test.jpg',
        name: 'private-name.jpg',
        type: 'image/jpeg',
      },
      bytes: 3,
      isVideo: false,
    },
  ],
};
const pick = jest.fn().mockResolvedValue(picked);
function Harness({ caseId = id(5) }: { caseId?: string }) {
  hook = useAttachments(caseId, { load, pick });
  return null;
}
beforeEach(() => {
  jest.clearAllMocks();
  (write.uploadOwnerAttachment as jest.Mock).mockReset();
  (write.reconcileOwnerAttachment as jest.Mock).mockReset();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({
    accessToken: 'offline',
    userId: id(1),
    authSessionId: id(2),
    activeWarehouseId: id(3),
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  jest.restoreAllMocks();
  clearSession();
});
async function timedOutUpload() {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(
    async (_owner, _caseId, _file, options) => {
      options.beforeDispatch();
      throw new AppError({ kind: 'timeout', message: 'lost' });
    },
  );
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  return hook.unknown![0];
}
const journalBytes = () => getAppStorage().getString(uploadJournalKey(id(5))!);

function uploadReceipt(
  parentId: string,
  options: Parameters<typeof write.uploadOwnerAttachment>[3],
  changes: Record<string, unknown> = {},
) {
  return {
    contract: 'owner-attachment-upload-v1', command: 'UPLOAD',
    request_key: options.idempotencyKey, actor_id: id(1), auth_session_id: id(2),
    parent_type: 'WARRANTY', parent_id: parentId, warehouse_id: id(3),
    file_sha256: options.expectedSha256, outcome: 'SUCCEEDED', http_status: 201,
    attachment_id: id(8), attachment_status_at_completion: 'ACTIVE',
    attachment_version_at_completion: 1, scan_result: 'CLEAN',
    completed_at: '2026-11-18T04:40:00Z', ...changes,
  };
}

async function expectOriginalDispatchedRecovery() {
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  const options = (write.uploadOwnerAttachment as jest.Mock).mock.calls[0][3];
  const original = {
    key: options.idempotencyKey, sha256: 'a'.repeat(64),
    uri: 'file://test.jpg', name: 'private-name.jpg',
  };
  expect(hook.unknown).toEqual([original]);
  expect(hook.pending[0].file).toEqual(picked.items[0].file);
  const bytes = journalBytes();
  expect(JSON.parse(bytes!)).toEqual([{ key: original.key, sha256: original.sha256 }]);
  await act(async () => hook.removePending(original.uri));
  await act(async () => hook.uploadAll('INTAKE'));
  expect(journalBytes()).toBe(bytes);
  await act(async () => tree.unmount());
  await act(async () => { tree = Renderer.create(<Harness />); });
  expect(hook.unknown![0]).toMatchObject({ key: original.key, sha256: original.sha256 });
  await act(async () => hook.removePending(hook.unknown![0].uri));
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  expect(pick).toHaveBeenCalledTimes(1);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  expect(journalBytes()).toBe(bytes);
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValue({
    outcome: 'UNKNOWN', requestState: 'PENDING', receipt: null, currentAttachment: null,
    retryPolicy: 'CHECK_ONLY', cancelSupported: false, observedAt: '2026-11-18T04:41:00Z',
  });
  await act(async () => { await hook.reconcile(hook.unknown![0].uri); });
  expect(write.reconcileOwnerAttachment).toHaveBeenCalledWith(
    'warranty', id(5), original.key, id(3), original.sha256,
  );
  expect(journalBytes()).toBe(bytes);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
}

test.each([
  ['malformed receipt', null],
  ['foreign parent receipt', { parent_id: id(99) }],
  ['foreign session receipt', { auth_session_id: id(99) }],
  ['mismatched file hash receipt', { file_sha256: 'b'.repeat(64) }],
] as const)('real parser %s after dispatch retains original identity across remount without rePOST', async (_label, changes) => {
  let observed: unknown;
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(async (_owner, parentId, _file, options) => {
    options.beforeDispatch();
    try {
      write.parseOwnerUploadReceipt(changes === null ? {} : uploadReceipt(parentId, options, changes), {
        owner: 'warranty', parentId, key: options.idempotencyKey,
        warehouseId: options.warehouseId, sha256: options.expectedSha256,
        scope: captureSessionScope(),
      });
    } catch (error) {
      observed = error;
      throw error;
    }
  });
  await expectOriginalDispatchedRecovery();
  expect(observed).toMatchObject({ kind: 'parse', code: 'P18_UPLOAD_RECEIPT_INVALID' });
});

test.each([
  ['network failure', { kind: 'network' as const }],
  ['unreadable response', { kind: 'parse' as const }],
  ['cancelled response', { kind: 'cancelled' as const }],
  ['unverified HTTP413', { kind: 'http' as const, status: 413 }],
  ['unverified HTTP422', { kind: 'http' as const, status: 422 }],
  ['rejection marker without verified service error kind', { kind: 'parse' as const, code: 'P18_UPLOAD_REJECTED_VERIFIED' }],
] as const)('%s after dispatch is check-only rather than proof of non-commit', async (_label, failure) => {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(async (_owner, _parentId, _file, options) => {
    options.beforeDispatch();
    throw new AppError({ ...failure, message: 'Post-dispatch result unverified' });
  });
  await expectOriginalDispatchedRecovery();
});

test('verified terminal rejection after dispatch releases the journal without automatically rePOSTing', async () => {
  let verified: unknown;
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(async (_owner, parentId, _file, options) => {
    options.beforeDispatch();
    verified = write.parseOwnerUploadReceipt(uploadReceipt(parentId, options, {
      outcome: 'REJECTED', http_status: 422, attachment_id: null,
      attachment_status_at_completion: null, attachment_version_at_completion: null,
      scan_result: null,
    }), {
      owner: 'warranty', parentId, key: options.idempotencyKey,
      warehouseId: options.warehouseId, sha256: options.expectedSha256,
      scope: captureSessionScope(),
    });
    throw new AppError({
      kind: 'http', code: 'P18_UPLOAD_REJECTED_VERIFIED', status: 422,
      message: 'Verified terminal rejection', cause: verified,
    });
  });
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  expect(verified).toMatchObject({ outcome: 'REJECTED', parent_id: id(5), auth_session_id: id(2) });
  expect(hook.unknown ?? []).toHaveLength(0);
  expect(hook.pending).toHaveLength(0);
  expect(readUploadJournal(uploadJournalKey(id(5)))).toHaveLength(0);
  await act(async () => hook.addFromLibrary());
  expect(hook.pending).toHaveLength(1);
  await act(async () => hook.removePending(picked.items[0].file.uri));
  expect(hook.pending).toHaveLength(0);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
});

test('UNKNOWN cannot be removed/reuploaded and remount restores original key/hash for check only', async () => {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(
    async (_o, _id, _f, options) => {
      options.beforeDispatch();
      throw new AppError({ kind: 'timeout', message: 'lost' });
    },
  );
  await act(async () => {
    tree = Renderer.create(<Harness />);
  });
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  const original = hook.unknown![0];
  const originalJournal = journalBytes();
  expect(original.sha256).toBe('a'.repeat(64));
  await act(async () => {
    hook.removePending(original.uri);
    await hook.uploadAll('INTAKE');
  });
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  expect(hook.pending).toHaveLength(1);
  expect(hook.pending[0].file).toEqual(picked.items[0].file);
  expect(hook.unknown).toEqual([original]);
  expect(journalBytes()).toBe(originalJournal);
  const bytes = getAppStorage().getString(uploadJournalKey(id(5))!)!;
  expect(bytes).not.toContain('private-name');
  expect(bytes).not.toContain('file://');
  expect(bytes).not.toContain('offline');
  await act(async () => tree.unmount());
  await act(async () => {
    tree = Renderer.create(<Harness />);
  });
  expect(hook.unknown![0].key).toBe(original.key);
  expect(readUploadJournal(uploadJournalKey(id(5)))[0].sha256).toBe(
    original.sha256,
  );
  await act(async () => hook.removePending(hook.unknown![0].uri));
  expect(hook.unknown![0].key).toBe(original.key);
  expect(journalBytes()).toBe(originalJournal);
  await act(async () => hook.addFromLibrary());
  expect(pick).toHaveBeenCalledTimes(1);
  await act(async () => hook.uploadAll('INTAKE'));
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValue({
    outcome: 'SUCCEEDED',
    requestState: 'SUCCEEDED',
    receipt: { request_key: original.key, file_sha256: original.sha256 },
    currentAttachment: null,
    retryPolicy: 'NONE',
    cancelSupported: false,
    observedAt: '2026-11-18T03:00:00Z',
  });
  await act(async () => {
    await hook.reconcile(hook.unknown![0].uri);
  });
  expect(hook.unknown).toHaveLength(0);
  expect(hook.pending).toHaveLength(0);
  expect(write.reconcileOwnerAttachment).toHaveBeenCalledWith(
    'warranty',
    id(5),
    original.key,
    id(3),
    original.sha256,
  );
});

test.each(['PENDING', 'UNKNOWN', null])(
  'check-only %s keeps the dispatched row and exact journal locked', async requestState => {
    const original = await timedOutUpload();
    const bytes = journalBytes();
    (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValue({
      outcome: 'UNKNOWN', requestState, receipt: null, currentAttachment: null,
      retryPolicy: 'CHECK_ONLY', cancelSupported: false, observedAt: '2026-11-18T03:00:00Z',
    });
    await act(async () => { await hook.reconcile(original.uri); });
    await act(async () => hook.removePending(original.uri));
    await act(async () => hook.addFromLibrary());
    await act(async () => hook.uploadAll('INTAKE'));
    expect(hook.unknown).toEqual([original]);
    expect(hook.pending[0].file).toEqual(picked.items[0].file);
    expect(journalBytes()).toBe(bytes);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
    expect(hook.reconciling).toBe(false);
  },
);

test.each([
  ['404', new AppError({ kind: 'http', status: 404, message: 'Not found' })],
  ['timeout', new AppError({ kind: 'timeout', message: 'lookup lost' })],
] as const)('lookup %s is not authoritative non-commit and retains check-only recovery', async (_label, failure) => {
  const original = await timedOutUpload();
  const bytes = journalBytes();
  (write.reconcileOwnerAttachment as jest.Mock).mockRejectedValue(failure);
  await act(async () => {
    await expect(hook.reconcile(original.uri)).rejects.toBe(failure);
  });
  await act(async () => hook.removePending(original.uri));
  expect(hook.unknown).toEqual([original]);
  expect(hook.pending).toHaveLength(1);
  expect(journalBytes()).toBe(bytes);
  expect(hook.reconciling).toBe(false);
});

test('verified rejection releases recovery and permits choosing and removing an unsent file', async () => {
  const original = await timedOutUpload();
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValue({
    outcome: 'REJECTED', requestState: 'REJECTED',
    receipt: { request_key: original.key, file_sha256: original.sha256, message: 'Verified rejection' },
    currentAttachment: null, retryPolicy: 'NONE', cancelSupported: false,
    observedAt: '2026-11-18T03:00:00Z',
  });
  await act(async () => { await hook.reconcile(original.uri); });
  expect(hook.unknown).toHaveLength(0);
  expect(hook.pending).toHaveLength(0);
  expect(readUploadJournal(uploadJournalKey(id(5)))).toHaveLength(0);
  await act(async () => hook.addFromLibrary());
  expect(hook.pending).toHaveLength(1);
  await act(async () => hook.removePending(picked.items[0].file.uri));
  expect(hook.pending).toHaveLength(0);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
});

test('safe failure before dispatch leaves the unsent file removable', async () => {
  (write.uploadOwnerAttachment as jest.Mock).mockRejectedValue(
    new AppError({ kind: 'config', code: 'P18_FILE_CHANGED', message: 'Not dispatched' }),
  );
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => hook.addFromLibrary());
  await act(async () => hook.uploadAll('INTAKE'));
  expect(hook.unknown ?? []).toHaveLength(0);
  expect(readUploadJournal(uploadJournalKey(id(5)))).toHaveLength(0);
  await act(async () => hook.removePending(picked.items[0].file.uri));
  expect(hook.pending).toHaveLength(0);
  await act(async () => hook.addFromLibrary());
  expect(hook.pending).toHaveLength(1);
});

test('same-frame removal cannot discard a row while upload dispatch is in flight', async () => {
  let finish!: () => void;
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(
    async (_owner, _caseId, _file, options) => {
      options.beforeDispatch();
      await new Promise<void>(resolve => { finish = resolve; });
    },
  );
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => hook.addFromLibrary());
  let flight!: Promise<void>;
  await act(async () => {
    flight = hook.uploadAll('INTAKE');
    hook.removePending(picked.items[0].file.uri);
  });
  const remaining = hook.pending.length;
  await act(async () => { finish(); await flight; });
  expect(remaining).toBe(1);
  expect(hook.pending).toHaveLength(0);
  expect(readUploadJournal(uploadJournalKey(id(5)))).toHaveLength(0);
});

test('actual detail disables Bỏ for restored UNKNOWN but enables it for a fresh unsent file after verified rejection', async () => {
  const proof = { key: id(50), sha256: 'a'.repeat(64), uri: 'file://private.jpg', name: 'private.jpg' };
  writeUploadJournal(uploadJournalKey(id(5)), [proof]);
  jest.spyOn(queries, 'fetchWarrantyAttachments').mockResolvedValue({ items: [] });
  jest.spyOn(picker, 'pickFromLibrary').mockResolvedValue({ ...picked, kind: 'picked' });
  const row = { ...caseRow(), warranty_case_id: id(5) };
  const h = harness(options => options.path.endsWith('/' + id(5))
    ? envelope(row) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => {
    tree = Renderer.create(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={row} onBack={() => {}} /></AppProviders>);
  });
  const button = (label: string) => tree.root.findAllByType(Button).find(node => node.props.label === label)!;
  expect(button('Bỏ')).toBeDefined();
  expect(button('Bỏ').props.disabled).toBe(true);
  expect(button('Đối chiếu').props.disabled).toBe(false);
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValue({
    outcome: 'REJECTED', requestState: 'REJECTED', receipt: { request_key: proof.key, file_sha256: proof.sha256 },
    currentAttachment: null, retryPolicy: 'NONE', cancelSupported: false, observedAt: '2026-11-18T03:00:00Z',
  });
  await act(async () => button('Đối chiếu').props.onPress());
  expect(button('Bỏ')).toBeUndefined();
  await act(async () => button('Chọn ảnh/video').props.onPress());
  expect(button('Bỏ').props.disabled).toBe(false);
  await act(async () => button('Bỏ').props.onPress());
  expect(button('Bỏ')).toBeUndefined();
  expect(write.uploadOwnerAttachment).not.toHaveBeenCalled();
  expect(h.calls.every(call => call.method === 'GET')).toBe(true);
});
test('late picker from case A cannot populate case B', async () => {
  let finish!: (v: typeof picked) => void;
  pick.mockImplementationOnce(() => new Promise(r => (finish = r)));
  await act(async () => {
    tree = Renderer.create(<Harness />);
  });
  act(() => hook.addFromLibrary());
  await act(async () => tree.update(<Harness caseId={id(6)} />));
  await act(async () => finish(picked));
  expect(hook.pending).toHaveLength(0);
});
