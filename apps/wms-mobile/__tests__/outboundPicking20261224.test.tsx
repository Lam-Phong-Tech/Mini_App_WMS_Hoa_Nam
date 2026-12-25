import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { assertNoForbiddenHeaders } from '../src/api/client';
import { approvedWriteFor } from '../src/api/writeGate';
import { AppProviders } from '../src/app/App';
import type { Session } from '../src/auth/session';
import { AppError } from '../src/errors/AppError';
import { OutboundPickingNativeFlow } from '../src/features/outbound/OutboundPickingNativeFlow';
import {
  PICKING_JOURNAL,
  createPickingFlow,
  pickingTotals,
  type PickingState,
} from '../src/features/outbound/outboundPickingFlow';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';
import {
  createPickingService,
  parsePickingDocument,
} from '../src/services/wms/outboundPicking';
import type { P04Admission } from '../src/shift/p04Admission';
import { createMemoryBackend, createStorage } from '../src/storage/storage';

jest.mock('../src/services/wms/useDeploymentTier', () => ({
  useDeploymentTier: () => ({
    allowed: true,
    status: 'ok',
    recheck: jest.fn(),
  }),
}));

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DOC = id(10),
  BASE = '/api/v1/mini-app/outbound-documents',
  WEB = '/api/v1/outbound-documents',
  A = 'HN1|SKU=SKU-A|ITEM=A1|SER=A1',
  A2 = 'HN1|SKU=SKU-A|ITEM=A2|SER=A2';
const session = {
  userId: id(1),
  authSessionId: id(2),
  activeWarehouseId: id(3),
} as Session;
type Request = {
  path: string;
  method?: string;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  query?: Record<string, unknown>;
};
const http = (status: number, code: string) =>
  new AppError({ kind: 'http', status, code, message: code });

