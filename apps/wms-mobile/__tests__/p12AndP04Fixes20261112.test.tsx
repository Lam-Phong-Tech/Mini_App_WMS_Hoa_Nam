import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { P12Screen } from '../src/features/documents/p12/P12Screen';
import { AttachmentUpload } from '../src/features/documents/p12/AttachmentUpload';
import { documentPartnerLabel, documentReferenceLabel } from '../src/features/documents/p12/presentation';
import { createP12Service } from '../src/features/documents/p12/service';
import { detectMagicAttachmentMime, normalizeAttachmentFileName } from '../src/features/documents/p12/attachmentUploadPolicy';
import { useAttachmentUpload } from '../src/features/documents/p12/useAttachmentUpload';
import { uploadOwnerAttachment } from '../src/services/wms/warrantyWrite';
import { apiClient } from '../src/api/client';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import type { AppEnvironment } from '../src/config/env';
import { P04NativeFlow } from '../src/features/inbound/P04NativeFlow';
import { InboundCreateScreen } from '../src/features/inbound/InboundCreateScreen';
import { InboundReviewScreen } from '../src/features/inbound/InboundReviewScreen';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';
import { createP04ReviewService, P04_REVIEW_SESSION } from '../src/web/p04ReviewService';
import * as m from './fixtures/p12Protocol';
import * as mixed from './fixtures/p12Mixed';

jest.mock('react-native-camera-kit', () => ({ Camera: 'DocumentNativeCameraBridge', CameraType: { Back: 'back' } }));

const textOf = (tree: Renderer.ReactTestRenderer) => JSON.stringify(tree.toJSON());

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({ accessToken: 'test', userId: m.actor, authSessionId: m.session, activeWarehouseId: m.warehouse });
});

afterEach(() => {
  jest.restoreAllMocks();
  clearSession();
});

