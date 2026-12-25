jest.mock('../src/services/wms/warrantyWrite', () => ({
  ...jest.requireActual('../src/services/wms/warrantyWrite'),
  hashAttachmentFile: jest.fn().mockResolvedValue('a'.repeat(64)),
  uploadOwnerAttachment: jest.fn(),
  reconcileOwnerAttachment: jest.fn(),
}));

import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppError } from '../src/errors/AppError';
import { clearSession, setSession, captureSessionScope } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  getAppStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { useAttachments } from '../src/features/warranty/useAttachments';
import {
  readUploadJournal,
  uploadJournalKey,
  writeUploadJournal,
} from '../src/features/warranty/p18UploadJournal';
import { useAttachmentUpload } from '../src/features/documents/p12/useAttachmentUpload';
import { pickFromLibrary as pickWebWarrantyFromLibrary } from '../src/features/warranty/attachmentPicker.web';
import * as write from '../src/services/wms/warrantyWrite';

const id = (n: number) =>
  '10000000-0000-4000-8000-' + String(n).padStart(12, '0');

let tree: Renderer.ReactTestRenderer | undefined;
let attachmentsHook!: ReturnType<typeof useAttachments>;
let docUploadHook!: ReturnType<typeof useAttachmentUpload>;

const mockWarrantyLoad = jest.fn().mockResolvedValue({ items: [] });
const mockWarrantyPick = jest.fn().mockResolvedValue({
  kind: 'picked',
  items: [
    {
      file: {
        uri: 'file://photo.jpg',
        name: 'photo.jpg',
        type: 'image/jpeg',
      },
      bytes: 1200,
      isVideo: false,
    },
  ],
});
const mockDocOnUploaded = jest.fn();
const mockDocPick = jest.fn().mockResolvedValue({
  file: {
    uri: 'browser-file:doc',
    name: 'doc.pdf',
    type: 'application/pdf',
  },
  bytes: 3,
});

function AttachmentsHarness({ caseId = id(5) }: { caseId?: string }) {
  attachmentsHook = useAttachments(caseId, {
    load: mockWarrantyLoad,
    pick: mockWarrantyPick,
  });
  return null;
}

function DocUploadHarness({ parentId = id(6) }: { parentId?: string }) {
  docUploadHook = useAttachmentUpload(
    {
      owner: 'inbound',
      parentId,
      warehouseId: id(3),
      onUploaded: mockDocOnUploaded,
    },
    { pick: mockDocPick },
  );
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  (write.uploadOwnerAttachment as jest.Mock).mockReset();
  (write.reconcileOwnerAttachment as jest.Mock).mockReset();
  tree = undefined;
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
  if (tree) await act(async () => tree!.unmount());
  jest.restoreAllMocks();
  clearSession();
});

test.each([413, 422])('warranty unverified HTTP%s after dispatch preserves original check-only recovery', async status => {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementation(
    async (_o, _id, _f, options) => {
      options.beforeDispatch();
      throw new AppError({
        kind: 'http',
        status,
        message: 'Tệp quá lớn.',
      });
    },
  );

  await act(async () => {
    tree = Renderer.create(<AttachmentsHarness />);
  });
  await act(async () => attachmentsHook.addFromLibrary());
  await act(async () => attachmentsHook.uploadAll('INTAKE'));

  expect(attachmentsHook.unknown).toHaveLength(1);
  const original = attachmentsHook.unknown![0];
  const bytes = getAppStorage().getString(uploadJournalKey(id(5))!);
  expect(readUploadJournal(uploadJournalKey(id(5)))[0]).toMatchObject({key: original.key, sha256: original.sha256});
  expect(attachmentsHook.pending).toHaveLength(1);
  expect(attachmentsHook.error).toContain('Có 1 tệp chưa gửi được: photo.jpg: ');
  if (status === 413) expect(attachmentsHook.error).toContain('Tệp vượt giới hạn dung lượng');

  await act(async () => {
    attachmentsHook.removePending('file://photo.jpg');
  });
  expect(attachmentsHook.pending).toHaveLength(1);
  expect(attachmentsHook.unknown).toEqual([original]);
  expect(getAppStorage().getString(uploadJournalKey(id(5))!)).toBe(bytes);
  await act(async () => attachmentsHook.uploadAll('INTAKE'));
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  await act(async () => tree!.unmount());
  await act(async () => { tree = Renderer.create(<AttachmentsHarness />); });
  expect(attachmentsHook.unknown![0]).toMatchObject({key: original.key, sha256: original.sha256});
  await act(async () => attachmentsHook.addFromLibrary());
  expect(mockWarrantyPick).toHaveBeenCalledTimes(1);
});