/** BE giả theo mã nguồn 37fdb970: hàng rào ca, If-Match, thùng được hết hoặc không. */
function backend() {
  const server = {
    version: 4,
    status: 'DRAFT',
    expired: false,
    lines: [
      { id: id(21), sku: 'SKU-A', planned: 2, scanned: 0 },
      { id: id(22), sku: 'SKU-B', planned: 3, scanned: 0 },
    ],
    matches: [] as { id: string; line: string; code: string; status: string }[],
    carton: { code: 'CTN-000123', sku: 'SKU-B', items: ['B1', 'B2'] },
    applied: new Set<string>(),
    posts: 0,
    labelWarning: false,
    requests: [] as Request[],
    lose: undefined as 'before' | 'after' | undefined,
    fail: undefined as AppError | undefined,
    noNames: false,
    sales: undefined as string | null | undefined,
    createdAt: '2026-12-24T03:00:00Z',
    lineNote: null as string | null,
    shortage: null as string | null,
  };
  const document = () => ({
    id: DOC,
    doc_no: 'PX-20261224-0001',
    status: server.status,
    version: server.version,
    src_warehouse_id: id(3),
    warehouse: { name: 'Kho kiểm thử' },
    recipient_name: 'Đại lý A',
    created_at: server.createdAt,
    shortage_reason: server.shortage,
    can_continue:
      !server.expired && ['DRAFT', 'SCANNING'].includes(server.status),
    draft: { is_expired: server.expired },
    lines: server.lines.map(line => ({
      id: line.id,
      qty_planned: line.planned,
      scanned_qty: line.scanned,
      note: server.lineNote,
      unit_price: '987654',
    })),
  });
  const sales = () =>
    server.sales === undefined
      ? {}
      : {
          sales_invoice: server.sales && {
            id: id(90),
            invoice_no: server.sales,
          },
        };
  /** Danh sách Web (1fad20e2): không có draft/can_continue/warehouse. */
  const webRow = () => {
    const {
      draft: _draft,
      can_continue: _continue,
      warehouse,
      ...rest
    } = document();
    return { ...rest, warehouse_name: warehouse.name, ...sales() };
  };
  const page = (data: unknown[]) => ({
    success: true,
    data,
    meta: { current_page: 1, last_page: 1, total: data.length },
  });
  const planCarton = (code: string) => {
    const { carton } = server;
    if (code !== carton.code) throw http(404, 'CARTON_NOT_FOUND');
    const left = carton.items.filter(
        item =>
          !server.matches.some(m => m.code === item && m.status === 'ACTIVE'),
      ),
      line = server.lines.find(item => item.sku === carton.sku);
    if (!left.length) throw http(409, 'CARTON_ALREADY_MATCHED');
    if (!line) throw http(422, 'WRONG_SKU');
    if (left.length > line.planned - line.scanned)
      throw http(422, 'CARTON_EXCEEDS_REQUIRED');
    return { left, line };
  };
  const summary = (count: number) => ({
    carton_code: server.carton.code,
    sku_code: server.carton.sku,
    sku_name: `Hàng ${server.carton.sku}`,
    item_count: count,
  });
  const match = (line: { id: string; scanned: number }, code: string) => {
    line.scanned += 1;
    server.matches.push({
      id: id(50 + server.matches.length),
      line: line.id,
      code,
      status: 'ACTIVE',
    });
  };
  const ok = (data: unknown) => ({
    status: 200,
    data: { success: true, data },
  });
  const client = {
    async request(options: Request) {
      server.requests.push(options);
      const { path, method = 'GET', headers = {}, body = {}, query } = options;
      if (method === 'GET') {
        if (path === WEB) {
          const keyword = String(query?.keyword ?? '').toLowerCase(),
            hit = ['PX-20261224-0001', 'Đại lý A', server.sales ?? ''].some(
              value => value.toLowerCase().includes(keyword),
            );
          return { status: 200, data: page(hit ? [webRow()] : []) };
        }
        if (path === `${BASE}/${DOC}`) return ok(document());
        if (path === `${WEB}/${DOC}`) {
          if (server.noNames) throw http(500, 'SERVER');
          return ok({
            ...sales(),
            lines: server.lines.map(line => ({
              id: line.id,
              sku_code: line.sku,
              sku_name: `Hàng ${line.sku}`,
            })),
          });
        }
        if (path === `${WEB}/${DOC}/cartons`)
          return ok(summary(planCarton(String(query!.code)).left.length));
        return {
          status: 200,
          data: page(
            server.matches
              .filter(item => item.status === query?.status)
              .map(item => ({
                id: item.id,
                line_id: item.line,
                raw_code: item.code,
                quantity: 1,
                matched_at: '2026-12-24 10:00:00+07',
              })),
          ),
        };
      }
      if (server.fail) {
        const error = server.fail;
        server.fail = undefined;
        throw error;
      }
      const lose = server.lose;
      server.lose = undefined;
      if (lose === 'before')
        throw new AppError({ kind: 'timeout', message: 'timeout' });
      const request = headers['X-Request-ID']!;
      if (path.startsWith(BASE) && server.applied.has(request))
        throw http(409, 'OWNER_RECONCILE_REQUIRED');
      if (headers['If-Match'] !== `"${server.version}"`)
        throw http(412, 'STALE_VERSION');
      if (/\/post-(receipt|issue)$/.test(path)) {
        const short = server.lines.some(line => line.scanned < line.planned);
        if (server.status !== 'SCANNING') throw http(409, 'STATE_CONFLICT');
        if (server.lines.every(line => !line.scanned))
          throw http(422, 'NOTHING_SCANNED');
        if (short && !server.sales) throw http(422, 'FULL_POST_REQUIRED');
        if (short && !body.shortage_reason)
          throw http(422, 'SHORTAGE_REASON_REQUIRED');
        server.version += 1;
        server.status = 'POSTED';
        server.posts += 1;
        if (lose === 'after')
          throw new AppError({ kind: 'timeout', message: 'timeout' });
        return {
          status: 200,
          data: {
            success: true,
            data: {
              document_id: DOC,
              status: 'POSTED',
              version: server.version,
              ...(server.labelWarning ? { packing_label_warning: 'x' } : {}),
            },
          },
        };
      }
      let data: Record<string, unknown>;
      if (path === `${WEB}/${DOC}/cartons`) {
        const { left, line } = planCarton(String(body.code));
        left.forEach(item => match(line, item));
        data = summary(left.length);
      } else {
        let line = server.lines[0]!;
        if (path.endsWith('/unmatch')) {
          const found = server.matches.find(
            item => item.id === body.outbound_item_match_id,
          )!;
          found.status = 'REMOVED';
          line = server.lines.find(item => item.id === found.line)!;
          line.scanned -= 1;
        } else {
          const code = String(body.code_value),
            sku = /SKU=([^|]+)/.exec(code)?.[1];
          if (!sku) throw http(422, 'PHYSICAL_CODE_NOT_FOUND');
          const found = server.lines.find(item => item.sku === sku);
          if (!found) throw http(422, 'WRONG_SKU');
          if (
            server.matches.some(m => m.code === code && m.status === 'ACTIVE')
          )
            throw http(409, 'DUPLICATE_ITEM_IN_DOCUMENT');
          if (found.scanned >= found.planned)
            throw http(422, 'SCAN_EXCEEDS_REQUIRED');
          line = found;
          match(line, code);
        }
        data = {
          line_id: line.id,
          sku_code: line.sku,
          scanned_quantity: line.scanned,
        };
      }
      server.applied.add(request);
      server.version += 1;
      server.status = 'SCANNING';
      if (lose === 'after')
        throw new AppError({ kind: 'timeout', message: 'timeout' });
      return ok({ ...data, document_id: DOC, version: server.version });
    },
  };
  return {
    server,
    client,
    writes: () => server.requests.filter(item => item.method === 'POST'),
  };
}
function setup() {
  const be = backend(),
    storage = createStorage(createMemoryBackend()),
    shift = { id: id(5) },
    current = { session };
  let next = 100;
  const tier = jest.fn(async () => undefined);
  const admission: P04Admission = async (
    _scope,
    _command,
    _version,
    expected,
  ) => {
    if (expected && expected !== shift.id)
      throw new AppError({
        kind: 'blocked_by_gate',
        code: 'P04_ORIGINAL_SHIFT_CHANGED',
        message: 'Ca đã đổi.',
      });
    return { shiftId: shift.id };
  };
  const make = (onChange: (state: PickingState) => void = () => {}) =>
    createPickingFlow({
      onChange,
      service: createPickingService(be.client as never, () => current.session),
      storage,
      getSession: () => current.session,
      admission,
      ensureTier: tier,
      createId: () => id((next += 1)),
      now: () => 0,
    });
  const stored = () =>
    storage.keys().filter(key => key.startsWith(PICKING_JOURNAL));
  return { ...be, tier, storage, stored, make, shift, current };
}
async function picking(f: ReturnType<typeof setup>) {
  const flow = f.make();
  await flow.inspect(DOC);
  flow.startScan();
  return flow;
}

