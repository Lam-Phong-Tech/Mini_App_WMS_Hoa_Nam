import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import type { RequestOptions } from '../src/api/client';
import type { Session } from '../src/auth/session';
import { AppProviders } from '../src/app/App';
import { AppError } from '../src/errors/AppError';
import { createP04Flow } from '../src/features/inbound/p04Flow';
import {
  emptyP05CreateForm,
  p05FormSnapshot,
} from '../src/features/outbound/p05CreateForm';
import { createP05CreateOwner } from '../src/features/outbound/p05CreateOwner';
import type { P05Client } from '../src/services/wms/p05Outbound';
import { ScanTaskPickerScreen } from '../src/features/scan/ScanTaskPickerScreen';
import * as homeService from '../src/services/wms/home';
import * as p03DraftsModule from '../src/services/wms/p03Drafts';
import {
  MAX_ACTIVE_P03_DRAFTS,
  P03_DRAFT_LIMIT_CODE,
  assertCanCreateP03Draft,
  createP03DraftLimitError,
  p03DraftLimitMessage,
  type P03ActiveDraftSummary,
} from '../src/services/wms/p03DraftPolicy';
import { createP04Service, type P04Body, type P04Item } from '../src/services/wms/p04Inbound';
import { createP05CreateService } from '../src/services/wms/p05Create';
import { createMemoryBackend, createStorage } from '../src/storage/storage';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const scope = { actorId: id(1), authSessionId: id(2), warehouseId: id(3) };
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('p03DraftPolicy limit = 3', () => {
  test('allows creating up to 2->3 drafts, blocks 4th new draft, and always allows editing existing active draft', async () => {
    expect(MAX_ACTIVE_P03_DRAFTS).toBe(3);
    const items = [
      { document_id: id(101) },
      { document_id: id(102) },
      { document_id: id(103) },
    ];
    await expect(
      assertCanCreateP03Draft(scope, undefined, async () => ({
        total: 2,
        items: items.slice(0, 2),
      })),
    ).resolves.toBeUndefined();

    await expect(
      assertCanCreateP03Draft(scope, undefined, async () => ({
        total: 3,
        items,
      })),
    ).rejects.toMatchObject({ code: P03_DRAFT_LIMIT_CODE });

    await expect(
      assertCanCreateP03Draft(scope, id(104), async () => ({
        total: 3,
        items,
      })),
    ).rejects.toMatchObject({ code: P03_DRAFT_LIMIT_CODE });

    await expect(
      assertCanCreateP03Draft(scope, id(102), async () => ({
        total: 3,
        items,
      })),
    ).resolves.toBeUndefined();
  });
});

