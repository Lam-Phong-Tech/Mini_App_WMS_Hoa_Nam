import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { apiClient } from '../src/api/client';
import { clearSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { AppError } from '../src/errors/AppError';
import { useAttachmentUpload } from '../src/features/documents/p12/useAttachmentUpload';
import { validateDocumentSelection } from '../src/features/documents/p12/attachmentUploadPolicy';
import { hashAttachmentFile } from '../src/services/wms/warrantyWrite';
import { AttachmentUpload } from '../src/features/documents/p12/AttachmentUpload';
import * as nativePicker from '../src/native/p12AttachmentPicker';
import * as nativeFiles from '../src/native/p12Files';
import { Platform } from 'react-native';
import { uploadOwnerAttachment } from '../src/services/wms/warrantyWrite';
import {
  writeUploadJournal,
  uploadJournalKey,
} from '../src/features/warranty/p18UploadJournal';

const id = (n: number) =>
  '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const session = {
  accessToken: 'offline',
  userId: id(1),
  authSessionId: id(2),
  activeWarehouseId: id(3),
};
const selection = () => ({
  file: {
    uri: 'browser-file:1',
    name: 'receipt.pdf',
    type: 'application/pdf',
    blob: new Blob(['abc'], { type: 'application/pdf' }),
  },
  bytes: 3,
});
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { resolve, promise };
};
let tree: Renderer.ReactTestRenderer;
let hook: ReturnType<typeof useAttachmentUpload>;
let storage: ReturnType<typeof createStorage>;
let requests: any[];
beforeEach(() => {
  storage = createStorage(createMemoryBackend());
  setAppStorageForTesting(storage);
  clearSession();
  setSession(session);
  requests = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  jest.restoreAllMocks();
  clearSession();
});
async function mount(
  owner: 'inbound' | 'outbound' | 'warranty' = 'inbound',
  props: Record<string, any> = {},
) {
  function Harness(p: { owner: typeof owner; parentId: string }) {
    hook = useAttachmentUpload(
      {
        ...p,
        warehouseId: id(3),
        onUploaded: props.onUploaded ?? (() => undefined),
      },
      { pick: props.pick ?? (async () => selection()) },
    );
    return null;
  }
  await act(async () => {
    tree = Renderer.create(<Harness owner={owner} parentId={id(5)} />);
  });
  return (nextOwner: typeof owner, parentId: string) =>
    act(() => tree.update(<Harness owner={nextOwner} parentId={parentId} />));
}
function respond(outcome: 'SUCCEEDED' | 'REJECTED' = 'SUCCEEDED') {
  jest.spyOn(apiClient, 'request').mockImplementation(async (options: any) => {
    options.beforeUploadDispatch?.();
    requests.push(options);
    const receipt = {
      contract: 'owner-attachment-upload-v1',
      command: 'UPLOAD',
      request_key: options.headers['Idempotency-Key'],
      actor_id: id(1),
      auth_session_id: id(2),
      warehouse_id: id(3),
      parent_type: options.path.includes('outbound')
        ? 'OUTBOUND'
        : options.path.includes('warranty')
        ? 'WARRANTY'
        : 'INBOUND',
      parent_id: id(5),
      file_sha256: options.headers['X-Upload-SHA256'],
      attachment_id: outcome === 'SUCCEEDED' ? id(7) : null,
      outcome,
      http_status: outcome === 'SUCCEEDED' ? 201 : 422,
      attachment_status_at_completion:
        outcome === 'SUCCEEDED' ? 'ACTIVE' : null,
      attachment_version_at_completion: outcome === 'SUCCEEDED' ? 1 : null,
      scan_result: 'UNSCANNED',
      completed_at: '2026-11-06T01:00:00Z',
    };
    return {
      status: receipt.http_status,
      data: {
        success: outcome === 'SUCCEEDED',
        data: outcome === 'SUCCEEDED' ? { id: id(7) } : null,
        meta: { upload_receipt: receipt },
      },
    } as any;
  });
}
test.each(['inbound', 'outbound'] as const)(
  '%s upload sends PDF through scoped multipart receipt contract and refreshes only after success',
  async owner => {
    const onUploaded = jest.fn();
    respond();
    await mount(owner, { onUploaded });
    await act(async () => {
      await hook.choose();
    });
    expect(hook.selected?.file.name).toBe('receipt.pdf');
    await act(async () => {
      await hook.upload();
    });
    expect(hook.error).toBeUndefined();
    expect(requests).toHaveLength(1);
    expect(requests[0].path).toBe(
      '/api/v1/mini-app/' + owner + '-documents/' + id(5) + '/attachments',
    );
    expect(requests[0].headers).toMatchObject({
      'X-Upload-Contract': 'owner-attachment-upload-v1',
      'X-Upload-Warehouse-ID': id(3),
      'X-Upload-SHA256': await hashAttachmentFile(selection().file),
    });
    expect(await requests[0].body.get('file').text()).toBe('abc');
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(hook.selected).toBeUndefined();
    expect(hook.unknown).toHaveLength(0);
  },
);
test('verified rejection clears journal, reports error and does not refresh as success', async () => {
  const onUploaded = jest.fn();
  respond('REJECTED');
  await mount('inbound', { onUploaded });
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  expect(hook.error).toBeTruthy();
  expect(hook.unknown).toHaveLength(0);
  expect(onUploaded).not.toHaveBeenCalled();
});
test('timeout preserves original key/hash across remount and blocks another upload until reconciliation', async () => {
  jest.spyOn(apiClient, 'request').mockImplementation(async (options: any) => {
    options.beforeUploadDispatch?.();
    requests.push(options);
    throw new AppError({ kind: 'timeout', message: 'offline' });
  });
  await mount();
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  const original = hook.unknown[0];
  expect(original.key).toBe(requests[0].headers['Idempotency-Key']);
  await act(async () => tree.unmount());
  await mount();
  expect(hook.unknown).toEqual([original]);
  await act(async () => {
    await hook.choose();
    await hook.upload();
  });
  expect(requests).toHaveLength(1);
});
test('pending upload belongs only to its owner and parent', async () => {
  jest
    .spyOn(apiClient, 'request')
    .mockImplementation(async (options: any) => {
      options.beforeUploadDispatch?.();
      throw new AppError({ kind: 'timeout', message: 'offline' });
    });
  const update = await mount();
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  const original = hook.unknown[0];
  expect(original).toBeDefined();
  update('outbound', id(5));
  expect(hook.unknown).toHaveLength(0);
  update('inbound', id(6));
  expect(hook.unknown).toHaveLength(0);
  update('inbound', id(5));
  expect(hook.unknown).toEqual([original]);
});
test('a local gate failure before dispatch does not create an unknown upload', async () => {
  jest.spyOn(apiClient, 'request').mockRejectedValue(
    new AppError({ kind: 'blocked_by_gate', code: 'LOCAL_GATE', message: 'Chưa gửi' }),
  );
  await mount();
  await act(async () => { await hook.choose(); });
  await act(async () => { await hook.upload(); });
  expect(hook.unknown).toHaveLength(0);
  expect(hook.selected).toBeDefined();
  expect(hook.error).toContain('Chưa gửi');
});
test('warranty document picker respects an unresolved upload from the existing media screen', async () => {
  writeUploadJournal(uploadJournalKey(id(5)), [
    {
      uri: 'private://must-not-persist',
      name: 'private-name.png',
      key: id(4),
      sha256: 'a'.repeat(64),
    },
  ]);
  await mount('warranty');
  expect(hook.unknown).toEqual([{ key: id(4), sha256: 'a'.repeat(64) }]);
  await act(async () => {
    await hook.choose();
    await hook.upload();
  });
  expect(hook.selected).toBeUndefined();
});
test('warranty uses its owner route for images and blocks PDF before dispatch', async () => {
  const onUploaded = jest.fn();
  respond();
  await mount('warranty', { onUploaded });
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  expect(hook.error).toContain('định dạng');
  expect(requests).toHaveLength(0);
  await act(async () => tree.unmount());
  await mount('warranty', {
    onUploaded,
    pick: async () => ({
      ...selection(),
      file: { ...selection().file, name: 'intake.png', type: 'image/png' },
    }),
  });
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  expect(requests[0].path).toBe(
    '/api/v1/mini-app/warranty-cases/' + id(5) + '/attachments',
  );
  expect(onUploaded).toHaveBeenCalledTimes(1);
});
test('changing owner/parent while picker is open discards the late file and cannot dispatch it', async () => {
  const pending = deferred<any>();
  respond();
  const update = await mount('inbound', { pick: () => pending.promise });
  let choosing!: Promise<void>;
  act(() => {
    choosing = hook.choose();
  });
  update('outbound', id(6));
  await act(async () => {
    pending.resolve(selection());
    await choosing;
  });
  await act(async () => {
    await hook.upload();
  });
  expect(hook.selected).toBeUndefined();
  expect(requests).toHaveLength(0);
});
test('scope change aborts in-flight upload and prevents stale success refresh', async () => {
  const response = deferred<any>();
  const dispatched = deferred<void>();
  const onUploaded = jest.fn();
  let signal!: AbortSignal;
  jest.spyOn(apiClient, 'request').mockImplementation(async (options: any) => {
    options.beforeUploadDispatch?.();
    signal = options.signal;
    dispatched.resolve(undefined);
    return response.promise;
  });
  await mount('inbound', { onUploaded });
  await act(async () => {
    await hook.choose();
  });
  let sending!: Promise<void>;
  await act(async () => {
    sending = hook.upload();
    await dispatched.promise;
  });
  await act(async () => setSession({ ...session, activeWarehouseId: id(9) }));
  expect(signal.aborted).toBe(true);
  await act(async () => {
    response.resolve({ status: 201, data: { success: true } });
    await sending;
  });
  expect(onUploaded).not.toHaveBeenCalled();
  expect(hook.selected).toBeUndefined();
});
test('same-scope token refresh keeps an upload active and a second press cannot dispatch twice', async () => {
  const response = deferred<any>();
  const dispatched = deferred<void>();
  let signal!: AbortSignal;
  jest.spyOn(apiClient, 'request').mockImplementation(async (options: any) => {
    options.beforeUploadDispatch?.();
    requests.push(options);
    signal = options.signal;
    dispatched.resolve(undefined);
    return response.promise;
  });
  await mount();
  await act(async () => {
    await hook.choose();
  });
  let first!: Promise<void>;
  act(() => {
    first = hook.upload();
    void hook.upload();
  });
  await act(async () => {
    await dispatched.promise;
  });
  await act(async () => setSession({ ...session, accessToken: 'refreshed' }));
  expect(signal.aborted).toBe(false);
  expect(requests).toHaveLength(1);
  await act(async () => {
    response.resolve({ status: 201, data: { success: true } });
    await first;
  });
  expect(hook.unknown).toHaveLength(1);
});
test('UNKNOWN reconciliation uses only the original GET identity and cannot retry upload', async () => {
  const onUploaded = jest.fn();
  jest.spyOn(apiClient, 'request').mockImplementation(async (options: any) => {
    options.beforeUploadDispatch?.();
    requests.push(options);
    throw new AppError({ kind: 'timeout', message: 'offline' });
  });
  await mount('inbound', { onUploaded });
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  const proof = hook.unknown[0];
  const gets: any[] = [];
  jest
    .spyOn(apiClient, 'get')
    .mockImplementation(async (path: any, options: any) => {
      gets.push({ path, options });
      return {
        status: 200,
        data: {
          success: true,
          meta: { contract: 'owner-attachment-upload-v1' },
          data: {
            outcome: 'UNKNOWN',
            request_state: 'PENDING',
            request_key: proof.key,
            parent_type: 'INBOUND',
            parent_id: id(5),
            warehouse_id: id(3),
            auth_session_id: id(2),
            file_sha256: proof.sha256,
            receipt: null,
            current_attachment: null,
            retry_policy: 'CHECK_ONLY',
            cancel_supported: false,
            observed_at: '2026-11-06T01:00:00Z',
          },
        },
      } as any;
    });
  await act(async () => {
    await hook.reconcile();
  });
  expect(gets).toEqual([
    {
      path:
        '/api/v1/mini-app/inbound-documents/' +
        id(5) +
        '/attachments/requests/' +
        proof.key,
      options: { query: { warehouse_id: id(3), file_sha256: proof.sha256 } },
    },
  ]);
  expect(hook.unknown).toEqual([proof]);
  expect(onUploaded).not.toHaveBeenCalled();
  await act(async () => {
    await hook.upload();
  });
  expect(requests).toHaveLength(1);
});
test('document policy rejects unsupported/oversize files before hashing or network', () => {
  expect(validateDocumentSelection('warranty', selection())).toContain(
    'định dạng',
  );
  expect(
    validateDocumentSelection('inbound', { ...selection(), bytes: 15728641 }),
  ).toContain('15');
  expect(
    validateDocumentSelection('warranty', {
      ...selection(),
      file: { ...selection().file, type: 'image/png' },
      bytes: 10485761,
    }),
  ).toContain('10');
  expect(
    validateDocumentSelection('inbound', { ...selection(), bytes: 0 }),
  ).toBeTruthy();
  expect(validateDocumentSelection('inbound', selection())).toBeUndefined();
});
test('upload component presents the picked file and refreshes Files after its real owner receipt', async () => {
  const onUploaded = jest.fn(),
    onBusyChange = jest.fn();
  respond();
  jest.spyOn(nativePicker, 'pickP12Attachment').mockResolvedValue(selection());
  await act(async () => {
    tree = Renderer.create(
      <AttachmentUpload
        owner="inbound"
        parentId={id(5)}
        warehouseId={id(3)}
        onUploaded={onUploaded}
        onBusyChange={onBusyChange}
      />,
    );
  });
  const button = (label: string) =>
    tree.root.findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        node.props.accessibilityLabel === label,
    )[0];
  await act(async () => {
    await button('Chọn tệp').props.onPress();
  });
  expect(JSON.stringify(tree.toJSON())).toContain('receipt.pdf');
  await act(async () => {
    await button('Tải lên').props.onPress();
  });
  expect(onUploaded).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tree.toJSON())).toContain('Đã tải tệp lên.');
  expect(onBusyChange.mock.calls.some(([busy]) => busy)).toBe(true);
  expect(onBusyChange.mock.calls.at(-1)).toEqual([false]);
});
test('native upload enforces owner byte limit from hashed bytes even when provider metadata changed', async () => {
  const previous = Platform.OS;
  Object.defineProperty(Platform, 'OS', {
    value: 'android',
    configurable: true,
  });
  jest
    .spyOn(nativeFiles, 'hashNativeFile')
    .mockResolvedValue({ sha256: 'a'.repeat(64), bytes: 15728641 });
  const sent: unknown[] = [];
  try {
    await expect(
      uploadOwnerAttachment(
        'inbound',
        id(5),
        {
          uri: 'content://provider/a',
          name: 'changed.pdf',
          type: 'application/pdf',
        },
        { warehouseId: id(3), idempotencyKey: id(4) },
        {
          request: async options => {
            sent.push(options);
            throw new Error('network must not run');
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'P18_FILE_TOO_LARGE' });
    expect(sent).toHaveLength(0);
  } finally {
    Object.defineProperty(Platform, 'OS', {
      value: previous,
      configurable: true,
    });
  }
});