test('documentReferenceLabel renders #112233 and avoids duplicating doc number', async () => {
  const row = {
    ...mixed.row('INBOUND', 10),
    document_no: 'PN-20261111-1206',
    source_reference: '#112233',
  };
  const transport = m.mockTransport();
  (transport.control.replace as Record<string, unknown>)['/api/v1/mini-app/documents'] = (q: any) =>
    m.response(mixed.response(q, [row]), 200, { 'X-Content-Type-Options': 'nosniff', Vary: 'Authorization' });
  const client: any = {
    async get(path: string, options: any) {
      const response = await transport.request('https://p12.invalid' + path + '?' + new URLSearchParams(options?.query ?? {}), {
        method: 'GET',
        headers: { Authorization: 'Bearer test', ...(options?.headers ?? {}) },
        signal: options?.signal,
      });
      return { status: response.status, data: await response.json(), header: (key: string) => response.headers.get(key) };
    },
  };
  const service = createP12Service(() => ({
    user: {
      id: m.actor,
      auth_session_id: m.session,
      active_warehouse_id: m.warehouse,
      warehouse_context: { status: 'READY' },
      available_warehouses: [{ warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho kiểm thử' }],
      permissions: m.context().rights,
    } as any,
  }), { client, origin: 'https://p12.invalid' });
  const page = await service.mixed();
  const doc = page.items[0]!;
  expect(documentReferenceLabel(doc)).toBe('#112233');
  expect(
    documentReferenceLabel({
      ...doc,
      source: { ...doc.source, source_reference: 'PN-20261111-1206', document_name: '#112233' },
    }),
  ).toBe('#112233');
  expect(
    documentReferenceLabel({
      ...doc,
      source: { ...doc.source, free_text_redacted: true, source_reference: '#112233', source_name: '#112233' },
    }),
  ).toBeNull();
});

test('Web-created inbound document resolves supplier from stock_documents.supplier_id in list and detail while rendering #112233', async () => {
  const transport = m.mockTransport();
  const routes = transport.control.replace as Record<string, unknown>;
  const supplierName = 'Công ty Thiết bị Hòa Nam Web';
  const baseMixedRow = mixed.row('INBOUND', 10);
  const webMixedRow = {
    ...baseMixedRow,
    document_no: 'PN-20261111-1206',
    supplier_id: m.supplierId,
    source_reference: '#112233',
    partner: {
      ...baseMixedRow.partner,
      display_name: null,
      availability: 'NOT_RECORDED',
      source: 'mini_app_inbound_record_metadata',
    },
  };
  const baseStock = m.stock('inbound', 10);
  const webDetailRow = {
    ...baseStock,
    doc_no: 'PN-20261111-1206',
    status: 'POSTED',
    supplier_id: m.supplierId,
    source_reference: '#112233',
    source_name: '#112233',
    supplier: { id: m.supplierId, name: supplierName },
    p12: {
      ...baseStock.p12,
      partner: undefined,
    },
  };
  routes['/api/v1/mini-app/documents'] = (q: any) =>
    m.response(mixed.response(q, [webMixedRow]), 200, { 'X-Content-Type-Options': 'nosniff', Vary: 'Authorization' });
  routes['/api/v1/mini-app/inbound-documents/' + m.business] = () => m.response(m.detail(webDetailRow));
  routes['/api/v1/mini-app/inbound/suppliers'] = () =>
    m.response({
      success: true,
      data: [{ id: m.supplierId, code: 'NCC-HN', name: supplierName, status: 'ACTIVE' }],
      meta: { contract: 'mini-app-p04-v1', scope: 'GLOBAL', source: 'inbound_suppliers', total: 1, page: 1, per_page: 100, last_page: 1 },
    });

  const user: any = {
    id: m.actor,
    auth_session_id: m.session,
    active_warehouse_id: m.warehouse,
    warehouse_context: { status: 'READY' },
    available_warehouses: [{ warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho kiểm thử' }],
    permissions: m.context().rights,
  };
  const client = {
    async get(path: string, options: any) {
      const response = await transport.request('https://p12.invalid' + path + '?' + new URLSearchParams(options?.query ?? {}), {
        method: 'GET',
        headers: { Authorization: 'Bearer test', ...(options?.headers ?? {}) },
        signal: options?.signal,
      });
      return { status: response.status, data: await response.json(), header: (key: string) => response.headers.get(key) };
    },
  };
  const service = createP12Service(() => ({ user }), { client, origin: 'https://p12.invalid' });

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P12Screen user={user} service={service} onBack={() => {}} onOwnerIntent={() => {}} />
      </AppProviders>,
    );
  });

  try {
    const listText = textOf(tree);
    expect(listText).toContain('PN-20261111-1206');
    expect(listText).toContain('#112233');
    expect(listText).toContain(supplierName);

    const detail = await service.detail('inbound', m.business);
    expect(documentPartnerLabel(detail)).toBe(supplierName);
    expect(documentReferenceLabel(detail)).toBe('#112233');

    await act(async () => {
      tree.update(
        <AppProviders>
          <P12Screen
            user={user}
            service={service}
            onBack={() => {}}
            onOwnerIntent={() => {}}
            initialDocument={{ type: 'inbound', id: m.business }}
          />
        </AppProviders>,
      );
    });
    expect(textOf(tree)).toContain('Chứng từ nguồn');
    expect(textOf(tree)).toContain('#112233');
    expect(textOf(tree)).toContain(supplierName);
    // POSTED stock document disables AttachmentUpload in detail view so server doesn't reject with 409 state conflict.
    const uploadWidgets = tree.root.findAllByType(AttachmentUpload);
    expect(uploadWidgets.every(w => w.props.disabled === true)).toBe(true);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('magic byte detection, extension normalization, and server rejection message surfacing for P18 uploads', async () => {
  expect(detectMagicAttachmentMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(detectMagicAttachmentMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
  expect(detectMagicAttachmentMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe('application/pdf');
  expect(normalizeAttachmentFileName('photo_no_ext', 'image/jpeg')).toBe('photo_no_ext.jpg');
  expect(normalizeAttachmentFileName('IMG_1001.png', 'image/jpeg')).toBe('IMG_1001.jpg');

  const uuid = (n: number) => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const mockClient: Pick<typeof apiClient, 'request'> = {
    async request(options: any) {
      options.beforeUploadDispatch?.();
      return {
        status: 422,
        headers: {},
        data: {
          success: false,
          error_code: 'ATTACHMENT_CONTENT_TYPE_MISMATCH',
          message: 'Định dạng thực tế của tệp không khớp phần mở rộng.',
          data: null,
          meta: {
            upload_receipt: {
              contract: 'owner-attachment-upload-v1',
              command: 'UPLOAD',
              request_key: options.headers['Idempotency-Key'],
              actor_id: m.actor,
              auth_session_id: m.session,
              warehouse_id: m.warehouse,
              parent_type: 'INBOUND',
              parent_id: uuid(5),
              file_sha256: options.headers['X-Upload-SHA256'],
              attachment_id: null,
              outcome: 'REJECTED',
              http_status: 422,
              attachment_status_at_completion: null,
              attachment_version_at_completion: null,
              scan_result: 'UNSCANNED',
              completed_at: '2026-11-12T10:00:00+07:00',
            },
          },
        },
      } as any;
    },
  };

  await expect(
    uploadOwnerAttachment(
      'inbound',
      uuid(5),
      {
        uri: 'browser-file:1',
        name: 'bad.png',
        type: 'image/png',
        blob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }),
      },
      { warehouseId: m.warehouse, idempotencyKey: uuid(9) },
      mockClient,
    ),
  ).rejects.toMatchObject({
    code: 'P18_UPLOAD_REJECTED_VERIFIED',
    message: 'Định dạng thực tế của tệp không khớp phần mở rộng.',
  });

  jest.spyOn(apiClient, 'request').mockImplementation(options => mockClient.request(options));
  let hook!: ReturnType<typeof useAttachmentUpload>;
  function Harness() {
    hook = useAttachmentUpload(
      { owner: 'inbound', parentId: uuid(5), warehouseId: m.warehouse, onUploaded: () => undefined },
      {
        pick: async () => ({
          file: {
            uri: 'browser-file:1',
            name: 'bad.png',
            type: 'image/png',
            blob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }),
          },
          bytes: 8,
        }),
      },
    );
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Harness />);
  });
  await act(async () => {
    await hook.choose();
  });
  await act(async () => {
    await hook.upload();
  });
  expect(hook.error).toContain('Định dạng thực tế của tệp không khớp phần mở rộng.');
  await act(async () => tree.unmount());
});

test('p10DevTestEligible allows Web runtime via cookie transport', () => {
  jest.isolateModules(() => {
    jest.doMock('../src/config/buildProfile', () => ({ BUILD_PROFILE: 'dev-test' }));
    jest.doMock('../src/auth/tokenTransport', () => ({
      usesBodyTokenTransport: false,
      usesCookieTokenTransport: true,
    }));
    const { p10DevTestEligible } = require('../src/config/p10DevTest');
    const webEnv: AppEnvironment = {
      name: 'dev-test',
      label: 'web-preview',
      apiBaseUrl: 'https://khohoanamdev.lptech.info.vn',
      requestTimeoutMs: 1000,
      expectedTier: 'dev-test',
      environmentClassVerified: true,
      wmsGateApproved: false,
      behindEdgeProxy: false,
    };
    expect(p10DevTestEligible(webEnv)).toBe(true);
  });
});

test('P04.S03 InboundReviewScreen displays creator name and role instead of Chua xac minh', async () => {
  const storage = createStorage(createMemoryBackend());
  const service = createP04ReviewService({ scenario: 'normal', calls: [] });
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P04NativeFlow
          onExit={() => undefined}
          service={service}
          storage={storage}
          getSession={() => ({ ...P04_REVIEW_SESSION, userName: 'Nguyễn Văn Kho' })}
          actorName="Nguyễn Văn Kho"
          actorRole="Thủ kho"
        />
      </AppProviders>,
    );
  });

  try {
    const create = tree.root.findByType(InboundCreateScreen);
    await act(async () => {
      create.props.onChange({
        ...create.props.draft,
        name: 'P04 creator test',
        inboundCategory: 'PRODUCT',
      });
    });
    await act(async () => {
      tree.root.findByType(InboundCreateScreen).props.onContinue();
    });
    const scanner = tree.root.findByType(BusinessScanScreen);
    await act(async () => {
      await scanner.props.onScan('HN1|SKU=DCJZ2090i|ITEM=LOCAL-P04-CREATOR', 'MANUAL');
    });
    await act(async () => {
      tree.root.findByType(BusinessScanScreen).props.onDone();
    });
    const review = tree.root.findByType(InboundReviewScreen);
    expect(review.props.actorName).toBe('Nguyễn Văn Kho');
    expect(review.props.actorRole).toBe('Thủ kho');
    expect(textOf(tree)).toContain('Nguyễn Văn Kho');
    expect(textOf(tree)).toContain('Thủ kho');
    expect(textOf(tree)).not.toContain('"Chưa xác minh"');
  } finally {
    await act(async () => tree.unmount());
  }
});