describe('quyền ghi và đọc', () => {
  test('chỉ mở đúng lệnh cần dùng, kèm đúng header; không mở nhóm đường dẫn Web', () => {
    const scan = `${BASE}/${DOC}/scan`,
      unmatch = `${BASE}/${DOC}/unmatch`,
      carton = `${WEB}/${DOC}/cartons`;
    expect(approvedWriteFor('POST', scan)).toBe('outboundDocument.scan');
    expect(approvedWriteFor('POST', unmatch)).toBe('outboundDocument.unmatch');
    expect(approvedWriteFor('POST', carton)).toBe('outboundDocument.carton');
    for (const other of [
      `${WEB}/${DOC}/scan`,
      `${WEB}/${DOC}/post-issue`,
      `${WEB}/${DOC}/cancel`,
      `${BASE}/../roles/scan`,
      BASE,
    ])
      expect(approvedWriteFor('POST', other)).toBeUndefined();
    const match = { 'If-Match': '"1"' };
    expect(() =>
      assertNoForbiddenHeaders(
        { ...match, 'Idempotency-Key': id(1) },
        scan,
        'POST',
      ),
    ).not.toThrow();
    for (const path of [unmatch, carton]) {
      expect(() => assertNoForbiddenHeaders(match, path, 'POST')).not.toThrow();
      expect(() =>
        assertNoForbiddenHeaders({ 'Idempotency-Key': id(1) }, path, 'POST'),
      ).toThrow();
    }
  });

  test('mở được phiếu đang soạn dở; có tên hàng, không giữ đơn giá', async () => {
    const f = setup(),
      flow = f.make();
    f.server.status = 'SCANNING';
    f.server.lines[0]!.scanned = 1;
    await flow.openList({ status: 'SCANNING', keyword: 'Đại lý' });
    expect(f.server.requests[0]!.query).toMatchObject({
      warehouse_id: id(3),
      status: 'SCANNING',
      keyword: 'Đại lý',
    });
    await flow.inspect(DOC);
    expect(flow.snapshot().document!.lines[0]).toMatchObject({
      skuCode: 'SKU-A',
      skuName: 'Hàng SKU-A',
      scanned: 1,
    });
    expect(JSON.stringify(flow.snapshot())).not.toContain('987654');
    flow.startScan();
    expect((await flow.scan(A, 'CAMERA')).accepted).toBe(true);
    await flow.reload();
    // Tên hàng chỉ đọc một lần cho cùng một phiếu.
    expect(
      f.server.requests.filter(item => item.path === `${WEB}/${DOC}`),
    ).toHaveLength(1);
  });

  test('tìm được phiếu theo số chứng từ bán hàng và biết nguồn ngay ở danh sách', async () => {
    const f = setup(),
      flow = f.make();
    f.server.sales = 'BH-0001';
    await flow.openList({ keyword: ' bh-0001 ' });
    expect(f.server.requests[0]).toMatchObject({
      path: WEB,
      query: { warehouse_id: id(3), status: 'DRAFT', keyword: 'bh-0001' },
    });
    expect(flow.snapshot().list!.items[0]).toMatchObject({
      documentNo: 'PX-20261224-0001',
      warehouseName: 'Kho kiểm thử',
      origin: { salesInvoiceNo: 'BH-0001' },
      expired: false,
    });
    await flow.openList({ keyword: 'BH-9999' });
    expect(flow.snapshot().list!.items).toHaveLength(0);
  });

  test.each([
    ['nhập tay quá 7 ngày', null, 'DRAFT', 7 * 24 * 3600 + 60, true],
    ['nhập tay chưa đủ 7 ngày', null, 'DRAFT', 7 * 24 * 3600 - 60, false],
    ['từ chứng từ bán hàng', 'BH-0001', 'DRAFT', 30 * 24 * 3600, false],
    ['đã có mã', null, 'SCANNING', 30 * 24 * 3600, false],
    ['chưa rõ nguồn', undefined, 'DRAFT', 30 * 24 * 3600, false],
  ])(
    'hạn 7 ngày ở danh sách: %s',
    async (_name, sales, status, age, expired) => {
      const f = setup(),
        flow = f.make();
      f.server.sales = sales;
      f.server.status = status;
      f.server.createdAt = new Date(Date.now() - age * 1000).toISOString();
      await flow.openList();
      expect(flow.snapshot().list!.items[0]!.expired).toBe(expired);
    },
  );

  test.each([
    [
      '{"detail":"12 Lê Lợi","ward_code":1,"ward":"Phường Hà Nam","province_code":37,"province":"Tỉnh Ninh Bình"}',
      '12 Lê Lợi, Phường Hà Nam, Tỉnh Ninh Bình',
    ],
    ['Số 5, Hà Nội', 'Số 5, Hà Nội'],
    ['{hỏng', '{hỏng'],
    ['{}', null],
    [null, null],
  ])('địa chỉ %s hiện thành câu đọc được', (raw, shown) => {
    const document = {
      id: DOC,
      status: 'DRAFT',
      version: 1,
      src_warehouse_id: id(3),
      recipient_address: raw,
      lines: [],
    };
    expect(parsePickingDocument(document, BASE).address).toBe(shown);
  });

  test('không đọc được tên hàng thì vẫn soạn được', async () => {
    const f = setup();
    f.server.noNames = true;
    const flow = await picking(f);
    expect(flow.snapshot().document!.lines[0]!.skuName).toBeNull();
    expect((await flow.scan(A, 'CAMERA')).accepted).toBe(true);
  });

  test('phiếu quá hạn không nhận quét', async () => {
    const f = setup();
    f.server.expired = true;
    const flow = await picking(f);
    expect(flow.snapshot().step).toBe('detail');
    expect((await flow.scan(A, 'CAMERA')).accepted).toBe(false);
    expect(f.writes()).toHaveLength(0);
  });
});