describe('P04 inbound 3-draft limit + remote resume & edit', () => {
  function p04Harness() {
    const session: Session = {
      accessToken: 'test-token',
      userId: scope.actorId,
      authSessionId: scope.authSessionId,
      activeWarehouseId: scope.warehouseId,
      userName: 'Test Actor',
    };
    const storage = createStorage(createMemoryBackend());
    const calls: RequestOptions[] = [];
    let autoAssignDocNo = true;
    const serverDrafts = new Map<
      string,
      {
        document_id: string;
        scan_session_id: string;
        version: number;
        status: string;
        name: string;
        note: string;
        items: P04Item[];
        document_no: string | null;
      }
    >();

    const env = (data: unknown) => ({
      success: true,
      data,
      meta: { contract: 'mini-app-p04-v1' },
    });
    const toDoc = (d: NonNullable<ReturnType<typeof serverDrafts.get>>) => ({
      document_id: d.document_id,
      document_kind: 'STAGING_DRAFT',
      actor_id: scope.actorId,
      auth_session_id: scope.authSessionId,
      warehouse_id: scope.warehouseId,
      operation: 'INBOUND',
      scan_session_id: d.scan_session_id,
      version: d.version,
      status: d.status,
      codes: d.items.map(i => ({
        raw_code: i.raw_code,
        quantity: i.quantity,
        scan_source: i.scan_source,
      })),
      form: {
        p04_contract: 'mini-app-p04-v1',
        metadata: { inbound_type: 'receipt' },
      },
      codes_validated: false,
      business_document_id: null,
      business_status: null,
      last_request_id: null,
      stock_effect: 'NONE',
      metadata: {
        inbound_type: 'receipt',
        name: d.name,
        note: d.note,
        supplier_id: null,
      },
      items: d.items,
      document_no: d.document_no,
      scan_session: {
        document_id: d.document_id,
        scan_session_id: d.scan_session_id,
        auth_session_id: scope.authSessionId,
        warehouse_id: scope.warehouseId,
        status: 'OPEN',
        document_version: d.version,
        expires_at: null,
        expiry_policy: 'AUTH_SESSION',
      },
      created_at: '2026-11-12T08:00:00Z',
      updated_at: '2026-11-12T08:01:00Z',
    });

    const row = (i: P04Item, index = 0) => ({
      row_no: index + 1,
      raw_code: i.raw_code,
      outcome: 'ACCEPTED',
      reason_code: null,
      quantity: i.quantity,
      resolved: {
        item_type: 'ITEM',
        sku_id: id(80),
        sku_code: 'SKU-01',
        sku_name: 'Máy khoan Test',
        sku_type: 'PRODUCT',
        item_id: null,
        item_unique: i.raw_code,
        serial_number: i.raw_code,
        box_number: null,
        requires_quantity: false,
        requires_new_sku_type: false,
        is_serial_tracked: true,
        warehouse_id: scope.warehouseId,
        stock_effect: 'NONE',
      },
    });

    const client = {
      request: jest.fn(async (options: RequestOptions) => {
        calls.push(copy(options));
        const method = options.method ?? 'GET';
        const p = options.path;
        if (p.endsWith('/context')) {
          return {
            status: 200,
            data: env({
              actor_id: scope.actorId,
              auth_session_id: scope.authSessionId,
              active_warehouse_id: scope.warehouseId,
              warehouse_context: { status: 'READY' },
              warehouse_status: 'ACTIVE',
              inbound_supported: true,
              ...(autoAssignDocNo
                ? { document_number_assignment: 'WITH_DRAFT_SAVE' }
                : {}),
              permissions: {
                read: true,
                save: true,
                cancel: true,
                record: true,
              },
              available_warehouses: [
                {
                  warehouse_id: scope.warehouseId,
                  name: 'Kho chính',
                  code: 'KHO-01',
                  status: 'ACTIVE',
                },
              ],
            }),
          };
        }
        if (p.endsWith('/types')) {
          return {
            status: 200,
            data: env([
              { id: 'receipt', code: 'receipt', label: 'Nhập kho', allowed: true },
            ]),
          };
        }
        if (method === 'PUT' && p.includes('/drafts/')) {
          const docId = p.split('/').at(-1)!;
          const body = copy(options.body as P04Body);
          const existing = serverDrafts.get(docId);
          const version = (existing?.version ?? 0) + 1;
          const stored = {
            document_id: docId,
            scan_session_id: body.scan_session_id,
            version,
            status: 'DRAFT',
            name: body.name,
            note: body.note,
            items: body.items,
            document_no: existing?.document_no ?? `PN-20261112-000${version}`,
          };
          serverDrafts.set(docId, stored);
          return {
            status: existing ? 200 : 201,
            data: env({
              document: toDoc(stored),
              receipt: {
                request_id: options.headers!['Idempotency-Key'],
                document_id: docId,
                scan_session_id: body.scan_session_id,
                warehouse_id: scope.warehouseId,
                operation: 'INBOUND',
                command: 'SAVE',
                version,
                outcome: 'SUCCEEDED',
                committed_at: '2026-11-12T08:01:00Z',
              },
            }),
          };
        }
        if (p.endsWith('/scan-session')) {
          const docId = p.split('/').at(-2)!;
          return { status: 200, data: env(toDoc(serverDrafts.get(docId)!).scan_session) };
        }
        if (p.endsWith('/validate-code')) {
          const docId = p.split('/').at(-2)!;
          const d = serverDrafts.get(docId)!;
          const body = options.body as { client_event_id: string; item: P04Item };
          return {
            status: 200,
            data: env({
              document_id: docId,
              scan_session_id: d.scan_session_id,
              version: d.version,
              client_event_id: body.client_event_id,
              event_persisted: false,
              result: row(body.item),
              scan_evidence_created: false,
              stock_effect: 'NONE',
            }),
          };
        }
        if (p.endsWith('/review')) {
          const docId = p.split('/').at(-2)!;
          const d = serverDrafts.get(docId)!;
          const items = d.items.map((it, idx) => row(it, idx));
          const bySku = new Map<string, number>();
          for (const it of d.items) {
            bySku.set('SKU-01', (bySku.get('SKU-01') ?? 0) + it.quantity);
          }
          return {
            status: 200,
            data: env({
              document: toDoc(d),
              metadata: toDoc(d).metadata,
              supplier: null,
              items,
              sku_summary: [...bySku.entries()].map(([sku_code, quantity]) => ({
                sku_code,
                sku_name: 'Máy khoan Test',
                quantity,
              })),
              can_record: items.length > 0,
              revalidated_at: '2026-11-12T08:01:00Z',
              revalidation_policy: 'AGAIN_AT_RECORD',
              stock_effect: 'NONE',
              scan_evidence_created: false,
            }),
          };
        }
        if (method === 'GET' && p.includes('/drafts/') && !p.includes('/requests/')) {
          const docId = p.split('/').at(-1)!;
          const d = serverDrafts.get(docId);
          if (!d) {
            throw new AppError({
              kind: 'http',
              status: 404,
              code: 'DRAFT_NOT_FOUND',
              message: 'Not found',
            });
          }
          return { status: 200, data: env({ document: toDoc(d) }) };
        }
        throw new Error(`Unexpected path: ${method} ${p}`);
      }),
    };

    const service = createP04Service(
      client as unknown as p03DraftsModule.P03Client,
      () => session,
    );
    return {
      client,
      calls,
      storage,
      session,
      service,
      serverDrafts,
      setAutoAssignDocNo: (next: boolean) => {
        autoAssignDocNo = next;
      },
    };
  }

  test('blocks creating a 4th inbound draft when limit is reached, while allowing resuming, editing and removing scans on existing BE draft', async () => {
    const h = p04Harness();
    const limitReachedChecker = jest.fn(async (_s, candidateId) => {
      await assertCanCreateP03Draft(scope, candidateId, async () => ({
        total: 3,
        items: [
          { document_id: id(201) },
          { document_id: id(202) },
          { document_id: id(203) },
        ],
      }));
    });

    // 1. Opening a brand new draft at 3/3 fails begin with P03_DRAFT_LIMIT_REACHED and sends zero PUTs
    const blocked = createP04Flow({
      service: h.service,
      storage: h.storage,
      getSession: () => h.session,
      checkDraftLimit: limitReachedChecker,
    });
    await blocked.begin();
    expect(blocked.snapshot().messageCode).toBe(P03_DRAFT_LIMIT_CODE);
    expect(h.calls.filter(c => c.method === 'PUT')).toHaveLength(0);

    // 2. Also blocks save() on a never-saved local draft when limit reaches 3/3 before PUT
    h.setAutoAssignDocNo(false);
    let activeTotal = 2;
    const dynamicChecker = jest.fn(async (_s, candidateId) => {
      await assertCanCreateP03Draft(scope, candidateId, async () => ({
        total: activeTotal,
        items:
          activeTotal >= 3
            ? [
                { document_id: id(201) },
                { document_id: id(202) },
                { document_id: id(203) },
              ]
            : [{ document_id: id(201) }, { document_id: id(202) }],
      }));
    });
    const draftRun = createP04Flow({
      service: h.service,
      storage: h.storage,
      getSession: () => h.session,
      checkDraftLimit: dynamicChecker,
    });
    await draftRun.begin();
    expect(draftRun.snapshot().run?.server).toBeUndefined();
    draftRun.metadata({
      ...draftRun.snapshot().run!.ui,
      name: 'Phiếu thứ 4',
    });
    activeTotal = 3;
    expect(await draftRun.saveAndLeave()).toBe(false);
    expect(draftRun.snapshot().messageCode).toBe(P03_DRAFT_LIMIT_CODE);
    expect(h.calls.filter(c => c.method === 'PUT')).toHaveLength(0);
    h.setAutoAssignDocNo(true);

    // 3. Seed an existing BE draft not stored locally, resume & edit it at 3/3
    h.serverDrafts.set(id(201), {
      document_id: id(201),
      scan_session_id: id(301),
      version: 1,
      status: 'DRAFT',
      name: 'PN-20261112-0001',
      note: 'Ghi chú ban đầu',
      items: [{ raw_code: 'HN1|SKU=SKU-01|ITEM=01', quantity: 1, scan_source: 'CAMERA' }],
      document_no: 'PN-20261112-0001',
    });
    const freshStorage = createStorage(createMemoryBackend());
    const editor = createP04Flow({
      service: h.service,
      storage: freshStorage,
      getSession: () => h.session,
      checkDraftLimit: limitReachedChecker,
    });
    await editor.begin(undefined, undefined, id(201));
    expect(editor.snapshot().run?.identity.documentId).toBe(id(201));
    expect(editor.snapshot().run?.items).toHaveLength(1);

    editor.metadata({
      ...editor.snapshot().run!.ui,
      note: 'Đã sửa nháp thành công',
    });
    expect(await editor.saveAndLeave()).toBe(true);
    expect(editor.snapshot().run?.server?.version).toBe(2);
    expect(h.serverDrafts.get(id(201))?.note).toBe('Đã sửa nháp thành công');

    // Scan another item, review, then removeNewestSku -> saves v4 and stays editable
    await editor.scan('HN1|SKU=SKU-01|ITEM=02', 'CAMERA');
    expect(editor.snapshot().run?.items).toHaveLength(2);
    await editor.next();
    expect(editor.snapshot().run?.ui.step).toBe(2);
    expect(editor.snapshot().review).toBeDefined();
    await editor.removeNewestSku('SKU-01');
    expect(editor.snapshot().run?.items).toHaveLength(1);
    expect(editor.snapshot().run?.server?.version).toBe(4);
  });

  test.each(['new', 'remote'] as const)(
    'L03 P04 %s entry preserves dirty saved work and still permits same-draft navigation',
    async (target) => {
      const h = p04Harness();
      const make = () =>
        createP04Flow({
          service: h.service,
          storage: h.storage,
          getSession: () => h.session,
        });
      const owner = make();
      expect(await owner.begin()).toBe(true);
      owner.metadata({
        ...owner.snapshot().run!.ui,
        note: 'Verified initial note',
      });
      expect(await owner.saveAndLeave()).toBe(true);
      owner.metadata({
        ...owner.snapshot().run!.ui,
        note: 'Unsaved Unicode đ 👋',
      });
      const original = owner.snapshot().run!,
        key = 'p04.runs.v1/' + original.id;
      const stored = h.storage.getString(key),
        before = h.calls.length;
      h.serverDrafts.set(id(220), {
        document_id: id(220),
        scan_session_id: id(320),
        version: 1,
        status: 'DRAFT',
        name: 'Remote',
        note: '',
        items: [],
        document_no: 'PN-20261112-0020',
      });
      const switcher = make();

      expect(
        await switcher.begin(
          undefined,
          undefined,
          target === 'remote' ? id(220) : undefined,
          target === 'new',
        ),
      ).toBe(false);
      expect(switcher.snapshot().messageCode).toBe('P04_OTHER_DRAFT_UNSAVED');
      expect(h.storage.getString(key)).toBe(stored);
      const reader = make();
      expect(await reader.begin(undefined, undefined, original.id)).toBe(true);
      expect(reader.back()).toBe(true);
      expect(reader.snapshot().run!.ui.note).toBe('Unsaved Unicode đ 👋');
      expect(reader.snapshot().run!.identity).toEqual(original.identity);
      expect(
        h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
      ).toBe(true);
    },
  );

  test('L03 P04 never-saved edits require explicit local discard before a new draft', async () => {
    const h = p04Harness();
    h.setAutoAssignDocNo(false);
    const make = () =>
      createP04Flow({
        service: h.service,
        storage: h.storage,
        getSession: () => h.session,
      });
    const owner = make();
    await owner.begin();
    owner.metadata({ ...owner.snapshot().run!.ui, note: 'Local unsaved note' });
    const original = owner.snapshot().run!;
    const switcher = make();
    expect(await switcher.begin(undefined, undefined, undefined, true)).toBe(
      false,
    );
    expect(switcher.snapshot().messageCode).toBe('P04_OTHER_DRAFT_UNSAVED');
    expect(
      h.storage.getObject<typeof original>('p04.runs.v1/' + original.id)!.ui.note,
    ).toBe('Local unsaved note');
    expect(await owner.cancel('Explicit local discard')).toBe(true);
    expect(await switcher.begin(undefined, undefined, undefined, true)).toBe(
      true,
    );
    expect(switcher.snapshot().run!.identity).not.toEqual(original.identity);
    expect(h.calls.every((c) => !c.method || c.method === 'GET')).toBe(true);
  });

  test('L03 P04 a clean assigned-name draft and UI-only view state can be parked without saving again', async () => {
    const h = p04Harness();
    const make = () =>
      createP04Flow({
        service: h.service,
        storage: h.storage,
        getSession: () => h.session,
        autoNameFromDocumentCode: true,
      });
    const owner = make();
    expect(await owner.begin()).toBe(true);
    const original = owner.snapshot().run!;
    expect(original.savedBody!.name).toBe('');
    expect(original.ui.name).toBe(original.server!.document_no);
    owner.view({ rawInput: 'Unsubmitted UI search', scroll: { 1: 50 } });
    expect(await make().begin(undefined, undefined, undefined, true)).toBe(true);
    expect(
      h.storage.getObject<typeof original>('p04.runs.v1/' + original.id)!.view!
        .rawInput,
    ).toBe('Unsubmitted UI search');
  });

  test('L03 P04 UNKNOWN owner checks block a replacement even when the saved body is clean', async () => {
    const h = p04Harness();
    const make = () =>
      createP04Flow({
        service: h.service,
        storage: h.storage,
        getSession: () => h.session,
      });
    const owner = make();
    await owner.begin();
    owner.metadata({ ...owner.snapshot().run!.ui, name: 'P04 held validation' });
    expect(await owner.next()).toBe(true);
    jest
      .spyOn(h.service, 'validate')
      .mockRejectedValueOnce(
        new AppError({ kind: 'timeout', message: 'Lost validation' }),
      );
    await expect(
      owner.scan('HN1|SKU=SKU-01|ITEM=01', 'MANUAL'),
    ).rejects.toThrow();
    const original = owner.snapshot().run!,
      before = h.calls.length;
    expect(original.ownerChecks!.at(-1)!.outcome).toBe('UNKNOWN');
    const switcher = make();
    expect(await switcher.begin(undefined, undefined, undefined, true)).toBe(
      false,
    );
    expect(switcher.snapshot().messageCode).toBe('P04_OTHER_DRAFT_PENDING');
    expect(
      h.storage.getObject<typeof original>('p04.runs.v1/' + original.id)!
        .ownerChecks,
    ).toEqual(original.ownerChecks);
    expect(
      h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
    ).toBe(true);
  });

  test('parks clean active local run on startNew and rejects switching if active run has unsaved local edits', async () => {
    const h = p04Harness();
    const allowChecker = jest.fn(async () => undefined);
    const flow = createP04Flow({
      service: h.service,
      storage: h.storage,
      getSession: () => h.session,
      checkDraftLimit: allowChecker,
    });
    await flow.begin();
    const firstId = flow.snapshot().run!.identity.documentId;
    flow.metadata({
      ...flow.snapshot().run!.ui,
      name: 'Phiếu nhập 1',
    });
    expect(await flow.saveAndLeave()).toBe(true);
    expect(flow.snapshot().run?.server?.version).toBe(2);

    // Dirty edit blocks switching to startNew
    flow.metadata({
      ...flow.snapshot().run!.ui,
      note: 'Thay đổi chưa lưu',
    });
    const blockedSwitch = createP04Flow({
      service: h.service,
      storage: h.storage,
      getSession: () => h.session,
      checkDraftLimit: allowChecker,
    });
    await blockedSwitch.begin(undefined, undefined, undefined, true);
    expect(blockedSwitch.snapshot().messageCode).toBe('P04_OTHER_DRAFT_UNSAVED');

    // Save dirty change -> clean -> startNew creates a second run cleanly and archives first as closed
    expect(await flow.saveAndLeave()).toBe(true);
    await blockedSwitch.begin(undefined, undefined, undefined, true);
    expect(blockedSwitch.snapshot().phase).toBe('ready');
    const secondId = blockedSwitch.snapshot().run!.identity.documentId;
    expect(secondId).not.toBe(firstId);

    // Resume first run back via resumeDraftId
    const reopenFirst = createP04Flow({
      service: h.service,
      storage: h.storage,
      getSession: () => h.session,
      checkDraftLimit: allowChecker,
    });
    await reopenFirst.begin(undefined, undefined, firstId);
    expect(reopenFirst.snapshot().run?.identity.documentId).toBe(firstId);
    expect(reopenFirst.snapshot().run?.closed).not.toBe(true);
  });
});