function verifiedRejection(owner: 'inbound' | 'warranty', parentId: string, key: string, sha256: string) {
  const receipt = write.parseOwnerUploadReceipt({
    contract: 'owner-attachment-upload-v1', command: 'UPLOAD', outcome: 'REJECTED',
    request_key: key, actor_id: id(1), auth_session_id: id(2),
    parent_type: owner.toUpperCase(), parent_id: parentId, warehouse_id: id(3), file_sha256: sha256,
    http_status: 422, attachment_id: null, attachment_status_at_completion: null,
    attachment_version_at_completion: null, scan_result: null, completed_at: '2026-11-18T05:00:00Z',
  }, {owner, parentId, key, warehouseId: id(3), sha256, scope: captureSessionScope()});
  return {outcome: 'REJECTED', requestState: 'REJECTED', receipt, currentAttachment: null,
    retryPolicy: 'NONE', cancelSupported: false, observedAt: '2026-11-18T05:00:00Z'};
}

test('warranty UNKNOWN/null/404 preserve original journal until verified terminal rejection', async () => {
  const orphanKey = id(50);
  writeUploadJournal(uploadJournalKey(id(5)), [
    {
      key: orphanKey,
      uri: `pending-upload:${orphanKey}`,
      name: `Tệp chờ đối chiếu ${orphanKey}`,
      sha256: 'a'.repeat(64),
    },
  ]);

  await act(async () => {
    tree = Renderer.create(<AttachmentsHarness />);
  });

  expect(attachmentsHook.unknown).toHaveLength(1);
  const originalBytes = getAppStorage().getString(uploadJournalKey(id(5))!);

  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValueOnce({
    outcome: 'UNKNOWN',
    requestState: 'PENDING',
    receipt: null,
    currentAttachment: null,
    retryPolicy: 'CHECK_ONLY',
    cancelSupported: false,
    observedAt: '2026-11-12T10:00:00Z',
  });

  await act(async () => {
    await attachmentsHook.reconcile(`pending-upload:${orphanKey}`);
  });
  expect(attachmentsHook.unknown).toHaveLength(1);
  expect(attachmentsHook.pending).toHaveLength(1);
  expect(attachmentsHook.reconciling).toBe(false);

  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValueOnce({
    outcome: 'UNKNOWN',
    requestState: null,
    receipt: null,
    currentAttachment: null,
    retryPolicy: 'CHECK_ONLY',
    cancelSupported: false,
    observedAt: '2026-11-12T10:01:00Z',
  });

  await act(async () => {
    await attachmentsHook.reconcile(`pending-upload:${orphanKey}`);
  });
  expect(attachmentsHook.unknown).toHaveLength(1);
  expect(attachmentsHook.pending).toHaveLength(1);
  expect(getAppStorage().getString(uploadJournalKey(id(5))!)).toBe(originalBytes);

  // Remount and a bare 404 still cannot establish non-commit.
  await act(async () => tree!.unmount());
  await act(async () => {
    tree = Renderer.create(<AttachmentsHarness />);
  });
  (write.reconcileOwnerAttachment as jest.Mock).mockRejectedValueOnce(
    new AppError({ kind: 'http', status: 404, message: 'Not found' }),
  );
  await act(async () => {
    await expect(attachmentsHook.reconcile(`pending-upload:${orphanKey}`)).rejects.toMatchObject({status: 404});
  });
  expect(attachmentsHook.unknown).toHaveLength(1);
  expect(getAppStorage().getString(uploadJournalKey(id(5))!)).toBe(originalBytes);
  await act(async () => attachmentsHook.removePending(`pending-upload:${orphanKey}`));
  await act(async () => attachmentsHook.uploadAll('INTAKE'));
  expect(write.uploadOwnerAttachment).not.toHaveBeenCalled();
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValueOnce(
    verifiedRejection('warranty', id(5), orphanKey, 'a'.repeat(64)),
  );
  await act(async () => { await attachmentsHook.reconcile(`pending-upload:${orphanKey}`); });
  expect(attachmentsHook.unknown).toHaveLength(0);
  expect(attachmentsHook.pending).toHaveLength(0);
  expect(getAppStorage().getString(uploadJournalKey(id(5))!)).toBe('[]');
  expect(write.reconcileOwnerAttachment).toHaveBeenLastCalledWith('warranty', id(5), orphanKey, id(3), 'a'.repeat(64));
  await act(async () => attachmentsHook.addFromLibrary());
  expect(attachmentsHook.pending).toHaveLength(1);
  await act(async () => attachmentsHook.removePending('file://photo.jpg'));
  expect(attachmentsHook.pending).toHaveLength(0);
  expect(write.uploadOwnerAttachment).not.toHaveBeenCalled();
});