describe('quét từng mã', () => {
  test('mỗi mã được lưu vào phiếu ngay, có nhật ký trước khi gửi', async () => {
    const f = setup(),
      flow = await picking(f),
      original = f.client.request.bind(f.client);
    let stored = '';
    f.client.request = async options => {
      if (options.method === 'POST')
        stored = f
          .stored()
          .map(key => f.storage.getString(key))
          .join();
      return original(options);
    };
    await flow.scan(A, 'CAMERA');
    await flow.scan(A2, 'MANUAL');
    const [first, second] = f.writes();
    expect(stored).toContain(second!.headers!['Idempotency-Key']);
    expect(first!.headers!['If-Match']).toBe('"4"');
    expect(second!.headers!['If-Match']).toBe('"5"');
    expect(first!.body).toEqual({
      code_value: A,
      quantity: 1,
      scan_source: 'CAMERA',
    });
    expect(pickingTotals(flow.snapshot().document!)).toEqual({
      required: 5,
      scanned: 2,
      remaining: 3,
      complete: false,
    });
    expect(f.stored()).toHaveLength(0);
  });

  test('mã trùng vào ô Trùng; mọi loại mã sai vào ô Lỗi', async () => {
    const f = setup(),
      flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    expect((await flow.scan(A, 'CAMERA')).message).toContain(
      'đã có trong phiếu',
    );
    for (const code of ['HN1|SKU=LA|ITEM=1', 'KHONG-CO'])
      expect((await flow.scan(code, 'CAMERA')).accepted).toBe(false);
    for (const code of [
      'ITEM_NOT_AVAILABLE',
      'ITEM_ALREADY_MATCHED',
      'ITEM_WAREHOUSE_MISMATCH',
      'INSUFFICIENT_STOCK',
    ]) {
      f.server.fail = http(422, code);
      const outcome = await flow.scan(A2, 'CAMERA');
      expect(outcome).toMatchObject({ accepted: false });
      expect(outcome.message).not.toBe(code);
    }
    expect(flow.snapshot().attempts.map(item => item.kind)).toEqual([
      'valid',
      'duplicate',
      ...Array(6).fill('invalid'),
    ]);
    expect(flow.snapshot().journal).toBeUndefined();
  });

  test('lỗi của phiếu là thông báo, không tính vào ô Lỗi', async () => {
    const f = setup(),
      flow = await picking(f);
    f.server.fail = http(409, 'STATE_CONFLICT');
    expect(await flow.scan(A, 'CAMERA')).toEqual({
      accepted: false,
      requiresInput: true,
    });
    expect(flow.snapshot().notice).toContain('không còn nhận quét');
    expect(flow.snapshot().attempts).toHaveLength(0);
  });

  test('phiếu đổi ở nơi khác: tải lại, không tự quét lại', async () => {
    const f = setup(),
      flow = await picking(f);
    f.server.version = 9;
    await flow.scan(A, 'CAMERA');
    expect(f.writes()).toHaveLength(1);
    expect(flow.snapshot().document!.version).toBe(9);
    expect(flow.snapshot().notice).toContain('hãy quét lại');
  });

  test('hai mã cùng lúc: chỉ gửi một lệnh', async () => {
    const f = setup(),
      flow = await picking(f);
    await Promise.all([flow.scan(A, 'CAMERA'), flow.scan(A2, 'CAMERA')]);
    expect(f.writes()).toHaveLength(1);
  });
});