describe('P05 outbound 3-draft limit + multi-draft archive & BE hydration', () => {
  function p05Harness() {
    let counter = 500;
    const session: Session = {
      userId: scope.actorId,
      authSessionId: scope.authSessionId,
      activeWarehouseId: scope.warehouseId,
      accessToken: 'TEST-ONLY',
    };
    const calls: RequestOptions[] = [];
    const drafts = new Map<string, Record<string, unknown>>();
    const env = (data: unknown, contract = 'mini-app-p03-v1') => ({
      success: true,
      data,
      meta: {
        contract,
        numbering_contract: 'p05-save-numbering-v1',
        numbering_revision: 'p05-save-numbering-r1',
      },
    });
    const client = {
      async request<T>(r: RequestOptions) {
        calls.push(copy(r));
        const body = (r.body ?? {}) as Record<string, unknown>;
        if (r.path.endsWith('/context')) {
          return {
            status: 200,
            data: env(
              {
                document_number_assignment: 'WITH_DRAFT_SAVE',
                numbering: {
                  contract: 'p05-save-numbering-v1',
                  revision: 'p05-save-numbering-r1',
                  mode: 'MANUAL_CREATE_ONLY',
                  schema_ready: true,
                  allowed: true,
                  format: 'PX-YYYYMMDD-SEQUENCE',
                  cancel_policy: 'RETAIN_NEVER_REUSE',
                  source_linked_policy: 'KEEP_SOURCE_DOCUMENT_NO',
                  stock_effect: 'NONE',
                  save: {
                    method: 'PUT',
                    path: '/api/v1/mini-app/drafts/{draft_id}',
                    operation: 'OUTBOUND',
                    headers: {
                      'X-Outbound-Numbering-Contract': 'p05-save-numbering-v1',
                    },
                    response_field: 'data.document.document_no',
                  },
                },
                actor_id: scope.actorId,
                auth_session_id: scope.authSessionId,
                active_warehouse_id: scope.warehouseId,
                warehouse_context: { status: 'READY' },
                available_warehouses: [
                  { warehouse_id: scope.warehouseId, name: 'Kho chính', status: 'ACTIVE' },
                ],
                permissions: { read: true, save: true, record: true, cancel: true },
                record: { reconcile_mode: 'P03_LINKED' },
                address_contract: { format: 'TEXT', structured_codes_supported: false },
              },
              'mini-app-p05-v1',
            ) as T,
            header: () => undefined,
          };
        }
        if (r.path === '/api/v1/recipients') {
          return {
            status: 200,
            data: {
              success: true,
              data: [
                {
                  agency_id: id(60),
                  agency_name: 'Đại lý An Bình',
                  phone: '0901234567',
                  address: '12 Nguyễn Huệ, TP.HCM',
                  status: 'ACTIVE',
                },
              ],
              meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
            } as T,
            header: () => undefined,
          };
        }
        if (r.path === '/api/v1/mini-app/products') {
          return {
            status: 200,
            data: {
              success: true,
              data: [
                {
                  sku_id: id(70),
                  sku_code: 'SP-01',
                  sku_type: 'PRODUCT',
                  category_name: 'Máy cắt',
                  brand_name: 'Hoa Nam',
                  status: 'ACTIVE',
                },
              ],
              meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
            } as T,
            header: () => undefined,
          };
        }
        if (r.path.endsWith('/resolve-code')) {
          const raw = String(body.raw_code ?? '');
          return {
            status: 200,
            data: {
              success: true,
              data: {
                eligible_for_outbound: true,
                sku_type: 'PRODUCT',
                sku_id: id(70),
                sku_code: 'SP-01',
                item_id: raw.includes('02') ? id(72) : id(71),
                available_qty: 5,
                sku_name: 'Máy cắt Test',
              },
              meta: {},
            } as T,
            header: () => undefined,
          };
        }
        if ((r.method ?? 'GET') === 'GET' && r.path.includes('/drafts/')) {
          const docId = r.path.split('/').pop()!;
          return {
            status: 200,
            data: env(drafts.get(docId)) as T,
            header: () => undefined,
          };
        }
        if (r.method === 'PUT' && r.path.includes('/drafts/')) {
          const docId = r.path.split('/').pop()!;
          const prior = drafts.get(docId);
          const version = Number(prior?.version ?? 0) + 1;
          const docNo =
            (prior?.document_no as string | undefined) ??
            `PX-20261112-${String(drafts.size + 1).padStart(4, '0')}`;
          const stored = {
            document_kind: 'STAGING_DRAFT',
            document_id: docId,
            scan_session_id: body.scan_session_id,
            auth_session_id: scope.authSessionId,
            warehouse_id: scope.warehouseId,
            operation: 'OUTBOUND',
            version,
            status: 'DRAFT',
            stock_effect: 'NONE',
            codes_validated: false,
            codes: body.codes,
            form: body.form,
            title: body.title,
            document_no: docNo,
            numbering_status: 'ASSIGNED',
          };
          drafts.set(docId, copy(stored));
          return {
            status: prior ? 200 : 201,
            data: env({
              receipt: {
                request_id: r.headers?.['Idempotency-Key'],
                document_id: docId,
                scan_session_id: body.scan_session_id,
                warehouse_id: scope.warehouseId,
                operation: 'OUTBOUND',
                command: 'SAVE',
                version,
                outcome: 'SUCCEEDED',
                committed_at: '2026-11-12T08:01:00Z',
              },
              document: stored,
            }) as T,
            header: () => undefined,
          };
        }
        throw new Error(`Unexpected request ${r.method} ${r.path}`);
      },
    } as P05Client;

    const service = createP05CreateService(client, () => session);
    const storage = createStorage(createMemoryBackend());
    const geo = {
      provinces: async () => ({
        items: [{ code: '79', name: 'TP.HCM' }],
        stale: false,
      }),
      wards: async () => ({
        items: [{ code: '79001', name: 'Phường Bến Nghé' }],
        stale: false,
      }),
    };
    const makeOwner = (
      extra: Partial<Parameters<typeof createP05CreateOwner>[0]> = {},
    ) =>
      createP05CreateOwner({
        storage,
        service,
        getScope: () => scope,
        uuid: () => id(++counter),
        geo,
        ...extra,
      });

    return { calls, drafts, storage, makeOwner, service };
  }

  test('blocks creating a 4th outbound draft at 3/3 on requestDocumentNumber/save while allowing existing draft edits', async () => {
    const h = p05Harness();
    const limitReached = jest.fn(async (_s, candidateId) => {
      await assertCanCreateP03Draft(scope, candidateId, async () => ({
        total: 3,
        items: [
          { document_id: id(801) },
          { document_id: id(802) },
          { document_id: id(803) },
        ],
      }));
    });

    const newOwner = h.makeOwner({ checkDraftLimit: limitReached });
    await newOwner.initialize();
    expect(await newOwner.requestDocumentNumber()).toBe(false);
    expect(newOwner.snapshot().errorCode).toBe(P03_DRAFT_LIMIT_CODE);
    expect(h.calls.filter(c => c.method === 'PUT')).toHaveLength(0);

    // Seed remote BE draft id(801) with 1 scanned code
    const remoteForm = {
      ...emptyP05CreateForm(),
      name: 'PX-20261112-0001',
      recipientId: 'walk-in',
      recipient: 'Khách lẻ Test',
      phone: '0901234567',
      province: '79',
      provinceName: 'TP.HCM',
      ward: '79001',
      wardName: 'Phường Bến Nghé',
      address: '10 Lê Lợi',
      plannedInput: '2',
      group: 'Máy cắt',
      groups: ['Máy cắt'],
    };
    h.drafts.set(id(801), {
      document_kind: 'STAGING_DRAFT',
      document_id: id(801),
      scan_session_id: id(811),
      auth_session_id: scope.authSessionId,
      warehouse_id: scope.warehouseId,
      operation: 'OUTBOUND',
      version: 1,
      status: 'DRAFT',
      stock_effect: 'NONE',
      codes_validated: false,
      codes: [{ raw_code: 'HN1|SKU=SP-01|ITEM=01', scan_source: 'CAMERA' }],
      form: p05FormSnapshot(remoteForm),
      title: 'PX-20261112-0001',
      document_no: 'PX-20261112-0001',
      numbering_status: 'ASSIGNED',
    });

    const resumeOwner = h.makeOwner({ checkDraftLimit: limitReached });
    expect(await resumeOwner.initialize(undefined, false, id(801))).toBe(true);
    const snap = resumeOwner.snapshot();
    expect(snap.draftId).toBe(id(801));
    expect(snap.version).toBe(1);
    expect(snap.documentNo).toBe('PX-20261112-0001');
    expect(snap.accepted).toHaveLength(1);
    expect(snap.accepted[0]?.itemId).toBe(id(71));

    // Edit note & save even at 3/3 active drafts
    resumeOwner.field('note', 'Cập nhật từ sửa nháp');
    expect(await resumeOwner.save()).toBe(true);
    expect(resumeOwner.snapshot().version).toBe(2);

    // Unknown id(999) still refuses with P05_RESUME_DRAFT_MISMATCH and 0 PUTs
    const putsBefore = h.calls.filter(c => c.method === 'PUT').length;
    const missing = h.makeOwner({ checkDraftLimit: limitReached });
    expect(await missing.initialize(undefined, false, id(999))).toBe(false);
    expect(missing.snapshot().errorCode).toBe('P05_RESUME_DRAFT_MISMATCH');
    expect(h.calls.filter(c => c.method === 'PUT')).toHaveLength(putsBefore);
  });

  test.each(['new', 'archive'] as const)(
    'L03 P05 %s entry keeps dirty saved journal intact and permits reopening it',
    async (target) => {
      const h = p05Harness();
      let owner = h.makeOwner();
      await owner.initialize();
      expect(await owner.requestDocumentNumber()).toBe(true);
      const firstId = owner.snapshot().draftId;
      let otherId: string | undefined;
      if (target === 'archive') {
        const other = h.makeOwner();
        expect(await other.initialize(undefined, false, undefined, true)).toBe(
          true,
        );
        expect(await other.requestDocumentNumber()).toBe(true);
        otherId = other.snapshot().draftId;
        owner = h.makeOwner();
        expect(await owner.initialize(undefined, false, firstId)).toBe(true);
      }
      owner.field('note', 'Unsaved outbound đ 👋');
      const original = owner.snapshot(),
        before = h.calls.length;
      const stored = h.storage
        .keys()
        .map((key) => [key, h.storage.getString(key)]);
      const switcher = h.makeOwner();
      expect(
        await switcher.initialize(undefined, false, otherId, target === 'new'),
      ).toBe(false);
      expect(switcher.snapshot().errorCode).toBe('P05_DIRTY_DRAFT_ACTIVE');
      expect(
        h.storage.keys().map((key) => [key, h.storage.getString(key)]),
      ).toEqual(stored);
      expect(owner.back()).toBe(true);
      const reader = h.makeOwner();
      expect(await reader.initialize()).toBe(true);
      expect(reader.snapshot().draftId).toBe(original.draftId);
      expect(reader.snapshot().form).toEqual(original.form);
      expect(
        h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
      ).toBe(true);
    },
  );

  test.each([false, true])(
    'L03 P05 version-zero replacement distinguishes a blank draft from unsaved edits; dirty=%s',
    async (dirty) => {
      const h = p05Harness(),
        owner = h.makeOwner();
      await owner.initialize();
      if (dirty) owner.field('note', 'Never saved user edit');
      const original = owner.snapshot(),
        before = h.calls.length;
      const stored = h.storage
        .keys()
        .map((key) => [key, h.storage.getString(key)]);
      const switcher = h.makeOwner();
      expect(await switcher.initialize(undefined, false, undefined, true)).toBe(
        !dirty,
      );
      if (dirty) {
        expect(switcher.snapshot().errorCode).toBe('P05_DIRTY_DRAFT_ACTIVE');
        expect(
          h.storage.keys().map((key) => [key, h.storage.getString(key)]),
        ).toEqual(stored);
        expect(await owner.discard()).toBe(true);
        expect(await switcher.initialize(undefined, false, undefined, true)).toBe(
          true,
        );
      }
      expect(switcher.snapshot().draftId).not.toBe(original.draftId);
      expect(
        h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
      ).toBe(true);
    },
  );

  test('L03 P05 UNKNOWN SAVE retains its original journal when a replacement is requested', async () => {
    const h = p05Harness(),
      owner = h.makeOwner();
    await owner.initialize();
    await owner.requestDocumentNumber();
    owner.field('note', 'Held save');
    jest
      .spyOn(h.service, 'execute')
      .mockRejectedValueOnce(
        new AppError({ kind: 'timeout', message: 'Lost SAVE' }),
      );
    expect(await owner.save()).toBe(false);
    const original = owner.snapshot(),
      before = h.calls.length;
    const stored = h.storage.keys().map((key) => [key, h.storage.getString(key)]);
    expect(original.pending!.command).toBe('SAVE');
    expect(original.unknown).toBe(true);
    const switcher = h.makeOwner();
    expect(await switcher.initialize(undefined, false, undefined, true)).toBe(
      false,
    );
    expect(switcher.snapshot().errorCode).toBe('P05_UNRESOLVED_DRAFT_ACTIVE');
    expect(
      h.storage.keys().map((key) => [key, h.storage.getString(key)]),
    ).toEqual(stored);
    expect(
      h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
    ).toBe(true);
  });

  test('L03 P05 UNKNOWN owner check cannot be archived away as a clean saved draft', async () => {
    const h = p05Harness(),
      owner = h.makeOwner();
    await owner.initialize();
    await owner.requestDocumentNumber();
    owner.choose('recipient', 'walk-in');
    owner.field('recipient', 'Test recipient');
    owner.field('phone', '0901234567');
    owner.choose('province', '79');
    await owner.loadGeo('79');
    owner.choose('ward', '79001');
    owner.field('address', '10 Test');
    owner.chooseGroups(['Máy cắt']);
    expect(await owner.begin()).toBe(true);
    jest
      .spyOn(h.service, 'resolve')
      .mockRejectedValueOnce(
        new AppError({ kind: 'timeout', message: 'Lost resolve' }),
      );
    await owner.scan('HN1|SKU=SP-01|ITEM=01', 'MANUAL');
    const original = owner.snapshot(),
      before = h.calls.length;
    expect(original.ownerChecks!.at(-1)!.outcome).toBe('UNKNOWN');
    expect(original.pending).toBeNull();
    const stored = h.storage.keys().map((key) => [key, h.storage.getString(key)]);
    const switcher = h.makeOwner();
    expect(await switcher.initialize(undefined, false, undefined, true)).toBe(
      false,
    );
    expect(switcher.snapshot().errorCode).toBe('P05_UNRESOLVED_DRAFT_ACTIVE');
    expect(
      h.storage.keys().map((key) => [key, h.storage.getString(key)]),
    ).toEqual(stored);
    expect(
      h.calls.slice(before).every((c) => !c.method || c.method === 'GET'),
    ).toBe(true);
  });

  test('archives clean draft on startNew, switches back cleanly, and guards dirty unsaved local edits', async () => {
    const h = p05Harness();
    const allow = jest.fn(async () => undefined);
    const owner1 = h.makeOwner({ checkDraftLimit: allow });
    await owner1.initialize();
    expect(await owner1.requestDocumentNumber()).toBe(true);
    const firstId = owner1.snapshot().draftId;

    // Make unsaved dirty change -> startNew must refuse switch without clobbering
    owner1.field('note', 'Chưa lưu lên server');
    const switcher = h.makeOwner({ checkDraftLimit: allow });
    expect(await switcher.initialize(undefined, false, undefined, true)).toBe(false);
    expect(switcher.snapshot().errorCode).toBe('P05_DIRTY_DRAFT_ACTIVE');

    // Save -> clean -> startNew creates a second draft and archives firstId
    expect(await owner1.save()).toBe(true);
    expect(await switcher.initialize(undefined, false, undefined, true)).toBe(true);
    const secondId = switcher.snapshot().draftId;
    expect(secondId).not.toBe(firstId);
    expect(await switcher.requestDocumentNumber()).toBe(true);
    expect(switcher.snapshot().version).toBe(1);

    // Switch back to firstId from archive
    const backToFirst = h.makeOwner({ checkDraftLimit: allow });
    expect(await backToFirst.initialize(undefined, false, firstId)).toBe(true);
    expect(backToFirst.snapshot().draftId).toBe(firstId);
    expect(backToFirst.snapshot().form.note).toBe('Chưa lưu lên server');
  });
});

