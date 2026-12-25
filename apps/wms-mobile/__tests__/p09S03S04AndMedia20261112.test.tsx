import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import {Text as NativeText} from 'react-native';
import { AppProviders } from '../src/app/App';
import { createApiClient } from '../src/api/client';
import type { AppEnvironment } from '../src/config/env';
import { messageForUser, toAppError } from '../src/errors/AppError';
import {
  detectWarrantyMagicAttachmentMime,
  inferAttachmentMimeFromName,
  inferWarrantyAttachmentMimeFromName,
  normalizeWarrantyAttachmentFileName,
} from '../src/features/documents/p12/attachmentUploadPolicy';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { p09CommandOwner } from '../src/features/warranty/p09Controller';
import { saveP12Binary, cancelP12Save } from '../src/native/p12Files.web';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { Button } from '../src/ui/Button';
import { Select } from '../src/ui/Select';
import {
  harness,
  envelope,
  caseRow,
  pageMeta,
  receipt,
  id,
} from './fixtures/p09Mock';

jest.mock('../src/services/geo/useGeo', () => ({
  useProvinces: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
  useWards: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
}));

let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
});

afterEach(async () => {
  if (tree) {
    await act(async () => {
      tree?.unmount();
    });
    tree = undefined;
  }
  cancelP12Save();
});

async function render(element: React.ReactElement) {
  await act(async () => {
    tree = Renderer.create(<AppProviders>{element}</AppProviders>);
  });
}

const testEnvironment: AppEnvironment = {
  name: 'dev-test',
  label: 'Test',
  apiBaseUrl: 'https://example.invalid',
  requestTimeoutMs: 1000,
  expectedTier: 'dev-test',
  environmentClassVerified: false,
  wmsGateApproved: true,
  behindEdgeProxy: false,
};

describe('BE/Nginx non-JSON 413 & 502 error classification', () => {
  it('maps non-JSON 413 & 502 to kind=http while preserving 403 as parse', async () => {
    const clientFor = (
      status: number,
      body: string,
      requestId?: string,
    ) =>
      createApiClient({
        environment: testEnvironment,
        fetchImpl: (async () => ({
          ok: false,
          status,
          headers: {
            get: (name: string) =>
              requestId && name.toLowerCase() === 'x-request-id'
                ? requestId
                : null,
          },
          text: async () => body,
        })) as unknown as typeof fetch,
      });

    let err413: unknown;
    try {
      await clientFor(413, '<html>413 Request Entity Too Large</html>').request({
        method: 'POST',
        path: '/upload',
      });
    } catch (e) {
      err413 = e;
    }
    expect(err413).toMatchObject({ kind: 'http', status: 413 });
    expect(messageForUser(toAppError(err413))).toContain('1MB');

    await expect(
      clientFor(502, '<html>502 Bad Gateway</html>').request({
        method: 'POST',
        path: '/upload',
      }),
    ).rejects.toMatchObject({ kind: 'http', status: 502 });

    await expect(
      clientFor(403, '<html>403 Forbidden</html>', 'proxy-trace').get('/x'),
    ).rejects.toMatchObject({
      kind: 'parse',
      status: 403,
      code: 'HTTP_NON_JSON_RESPONSE',
    });
  });
});

describe('warranty video MIME inference, magic bytes and web download', () => {
  it('infers mp4/m4v/mov/webm for warranty while keeping P12 non-video scope intact', () => {
    expect(inferWarrantyAttachmentMimeFromName('clip.MP4')).toBe('video/mp4');
    expect(inferWarrantyAttachmentMimeFromName('clip.m4v')).toBe('video/mp4');
    expect(inferWarrantyAttachmentMimeFromName('clip.mov')).toBe('video/quicktime');
    expect(inferWarrantyAttachmentMimeFromName('clip.webm')).toBe('video/webm');
    expect(inferWarrantyAttachmentMimeFromName('doc.pdf')).toBe('');
    expect(inferAttachmentMimeFromName('clip.mp4')).toBe('');

    expect(
      normalizeWarrantyAttachmentFileName('raw.m4v', 'video/mp4; codecs=avc1'),
    ).toBe('raw.mp4');
    expect(
      normalizeWarrantyAttachmentFileName('raw.dat', 'video/quicktime'),
    ).toBe('raw.mov');
  });

  it('detects MP4, QuickTime MOV and WebM magic headers', () => {
    const mp4 = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ]);
    const mov = new Uint8Array([
      0x00, 0x00, 0x00, 0x14, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20,
    ]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86]);
    expect(detectWarrantyMagicAttachmentMime(mp4)).toBe('video/mp4');
    expect(detectWarrantyMagicAttachmentMime(mov)).toBe('video/quicktime');
    expect(detectWarrantyMagicAttachmentMime(webm)).toBe('video/webm');
  });

  it('saveP12Binary supports web video MIME types with codec parameters', async () => {
    const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const createUrl = jest
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:https://appqr.lptech.info.vn/video-test');
    const revoke = jest
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined);
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        body: { appendChild: jest.fn() },
        createElement: jest.fn(() => ({
          href: '',
          rel: '',
          style: {},
          click: jest.fn(),
          remove: jest.fn(),
        })),
      },
    });
    try {
      const videoBlob = new Blob(['mock-video-bytes'], { type: 'video/mp4' });
      const res = await saveP12Binary(
        videoBlob,
        'clip.mp4',
        'video/mp4; codecs="avc1.42E01E"',
      );
      expect(res.uri).toBe('blob:https://appqr.lptech.info.vn/video-test');
      expect(res.bytes).toBe(videoBlob.size);
    } finally {
      createUrl.mockRestore();
      revoke.mockRestore();
      if (origDoc) Object.defineProperty(globalThis, 'document', origDoc);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  });
});