describe('mã thùng', () => {
  test('hỏi trước, đồng ý mới đưa cả thùng vào phiếu', async () => {
    const f = setup(),
      flow = await picking(f);
    expect(await flow.scan('CTN-000123', 'SCANNER')).toEqual({
      accepted: false,
      requiresInput: true,
    });
    expect(flow.snapshot().carton).toMatchObject({ itemCount: 2 });
    expect(f.server.matches).toHaveLength(0);
    expect(await flow.confirmCarton()).toBe(true);
    const write = f.writes().at(-1)!;
    expect(write.path).toBe(`${WEB}/${DOC}/cartons`);
    expect(write.body).toEqual({ code: 'CTN-000123', scan_source: 'HARDWARE' });
    expect(flow.snapshot().document!.lines[1]!.scanned).toBe(2);
    expect(flow.snapshot().document!.version).toBe(5);
    expect(flow.snapshot().carton).toBeUndefined();
    expect((await flow.scan('CTN-000123', 'CAMERA')).message).toContain(
      'đã có trong phiếu',
    );
    expect(flow.snapshot().attempts.map(item => item.kind)).toEqual([
      'valid',
      'duplicate',
    ]);
  });

  test('bỏ qua thì không gửi gì; thùng quá số cần thì báo quét từng cái', async () => {
    const f = setup(),
      flow = await picking(f);
    await flow.scan('CTN-000123', 'CAMERA');
    flow.dismissCarton();
    expect(await flow.confirmCarton()).toBe(false);
    f.server.lines[1]!.planned = 1;
    expect((await flow.scan('CTN-000123', 'CAMERA')).message).toContain(
      'quét từng sản phẩm',
    );
    expect(f.writes().every(item => item.path.endsWith('/scan'))).toBe(true);
    expect(f.server.matches).toHaveLength(0);
  });

  test.each([
    ['after', 'đã được đưa vào phiếu', 2],
    ['before', 'chưa được đưa vào phiếu', 0],
  ] as const)(
    'mất phản hồi (%s): chỉ đọc để đối chiếu, không gửi lại',
    async (lose, notice, scanned) => {
      const f = setup(),
        flow = await picking(f);
      await flow.scan('CTN-000123', 'CAMERA');
      f.server.lose = lose;
      expect(await flow.confirmCarton()).toBe(false);
      expect(flow.snapshot().journal?.pending.command).toBe('CARTON');
      const sent = f.writes().length;
      expect(await flow.resolvePending()).toBe(true);
      expect(f.writes()).toHaveLength(sent);
      expect(flow.snapshot().notice).toContain(notice);
      expect(flow.snapshot().document!.lines[1]!.scanned).toBe(scanned);
      expect(f.stored()).toHaveLength(0);
    },
  );
});

describe('chưa rõ kết quả', () => {
  test.each(['after', 'before'] as const)(
    'mất phản hồi (%s): khóa phiếu, gửi lại y hệt, chỉ cộng một lần',
    async lose => {
      const f = setup(),
        flow = await picking(f);
      f.server.lose = lose;
      await flow.scan(A, 'CAMERA');
      expect((await flow.scan(A2, 'CAMERA')).accepted).toBe(false);
      expect(f.writes()).toHaveLength(1);
      expect(await flow.resolvePending()).toBe(true);
      const [first, second] = f.writes();
      expect(second).toEqual(first);
      expect(flow.snapshot().document!.lines[0]!.scanned).toBe(1);
      expect(flow.snapshot().notice).toContain('đã được ghi nhận');
      expect(f.stored()).toHaveLength(0);
    },
  );

  test.each([401, 403, 429])(
    'gửi lại gặp %s thì vẫn giữ lệnh chưa rõ',
    async status => {
      const f = setup(),
        flow = await picking(f);
      f.server.lose = 'after';
      await flow.scan(A, 'CAMERA');
      f.server.fail = new AppError({ kind: 'http', status, message: 'x' });
      expect(await flow.resolvePending()).toBe(false);
      expect(flow.snapshot().journal).toBeDefined();
      expect(f.stored()).toHaveLength(1);
    },
  );

  test('mở lại app vẫn thấy lệnh chờ; ca đã đổi thì không gửi lại', async () => {
    const f = setup(),
      flow = await picking(f);
    f.server.lose = 'after';
    await flow.scan(A, 'CAMERA');
    flow.dispose();
    const reopened = f.make();
    await reopened.openList();
    expect(reopened.snapshot().unresolved).toHaveLength(1);
    await reopened.inspect(DOC);
    reopened.startScan();
    expect(reopened.snapshot().step).toBe('detail');
    f.shift.id = id(6);
    expect(await reopened.resolvePending()).toBe(false);
    expect(reopened.snapshot().journalForeign).toBe(true);
    expect(await reopened.releaseForeign()).toBe(true);
    expect(f.writes()).toHaveLength(1);
    expect(reopened.snapshot().entries!.items[0]!.code).toBe(A);
    expect(f.stored()).toHaveLength(0);
  });

  test('phiên đăng nhập khác: lệnh cũ không được gửi lại', async () => {
    const f = setup(),
      flow = await picking(f);
    f.server.lose = 'after';
    await flow.scan(A, 'CAMERA');
    f.current.session = { ...session, authSessionId: id(7) } as Session;
    const next = f.make();
    await next.inspect(DOC);
    expect(next.snapshot().journalForeign).toBe(true);
    expect(await next.resolvePending()).toBe(false);
    expect(f.writes()).toHaveLength(1);
  });
});

describe('gỡ mã', () => {
  test('gỡ đúng một mã, số đã soạn giảm', async () => {
    const f = setup(),
      flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    await flow.scan(A2, 'CAMERA');
    await flow.loadEntries();
    expect(await flow.unmatch(flow.snapshot().entries!.items[0]!)).toBe(true);
    expect(f.writes().at(-1)).toMatchObject({
      path: `${BASE}/${DOC}/unmatch`,
      headers: { 'If-Match': '"6"' },
    });
    expect(flow.snapshot().entries!.items.map(item => item.code)).toEqual([A2]);
    expect(flow.snapshot().document!.lines[0]!.scanned).toBe(1);
  });

  test('nhãn đã chốt: báo rõ, mã vẫn còn', async () => {
    const f = setup(),
      flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    await flow.loadEntries();
    f.server.fail = http(409, 'PACKING_LABEL_ALREADY_CREATED');
    await flow.unmatch(flow.snapshot().entries!.items[0]!);
    expect(flow.snapshot().notice).toContain('Nhãn đóng gói');
    expect(flow.snapshot().entries!.items).toHaveLength(1);
  });

  test.each([
    ['after', 'Đã gỡ', 0],
    ['before', 'chưa được gỡ', 1],
  ] as const)(
    'mất phản hồi (%s): chỉ đọc để đối chiếu',
    async (lose, notice, left) => {
      const f = setup(),
        flow = await picking(f);
      await flow.scan(A, 'CAMERA');
      await flow.loadEntries();
      f.server.lose = lose;
      await flow.unmatch(flow.snapshot().entries!.items[0]!);
      expect(await flow.resolvePending()).toBe(true);
      expect(f.writes()).toHaveLength(2);
      expect(flow.snapshot().notice).toContain(notice);
      expect(flow.snapshot().document!.lines[0]!.scanned).toBe(left);
    },
  );
});