describe('ScanTaskPickerScreen active drafts list + 3/3 guard', () => {
  const sampleDrafts: P03ActiveDraftSummary[] = [
    {
      document_id: id(901),
      document_kind: 'STAGING_DRAFT',
      scan_session_id: id(911),
      auth_session_id: scope.authSessionId,
      warehouse_id: scope.warehouseId,
      operation: 'INBOUND',
      version: 2,
      status: 'DRAFT',
      codes: [{ raw_code: 'HN1|SKU=A|ITEM=1', quantity: 1 }],
      form: { metadata: { name: 'Nhập sáng' } },
      title: 'Nhập sáng',
      document_no: 'PN-20261112-0001',
      codes_validated: false,
      business_document_id: null,
      business_status: null,
      last_request_id: null,
      stock_effect: 'NONE',
    },
    {
      document_id: id(902),
      document_kind: 'STAGING_DRAFT',
      scan_session_id: id(912),
      auth_session_id: scope.authSessionId,
      warehouse_id: scope.warehouseId,
      operation: 'OUTBOUND',
      version: 1,
      status: 'DRAFT',
      codes: [],
      form: {},
      document_no: 'PX-20261112-0001',
      codes_validated: false,
      business_document_id: null,
      business_status: null,
      last_request_id: null,
      stock_effect: 'NONE',
    },
    {
      document_id: id(903),
      document_kind: 'STAGING_DRAFT',
      scan_session_id: id(913),
      auth_session_id: scope.authSessionId,
      warehouse_id: scope.warehouseId,
      operation: 'INBOUND',
      version: 1,
      status: 'DRAFT',
      codes: [],
      form: {},
      document_no: 'PN-20261112-0002',
      codes_validated: false,
      business_document_id: null,
      business_status: null,
      last_request_id: null,
      stock_effect: 'NONE',
    },
  ];

  function mockReadyPickerContext() {
    jest.spyOn(p03DraftsModule, 'getP03Context').mockResolvedValue({
      auth_session_id: scope.authSessionId,
      active_warehouse_id: scope.warehouseId,
      warehouse_context: { status: 'READY' },
      available_warehouses: [
        { warehouse_id: scope.warehouseId, name: 'Kho HN', status: 'ACTIVE' },
      ],
      permissions: {
        INBOUND: { read: true, save: true, cancel: true },
        OUTBOUND: { read: true, save: true, cancel: true },
        WARRANTY: { read: true, save: true, cancel: true },
        COMPONENT_ISSUE: { read: true, save: true, cancel: true },
      },
      warehouse_profile: { allowed: true },
      admin_contact: { status: 'NONE', channels: [] },
      document_kind: 'STAGING_DRAFT',
      record_handoff_required: true,
    });
    jest.spyOn(homeService, 'fetchHomeWarehouse').mockResolvedValue({
      id: scope.warehouseId,
      code: 'KHO-HN',
      name: 'Kho HN',
      status: 'ACTIVE',
    });
  }

  test('renders 3/3 active drafts, supports Sửa nháp resume, and blocks creating a 4th draft', async () => {
    mockReadyPickerContext();
    const onSelect = jest.fn();
    const onStartNewDraft = jest.fn();
    const onResumeDraft = jest.fn();
    let tree!: Renderer.ReactTestRenderer;

    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <ScanTaskPickerScreen
            onSelect={onSelect}
            onStartNewDraft={onStartNewDraft}
            onResumeDraft={onResumeDraft}
            onHome={() => undefined}
            draftOverviewLoader={async () => ({
              limit: 3,
              total: 3,
              items: sampleDrafts,
            })}
          />
        </AppProviders>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    const out = JSON.stringify(tree.toJSON());
    expect(out).toContain('Phiếu nháp đang mở (3/3)');
    expect(out).toContain('Đạt giới hạn');
    expect(out).toContain('PN-20261112-0001');
    expect(out).toContain('PX-20261112-0001');

    // Tapping Nhập kho at 3/3 shows limit notice and blocks navigation
    const inboundBtn = tree.root.findByProps({ testID: 'p03-choice-inbound' });
    await act(async () => {
      inboundBtn.props.onPress();
    });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onStartNewDraft).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain(p03DraftLimitMessage(3));

    // Tapping Sửa nháp resumes that exact draft
    const resumeBtn = tree.root.findByProps({
      testID: `p03-draft-resume-${id(902)}`,
    });
    await act(async () => {
      resumeBtn.props.onPress();
    });
    expect(onResumeDraft).toHaveBeenCalledTimes(1);
    expect(onResumeDraft.mock.calls[0]?.[0]?.document_id).toBe(id(902));
    await act(async () => tree.unmount());
  });

  test('allows starting a new draft from ScanTaskPickerScreen when < 3 drafts are open', async () => {
    mockReadyPickerContext();
    const onSelect = jest.fn();
    const onStartNewDraft = jest.fn();
    let tree!: Renderer.ReactTestRenderer;

    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <ScanTaskPickerScreen
            onSelect={onSelect}
            onStartNewDraft={onStartNewDraft}
            onResumeDraft={() => undefined}
            onHome={() => undefined}
            draftOverviewLoader={async () => ({
              limit: 3,
              total: 2,
              items: sampleDrafts.slice(0, 2),
            })}
          />
        </AppProviders>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    const out = JSON.stringify(tree.toJSON());
    expect(out).toContain('Phiếu nháp đang mở (2/3)');
    expect(out).not.toContain('Đạt giới hạn');

    const inboundBtn = tree.root.findByProps({ testID: 'p03-choice-inbound' });
    await act(async () => {
      inboundBtn.props.onPress();
    });
    expect(onStartNewDraft).toHaveBeenCalledWith('inbound');
    await act(async () => tree.unmount());
  });
});