describe('P09.S03 & P09.S04 parity, media UI and error containment', () => {
  it('shows category selector, quota badge, preview button and inline download error in S03', async () => {
    const row = { ...caseRow(), status: 'CHECKING' as const };
    const attachmentVideo = {
      attachment_id: id(20),
      warranty_case_id: id(4),
      file_name: 'repair-demo.mp4',
      file_name_redacted: false,
      status: 'ACTIVE',
      can_download: true,
      download_url: `/api/v1/mini-app/warranty-attachments/${id(20)}/download`,
      content_type: 'video/mp4',
      file_size_bytes: 2_621_440,
      checksum: null,
      attachment_type: 'DIAGNOSTIC',
    };
    const h = harness(options => {
      if (options.path.endsWith('/' + id(4))) return envelope(row);
      if (options.path.endsWith('/attachments'))
        return envelope([attachmentVideo], { ...pageMeta, total: 1 });
      if (options.path.endsWith('/download'))
        return Promise.reject(new Error('Tệp tạm thời chưa sẵn sàng trên R2'));
      return envelope([], { ...pageMeta, total: 0 });
    });
    await render(
      <WarrantyCaseDetail
        service={h.service}
        warrantyCase={row}
        onBack={() => {}}
      />,
    );
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('0/10 ảnh · 0/1 video');
    expect(text).toContain('repair-demo.mp4');
    expect(text).toContain('2.5 MB');
    expect(text).toContain('Kiểm tra/chẩn đoán');
    const select = tree!.root.findByType(Select);
    expect(select.props.value).toBe('DIAGNOSTIC');
    const buttons = tree!.root.findAllByType(Button).map(b => b.props.label);
    expect(buttons).toContain('Xem video');
    expect(buttons).toContain('Tải tệp');

    await act(async () => {
      tree!.root
        .findAllByType(Button)
        .find(b => b.props.label === 'Tải tệp')!
        .props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Tệp tạm thời chưa sẵn sàng');
  });

  it('S03 enforces warranty.pii.view gate on attachment actions', async () => {
    const row = { ...caseRow(), status: 'CHECKING' as const };
    const h = harness(options => {
      if (options.path.endsWith('/' + id(4))) return envelope(row);
      if (options.path.endsWith('/attachments'))
        return envelope(
          [
            {
              attachment_id: id(21),
              warranty_case_id: id(4),
              file_name: 'photo.jpg',
              file_name_redacted: false,
              status: 'ACTIVE',
              can_download: true,
              download_url: `/api/v1/mini-app/warranty-attachments/${id(21)}/download`,
              content_type: 'image/jpeg',
              file_size_bytes: 120_000,
              checksum: null,
              attachment_type: 'INTAKE',
            },
          ],
          { ...pageMeta, total: 1 },
        );
      return envelope([], { ...pageMeta, total: 0 });
    });
    h.setContext({
      ...h.context(),
      user: {
        ...h.context().user!,
        permissions: ['documents.read', 'warranty.manage'],
      },
    });
    await render(
      <WarrantyCaseDetail
        service={h.service}
        warrantyCase={row}
        onBack={() => {}}
      />,
    );
    const labels = tree!.root.findAllByType(Button).map(b => b.props.label);
    expect(labels).not.toContain('Tải tệp');
    expect(labels).not.toContain('Xem');
    expect(JSON.stringify(tree!.toJSON())).toContain(
      'Cần quyền xem thông tin bảo hành để mở hoặc tải tệp.',
    );
  });

  it('S04 picks newest matching actor event and renders side-by-side actions', async () => {
    const row = { ...caseRow(), status: 'COMPLETED' as const, version: 3 };
    const h = harness(options => {
      if (options.method === 'PATCH')
        return envelope({
          receipt: receipt('SUCCEEDED', {
            operation: 'UPDATE',
            request_id: options.headers?.['X-Request-ID'],
            version: 3,
            status: 'COMPLETED',
          }),
        });
      if (options.path.endsWith('/' + id(4))) return envelope(row);
      if (options.path.endsWith('/events'))
        return envelope(
          [
            {
              event_id: id(90),
              warranty_case_id: id(4),
              actor: { user_id: id(1), display_name: 'KTV Cũ' },
              event_at: '2026-11-11T08:00:00+07:00',
              from_status: 'RECEIVED',
              to_status: 'CHECKING',
              message: 'Kiểm tra ban đầu',
              message_redacted: false,
            },
            {
              event_id: id(91),
              warranty_case_id: id(4),
              actor: { user_id: id(1), display_name: 'KTV Mới Nhất' },
              event_at: '2026-11-12T10:00:00+07:00',
              from_status: 'CHECKING',
              to_status: 'COMPLETED',
              message: 'Hoàn tất sửa chữa',
              message_redacted: false,
            },
          ],
          { ...pageMeta, total: 2 },
        );
      return envelope([], { ...pageMeta, total: 0 });
    });
    await p09CommandOwner(h.service).confirm(() =>
      h.service.prepareUpdate(
        { ...row, version: 2, status: 'CHECKING' },
        { status: 'COMPLETED', confirmed_defect: 'Checked', note: 'Updated' },
      ),
    );
    await render(
      <WarrantyCaseDetail
        service={h.service}
        warrantyCase={row}
        onBack={() => {}}
      />,
    );
    const values = tree!.root.findAllByType(NativeText)
      .filter(node => node.props.selectable).map(node => node.props.children);
    expect(values).toContain('KTV Mới Nhất');
    expect(values).not.toContain('KTV Cũ');
    const actionLabels = tree!.root
      .findAllByType(Button)
      .map(b => b.props.label);
    expect(actionLabels).toContain('Xem hồ sơ');
    expect(actionLabels).toContain('Về danh sách bảo hành');
  });
});