/** BE 1fad20e2: SalesIssueService + API-XUAT-KHO.md ngày 25/12/2026. */
describe('phiếu từ chứng từ bán hàng và phiếu bị đóng khi đang soạn', () => {
  test.each([
    ['BH-0001', { salesInvoiceNo: 'BH-0001' }],
    [null, { salesInvoiceNo: null }],
    [undefined, undefined],
  ])('nguồn %s không bị đoán', async (sales, origin) => {
    const f = setup(),
      flow = f.make();
    f.server.sales = sales;
    await flow.inspect(DOC);
    expect(flow.snapshot().document?.origin).toEqual(origin);
    await flow.reload();
    expect(flow.snapshot().document?.origin).toEqual(origin);
  });

  test.each([
    [
      'POSTED',
      'Khách nhận trước',
      'ghi sổ xuất thiếu. Lý do: Khách nhận trước',
    ],
    ['POSTED', null, 'ghi sổ xuất kho'],
    ['CANCELLED', null, 'Phiếu đã bị hủy'],
  ])(
    'đang quét thì phiếu thành %s: không bảo quét lại',
    async (status, why, said) => {
      const f = setup(),
        flow = await picking(f);
      await flow.scan(A, 'CAMERA');
      Object.assign(f.server, { status, shortage: why });
      f.server.version += 1;
      await flow.scan(A2, 'CAMERA');
      const state = flow.snapshot();
      expect(state.step).toBe('detail');
      expect(state.notice).toContain(said);
      expect(state.notice).toContain(`Mã ${A2} chưa được cộng`);
      expect(state.notice).not.toContain('quét lại');
      expect(state.journal).toBeUndefined();
      flow.startScan();
      expect(flow.snapshot().step).toBe('detail');
    },
  );

  test.each([true, false])(
    'gỡ mã chưa rõ rồi phiếu ghi sổ thiếu (đã ghi sổ: %s)',
    async posted => {
      const f = setup(),
        flow = await picking(f);
      await flow.scan(A, 'CAMERA');
      await flow.loadEntries();
      f.server.lose = 'after';
      await flow.unmatch(flow.snapshot().entries!.items[0]!);
      expect(f.stored()).toHaveLength(1);
      // BE bỏ dòng không còn mã nào, kéo theo lượt đã gỡ.
      f.server.matches = [];
      if (posted) f.server.status = 'POSTED';
      expect(await flow.resolvePending()).toBe(posted);
      expect(f.stored()).toHaveLength(posted ? 0 : 1);
      expect(flow.snapshot().notice).toContain(
        posted ? 'Đã gỡ' : 'Chưa tìm thấy mã',
      );
    },
  );

  test('quét chưa rõ rồi phiếu bị hủy: kết thúc rõ, không bảo quét lại', async () => {
    const f = setup(),
      flow = await picking(f);
    f.server.lose = 'before';
    await flow.scan(A, 'CAMERA');
    f.server.status = 'CANCELLED';
    f.server.version += 1;
    expect(await flow.resolvePending()).toBe(true);
    const state = flow.snapshot();
    expect(state.step).toBe('detail');
    expect(state.notice).toContain('chưa được cộng');
    expect(state.notice).toContain('Phiếu đã bị hủy');
    expect(state.notice).not.toContain('quét lại');
    expect(f.stored()).toHaveLength(0);
  });

  test('gỡ mã khi phiếu vừa ghi sổ: báo mã chưa gỡ và lý do', async () => {
    const f = setup(),
      flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    await flow.loadEntries();
    f.server.status = 'POSTED';
    f.server.version += 1;
    await flow.unmatch(flow.snapshot().entries!.items[0]!);
    expect(flow.snapshot().notice).toBe(
      'Mã chưa được gỡ. Phiếu đã được ghi sổ xuất kho nên không nhận thêm mã.',
    );
  });
});