const documentJournalKey = () => 'owner-attachment-pending/v1/' + [id(1), id(2), id(3), 'inbound', id(6)].join('/');

test('document verified terminal rejection safely releases the journal without automatic upload', async () => {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementationOnce(
    async (_o, parentId, _f, options) => {
      options.beforeDispatch();
      const terminal = verifiedRejection('inbound', parentId, options.idempotencyKey, options.expectedSha256);
      throw new AppError({
        kind: 'http',
        code: 'P18_UPLOAD_REJECTED_VERIFIED',
        status: 422,
        message: 'Định dạng không hợp lệ.',
        cause: terminal.receipt,
      });
    },
  );

  await act(async () => {
    tree = Renderer.create(<DocUploadHarness />);
  });
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());

  expect(docUploadHook.unknown).toHaveLength(0);
  expect(getAppStorage().getString(documentJournalKey())).toBe('[]');
  expect(docUploadHook.error).toContain('Định dạng không hợp lệ.');
  expect(mockDocOnUploaded).not.toHaveBeenCalled();
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  await act(async () => docUploadHook.choose());
  expect(docUploadHook.selected).toBeDefined();
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
});

async function dispatchedDocumentUnknown() {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementationOnce(
    async (_o, _id, _f, options) => {
      options.beforeDispatch();
      throw new AppError({ kind: 'timeout', message: 'Timeout' });
    },
  );
  await act(async () => { tree = Renderer.create(<DocUploadHarness />); });
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());
  expect(docUploadHook.unknown).toHaveLength(1);
  const proof = docUploadHook.unknown[0];
  expect(JSON.parse(getAppStorage().getString(documentJournalKey())!)).toEqual([proof]);

  await act(async () => tree!.unmount());
  await act(async () => {
    tree = Renderer.create(<DocUploadHarness />);
  });
  expect(docUploadHook.unknown).toHaveLength(1);
  return proof;
}

test.each(['PENDING', 'UNKNOWN', null])('document check-only %s retains original proof across remount until a verified terminal result', async requestState => {
  const proof = await dispatchedDocumentUnknown();
  const bytes = getAppStorage().getString(documentJournalKey());
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValueOnce({
    outcome: 'UNKNOWN',
    requestState,
    receipt: null,
    currentAttachment: null,
    retryPolicy: 'CHECK_ONLY',
    cancelSupported: false,
    observedAt: '2026-11-12T10:02:00Z',
  });
  await act(async () => {
    await docUploadHook.reconcile();
  });
  expect(docUploadHook.unknown).toEqual([proof]);
  expect(getAppStorage().getString(documentJournalKey())).toBe(bytes);
  expect(write.reconcileOwnerAttachment).toHaveBeenCalledWith('inbound', id(6), proof.key, id(3), proof.sha256);
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());
  expect(mockDocPick).toHaveBeenCalledTimes(1);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
  (write.reconcileOwnerAttachment as jest.Mock).mockResolvedValueOnce(
    verifiedRejection('inbound', id(6), proof.key, proof.sha256),
  );
  await act(async () => { await docUploadHook.reconcile(); });
  expect(docUploadHook.unknown).toHaveLength(0);
  expect(getAppStorage().getString(documentJournalKey())).toBe('[]');
  expect(mockDocOnUploaded).not.toHaveBeenCalled();
});