describe('xác nhận xuất kho', () => {
  const posts = (f: ReturnType<typeof setup>) =>
    f.writes().filter(item => item.path.endsWith('/post-issue'));
  async function full(f: ReturnType<typeof setup>) {
    f.server.lines = [f.server.lines[0]!];
    f.server.sales = 'BH-0001';
    const flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    await flow.scan(A2, 'CAMERA');
    flow.check();
    return flow;
  }

  test('đủ: gửi đúng một lệnh, đúng phiên bản, body rỗng', async () => {
    const f = setup(),
      flow = await full(f);
    expect(await flow.post()).toBe(true);
    expect(posts(f)).toHaveLength(1);
    const [sent] = posts(f);
    expect(sent!.path).toBe(`${BASE}/${DOC}/post-issue`);
    expect(sent!.body).toEqual({});
    expect(sent!.headers!['If-Match']).toBe('"6"');
    expect(sent!.headers!['Idempotency-Key']).not.toBe(
      sent!.headers!['X-Request-ID'],
    );
    const state = flow.snapshot();
    expect(state.step).toBe('done');
    expect(state.document).toMatchObject({ status: 'POSTED', version: 7 });
    expect(state.journal).toBeUndefined();
    expect(await flow.post()).toBe(false);
    expect(posts(f)).toHaveLength(1);
  });

  test('thiếu: phải có lý do, và lý do được gửi đi', async () => {
    const f = setup();
    f.server.sales = 'BH-0001';
    const flow = await picking(f);
    expect(await flow.post('x')).toBe(false);
    expect(flow.snapshot().notice).toContain('chưa có mã nào');
    await flow.scan(A, 'CAMERA');
    expect(await flow.post('  ')).toBe(false);
    expect(posts(f)).toHaveLength(0);
    expect(await flow.post(' Hết hàng ')).toBe(true);
    expect(posts(f)[0]!.body).toEqual({ shortage_reason: 'Hết hàng' });
  });

  test('bấm hai lần liền chỉ gửi một lệnh', async () => {
    const f = setup(),
      flow = await full(f);
    const both = await Promise.all([flow.post(), flow.post()]);
    expect(both).toEqual([true, false]);
    expect(posts(f)).toHaveLength(1);
  });

  test.each([
    ['after', 'done', 1],
    ['before', 'check', 0],
  ] as const)(
    'mất phản hồi (%s): mở lại app vẫn chỉ đọc phiếu, không gửi lại',
    async (lose, step, count) => {
      const f = setup(),
        flow = await full(f);
      f.server.lose = lose;
      expect(await flow.post()).toBe(false);
      expect(flow.snapshot().journal?.pending.command).toBe('POST');
      expect(await flow.post()).toBe(false);
      f.shift.id = id(6);
      const again = f.make();
      await again.inspect(DOC);
      expect(again.snapshot().journal?.pending.outcome).toBe('UNKNOWN');
      expect(await again.resolvePending()).toBe(true);
      expect(posts(f)).toHaveLength(1);
      expect(f.server.posts).toBe(count);
      expect(again.snapshot().step).toBe(step);
      expect(again.snapshot().journal).toBeUndefined();
    },
  );

  test('sai phiên bản: tải lại, không ghi; ghi lại dùng phiên bản mới', async () => {
    const f = setup(),
      flow = await full(f);
    f.server.version += 1;
    expect(await flow.post()).toBe(false);
    expect(f.server.posts).toBe(0);
    expect(flow.snapshot().notice).toContain('vừa thay đổi');
    expect(await flow.post()).toBe(true);
    expect(f.server.posts).toBe(1);
  });

  test('người khác đã ghi trước: báo đã xong, không ghi lần hai', async () => {
    const f = setup(),
      flow = await full(f);
    f.server.status = 'POSTED';
    f.server.version += 1;
    expect(await flow.post()).toBe(true);
    expect(flow.snapshot().step).toBe('done');
    expect(flow.snapshot().notice).toContain('trước đó');
    expect(f.server.posts).toBe(0);
  });

  test('thiếu quyền hoặc sai môi trường: giữ nguyên phiếu', async () => {
    const f = setup(),
      flow = await full(f);
    f.server.fail = http403();
    expect(await flow.post()).toBe(false);
    expect(flow.snapshot().notice).toContain('chưa có quyền');
    expect(flow.snapshot().journal).toBeUndefined();
    f.tier.mockRejectedValueOnce(
      new AppError({ kind: 'wrong_environment', message: 'Sai môi trường' }),
    );
    const sent = posts(f).length;
    expect(await flow.post()).toBe(false);
    expect(flow.snapshot().notice).toContain('Sai môi trường');
    expect(posts(f)).toHaveLength(sent);
  });

  test('phiếu không từ bán hàng: thiếu thì không gửi, dù có lý do', async () => {
    const f = setup();
    f.server.sales = null;
    const flow = await picking(f);
    await flow.scan(A, 'CAMERA');
    expect(await flow.post('Hết hàng')).toBe(false);
    expect(posts(f)).toHaveLength(0);
    expect(flow.snapshot().notice).toContain('soạn đủ mọi dòng');
  });

  test('nhãn lỗi: vẫn là đã xuất, không bảo gửi lại', async () => {
    const f = setup();
    f.server.labelWarning = true;
    const flow = await full(f);
    expect(await flow.post()).toBe(true);
    expect(flow.snapshot().step).toBe('done');
    expect(flow.snapshot().notice).toContain('không cần xác nhận lại');
  });
});
const http403 = () =>
  new AppError({
    kind: 'http',
    status: 403,
    code: 'PERMISSION_DENIED',
    message: 'x',
  });