test('document lookup 404 does not establish non-commit or permit a new upload', async () => {
  const proof = await dispatchedDocumentUnknown();
  const bytes = getAppStorage().getString(documentJournalKey());
  (write.reconcileOwnerAttachment as jest.Mock).mockRejectedValueOnce(new AppError({kind: 'http', status: 404, message: 'Not found'}));
  await act(async () => { await docUploadHook.reconcile().catch(() => undefined); });
  expect(docUploadHook.unknown).toEqual([proof]);
  expect(getAppStorage().getString(documentJournalKey())).toBe(bytes);
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());
  expect(mockDocPick).toHaveBeenCalledTimes(1);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
});

test('document dispatched malformed receipt retains original check-only proof rather than permitting rePOST', async () => {
  (write.uploadOwnerAttachment as jest.Mock).mockImplementationOnce(async (_owner, parentId, _file, options) => {
    options.beforeDispatch();
    write.parseOwnerUploadReceipt({}, {owner: 'inbound', parentId, key: options.idempotencyKey,
      warehouseId: options.warehouseId, sha256: options.expectedSha256, scope: captureSessionScope()});
  });
  await act(async () => { tree = Renderer.create(<DocUploadHarness />); });
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());
  const original = (write.uploadOwnerAttachment as jest.Mock).mock.calls[0][3];
  expect(docUploadHook.unknown).toEqual([{key: original.idempotencyKey, sha256: original.expectedSha256}]);
  expect(JSON.parse(getAppStorage().getString(documentJournalKey())!)).toEqual(docUploadHook.unknown);
  await act(async () => tree!.unmount());
  await act(async () => { tree = Renderer.create(<DocUploadHarness />); });
  await act(async () => docUploadHook.choose());
  await act(async () => docUploadHook.upload());
  expect(mockDocPick).toHaveBeenCalledTimes(1);
  expect(write.uploadOwnerAttachment).toHaveBeenCalledTimes(1);
});

test('warranty web attachment picker infers MIME when file.type is empty', async () => {
  const originalDoc = (globalThis as { document?: unknown }).document;
  const originalCreateObjectUrl = URL.createObjectURL;
  const fakeFile = new File(['jpg-bytes'], 'CameraPhoto.JPG', { type: '' });

  const listeners = new Map<string, () => void>();
  const fakeInput = {
    type: '',
    accept: '',
    multiple: false,
    files: [fakeFile],
    setAttribute: jest.fn(),
    addEventListener: (event: string, handler: () => void) => {
      listeners.set(event, handler);
    },
    click: () => {
      listeners.get('change')?.();
    },
  };

  (globalThis as { document?: unknown }).document = {
    createElement: jest.fn(() => fakeInput),
  };
  URL.createObjectURL = jest.fn(() => 'blob:mock-photo');

  try {
    const outcome = await pickWebWarrantyFromLibrary({ images: 0, videos: 0 });
    expect(outcome.kind).toBe('picked');
    if (outcome.kind === 'picked') {
      expect(outcome.items).toHaveLength(1);
      expect(outcome.items[0].file.type).toBe('image/jpeg');
      expect(outcome.items[0].file.name).toBe('CameraPhoto.JPG');
    }
  } finally {
    (globalThis as { document?: unknown }).document = originalDoc;
    URL.createObjectURL = originalCreateObjectUrl;
  }
});