describe('màn hình (dùng màn quét thật)', () => {
  const press = async (tree: Renderer.ReactTestRenderer, label: string) => {
    const target = tree.root.findAll(
      node =>
        (node.props.accessibilityLabel === label ||
          node.props.label === label) &&
        typeof node.props.onPress === 'function' &&
        !node.props.disabled,
    )[0];
    if (!target) throw new Error(`Không có nút ${label}`);
    await act(async () => {
      target.props.onPress();
    });
  };
  const mount = async (f: ReturnType<typeof setup>) => {
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <OutboundPickingNativeFlow onExit={jest.fn()} createFlow={f.make} />
        </AppProviders>,
      );
    });
    return tree;
  };
  const text = (tree: Renderer.ReactTestRenderer) =>
    JSON.stringify(tree.toJSON());
  const scan = (tree: Renderer.ReactTestRenderer, code: string) =>
    act(async () => {
      await tree.root
        .findByType(BusinessScanScreen)
        .props.onScan(code, 'CAMERA');
    });

  test.each([
    ['BH-0001', 'xác nhận xuất thiếu kèm lý do'],
    [undefined, 'Chưa đọc được nguồn của phiếu'],
  ])('nguồn %s: nói đúng luật xuất thiếu', async (sales, rule) => {
    const f = setup();
    f.server.sales = sales;
    f.server.lineNote = 'Có 1 hàng tặng';
    const tree = await mount(f);
    expect(text(tree).includes('Chứng từ bán hàng: BH-0001')).toBe(!!sales);
    await press(tree, 'Xem phiếu PX-20261224-0001');
    expect(text(tree)).toContain('Có 1 hàng tặng');
    expect(text(tree).includes('BH-0001')).toBe(!!sales);
    await press(tree, 'Bắt đầu soạn');
    await scan(tree, A);
    await press(tree, 'Kiểm tra phiếu');
    expect(text(tree)).toContain(rule);
    expect(text(tree)).not.toContain('khi mọi dòng hàng đã đủ');
    await act(async () => tree.unmount());
  });

  test('danh sách → phiếu → quét theo dòng → kiểm tra; thiếu thì khóa nút xác nhận xuất', async () => {
    const f = setup();
    f.server.sales = null;
    const tree = await mount(f);
    expect(text(tree)).toContain('hạn sau 7 ngày');
    await press(tree, 'Xem phiếu PX-20261224-0001');
    expect(text(tree)).toContain('Đại lý A');
    await press(tree, 'Bắt đầu soạn');
    await scan(tree, A);
    expect(text(tree)).toContain('Hàng SKU-A');
    expect(text(tree)).toContain('"1/2"');
    expect(text(tree)).toContain('"0/3"');
    expect(text(tree)).toContain('Đã soạn 1/5');
    expect(text(tree)).toContain('được lưu ngay vào phiếu; còn 4 sản phẩm');
    expect(text(tree)).not.toContain('để gửi');
    await press(tree, 'Kiểm tra phiếu');
    expect(text(tree)).toContain(
      'chỉ xác nhận xuất được khi mọi dòng hàng đã đủ',
    );
    expect(text(tree)).not.toContain('987654');
    await expect(press(tree, 'Xác nhận xuất kho')).rejects.toThrow(
      'Không có nút',
    );
    await press(tree, 'Kết thúc soạn');
    expect(f.writes().map(item => item.path)).toEqual([`${BASE}/${DOC}/scan`]);
    await act(async () => tree.unmount());
  });

  test('soạn đủ → hỏi lại → xác nhận xuất → màn đã xuất kho', async () => {
    const f = setup();
    f.server.lines = [f.server.lines[0]!];
    const tree = await mount(f);
    await press(tree, 'Xem phiếu PX-20261224-0001');
    await press(tree, 'Bắt đầu soạn');
    await scan(tree, A);
    await scan(tree, A2);
    await press(tree, 'Kiểm tra phiếu');
    await press(tree, 'Xác nhận xuất kho');
    expect(text(tree)).toContain('Tồn kho sẽ giảm ngay');
    await press(tree, 'Chưa');
    expect(f.server.posts).toBe(0);
    await press(tree, 'Xác nhận xuất kho');
    const confirm = tree.root
      .findAll(
        node =>
          node.props.label === 'Xác nhận xuất kho' &&
          typeof node.props.onPress === 'function',
      )
      .pop()!;
    await act(async () => confirm.props.onPress());
    expect(f.server.posts).toBe(1);
    expect(text(tree)).toContain('2 sản phẩm đã trừ khỏi tồn kho');
    await press(tree, 'Về danh sách phiếu');
    await act(async () => tree.unmount());
  });

  test('mã thùng hiện hộp hỏi và cộng cả thùng', async () => {
    const f = setup(),
      tree = await mount(f);
    await press(tree, 'Xem phiếu PX-20261224-0001');
    await press(tree, 'Bắt đầu soạn');
    await scan(tree, 'CTN-000123');
    expect(text(tree)).toContain('Thùng CTN-000123: 2 sản phẩm Hàng SKU-B');
    await press(tree, 'Đưa cả thùng');
    expect(text(tree)).toContain('"2/3"');
    await act(async () => tree.unmount());
  });

  test('chưa rõ kết quả: dừng camera, kiểm tra lại rồi quét tiếp được', async () => {
    const f = setup(),
      tree = await mount(f);
    await press(tree, 'Xem phiếu PX-20261224-0001');
    await press(tree, 'Bắt đầu soạn');
    f.server.lose = 'after';
    await scan(tree, A);
    const paused = () =>
      tree.root.findByType(BusinessScanScreen).props.scanPaused;
    expect(paused()).toBe(true);
    await press(tree, 'Kiểm tra lại');
    await press(tree, 'Đã hiểu');
    expect(paused()).toBe(false);
    expect(f.server.lines[0]!.scanned).toBe(1);
    await act(async () => tree.unmount());
  });
});
