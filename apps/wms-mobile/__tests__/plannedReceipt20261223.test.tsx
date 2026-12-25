import React from 'react';
import { entryTimestamp } from '../src/services/wms/plannedReceipt';
import { parseDocumentTimestamp } from '../src/services/wms/documentTimestamps';
import Renderer, { act } from 'react-test-renderer';
import { assertNoForbiddenHeaders } from '../src/api/client';
import { approvedWriteFor } from '../src/api/writeGate';
import { AppProviders } from '../src/app/App';
import type { Session } from '../src/auth/session';
import { AppError } from '../src/errors/AppError';
import { InboundEntryFlow } from '../src/features/inbound/InboundEntryFlow';
import { P04Action } from '../src/features/inbound/P04Frame';
import { PlannedReceiptNativeFlow } from '../src/features/inbound/PlannedReceiptNativeFlow';
import {
  PLANNED_RECEIPT_JOURNAL,
  createPlannedReceiptFlow,
  plannedTotals,
  type PlannedReceiptState,
} from '../src/features/inbound/plannedReceiptFlow';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';
import { createPlannedReceiptService } from '../src/services/wms/plannedReceipt';
import type { P04Admission } from '../src/shift/p04Admission';
import type { KeyValueStorage } from '../src/storage/storage';

jest.mock('../src/features/inbound/P04NativeFlow', () => ({
  P04NativeFlow: () => null,
}));
jest.mock('../src/features/scan/BusinessScanScreen', () => ({
  BusinessScanScreen: (props: {
    p04Context?: { receipt?: { notices?: unknown } };
  }) => props.p04Context?.receipt?.notices ?? null,
}));

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DOC = id(10),
  BASE = '/api/v1/mini-app/inbound-documents';
const session = {
  userId: id(1),
  authSessionId: id(2),
  activeWarehouseId: id(3),
} as Session;

function memory(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getObject: (key: string) =>
      data.has(key) ? JSON.parse(data.get(key)!) : undefined,
    setObject: (key: string, value: unknown) => {
      data.set(key, JSON.stringify(value));
    },
    getString: (key: string) => data.get(key),
    setString: (key: string, value: string) => {
      data.set(key, value);
    },
    has: (key: string) => data.has(key),
    contains: (key: string) => data.has(key),
    remove: (key: string) => {
      data.delete(key);
    },
    delete: (key: string) => {
      data.delete(key);
    },
    getAllKeys: () => [...data.keys()],
    keys: () => [...data.keys()],
  } as unknown as KeyValueStorage & { data: Map<string, string> };
}
type Request = {
  path: string;
  method?: string;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  query?: Record<string, unknown>;
};
/** BE giả theo mã nguồn 37fdb970: hàng rào ca, If-Match, số trên dòng. */
function backend() {
  const server = {
    version: 4,
    status: 'DRAFT',
    lines: [
      { id: id(21), sku: 'SKU-A', planned: 2, scanned: 0 },
      { id: id(22), sku: 'SKU-B', planned: 5, scanned: 0 },
    ],
    entries: [] as {
      id: string;
      line: string;
      code: string;
      quantity: number;
      status: string;
    }[],
    applied: new Set<string>(),
    posts: 0,
    requests: [] as Request[],
    /** Mất phản hồi: trước khi BE xử lý, hoặc sau khi BE đã ghi. */
    lose: undefined as 'before' | 'after' | undefined,
    fail: undefined as AppError | undefined,
  };
  const http = (status: number, code: string) =>
    new AppError({ kind: 'http', status, code, message: code });
  const document = () => ({
    id: DOC,
    doc_no: 'NK-20261223-0001',
    status: server.status,
    version: server.version,
    line_mode: 'PLANNED',
    dst_warehouse_id: id(3),
    warehouse: { name: 'Kho kiểm thử' },
    created_at: '2026-12-23T03:00:00Z',
    can_continue: ['DRAFT', 'SCANNING'].includes(server.status),
    draft: { is_expired: false },
    lines: server.lines.map((line, index) => ({
      id: line.id,
      line_no: index + 1,
      product_id: id(30 + index),
      product_code: line.sku,
      product_name: `Hàng ${line.sku}`,
      qty_document: `${line.planned}.0000`,
      qty_planned: line.planned,
      scanned_qty: line.scanned,
      unit_price: '987654',
      debit_account: '1561',
    })),
  });
  const page = (data: unknown[]) => ({
    success: true,
    data,
    meta: { current_page: 1, last_page: 1, total: data.length, per_page: 20 },
  });
  const client = {
    async request(options: Request) {
      server.requests.push(options);
      const { path, method = 'GET', headers = {}, body = {}, query } = options;
      if (method === 'GET') {
        if (path === BASE)
          return {
            status: 200,
            data: page([
              document(),
              { ...document(), id: id(11), line_mode: 'SCAN_DRIVEN' },
            ]),
          };
        if (path === `${BASE}/${DOC}`)
          return { status: 200, data: { success: true, data: document() } };
        return {
          status: 200,
          data: page(
            server.entries
              .filter(entry => entry.status === query?.status)
              .map(entry => ({
                id: entry.id,
                line_id: entry.line,
                raw_code: entry.code,
                quantity: entry.quantity,
                status: entry.status,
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
      if (server.applied.has(request))
        throw http(409, 'OWNER_RECONCILE_REQUIRED');
      if (headers['If-Match'] !== `"${server.version}"`)
        throw http(412, 'STALE_VERSION');
      if (/\/post-(receipt|issue)$/.test(path)) {
        const short = server.lines.some(line => line.scanned < line.planned);
        if (server.status !== 'SCANNING') throw http(409, 'STATE_CONFLICT');
        if (server.lines.every(line => !line.scanned))
          throw http(422, 'NOTHING_SCANNED');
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
            },
          },
        };
      }
      let line = server.lines[0]!;
      if (path.endsWith('/unscan')) {
        const entry = server.entries.find(
          item => item.id === body.inbound_scan_entry_id,
        )!;
        entry.status = 'REMOVED';
        line = server.lines.find(item => item.id === entry.line)!;
        line.scanned -= entry.quantity;
      } else {
        const code = String(body.code_value),
          quantity = Number(body.quantity),
          found = server.lines.find(item => code.includes(item.sku));
        if (code.includes('KHONG-CO')) throw http(422, 'SKU_NOT_FOUND');
        if (!found) throw http(422, 'WRONG_SKU');
        line = found;
        if (line.scanned + quantity > line.planned)
          throw http(422, 'SCAN_EXCEEDS_REQUIRED');
        line.scanned += quantity;
        server.entries.push({
          id: id(50 + server.entries.length),
          line: line.id,
          code,
          quantity,
          status: 'ACTIVE',
        });
      }
      server.applied.add(request);
      server.version += 1;
      server.status = 'SCANNING';
      if (lose === 'after')
        throw new AppError({ kind: 'timeout', message: 'timeout' });
      return {
        status: 200,
        data: {
          success: true,
          data: {
            document_id: DOC,
            line_id: line.id,
            sku_code: line.sku,
            scanned_quantity: line.scanned,
            version: server.version,
          },
        },
      };
    },
  };
  const writes = () => server.requests.filter(item => item.method === 'POST');
  return { server, client, writes };
}
function setup(
  storage = memory(),
  be = backend(),
  shift = { id: id(5) },
  current = { session },
) {
  let next = 100;
  const admission: P04Admission = jest.fn(
    async (_scope, _command, _version, expected) => {
      if (expected && expected !== shift.id)
        throw new AppError({
          kind: 'blocked_by_gate',
          code: 'P04_ORIGINAL_SHIFT_CHANGED',
          message: 'Ca đã đổi.',
        });
      return { shiftId: shift.id };
    },
  );
  const getSession = () => current.session;
  const tier = jest.fn(async () => undefined);
  const make = (onChange: (state: PlannedReceiptState) => void = () => {}) =>
    createPlannedReceiptFlow({
      onChange,
      service: createPlannedReceiptService(be.client as never, getSession),
      storage,
      getSession,
      admission,
      ensureTier: tier,
      createId: () => id((next += 1)),
      now: () => 0,
    });
  return { ...be, tier, storage, admission, make, shift, current };
}
async function scanning(f: ReturnType<typeof setup>) {
  const flow = f.make();
  await flow.inspect(DOC);
  flow.startScan();
  return flow;
}

describe('quyền ghi và đọc', () => {
  test('chỉ mở scan/unscan đúng đường dẫn, kèm đúng header', () => {
    const scan = `${BASE}/${DOC}/scan`,
      unscan = `${BASE}/${DOC}/unscan`;
    expect(approvedWriteFor('POST', scan)).toBe('inboundDocument.scan');
    expect(approvedWriteFor('POST', unscan)).toBe('inboundDocument.unscan');
    for (const other of [`${BASE}/../roles/scan`, `${BASE}/scan`, BASE])
      expect(approvedWriteFor('POST', other)).toBeUndefined();
    expect(approvedWriteFor('PATCH', scan)).toBeUndefined();
    expect(() =>
      assertNoForbiddenHeaders(
        { 'Idempotency-Key': id(1), 'If-Match': '"1"' },
        scan,
        'POST',
      ),
    ).not.toThrow();
    expect(() =>
      assertNoForbiddenHeaders({ 'If-Match': '"1"' }, unscan, 'POST'),
    ).not.toThrow();
    expect(() =>
      assertNoForbiddenHeaders({ 'Idempotency-Key': id(1) }, unscan, 'POST'),
    ).toThrow();
  });

  test('danh sách chỉ giữ phiếu PLANNED và không giữ giá/tài khoản', async () => {
    const f = setup(),
      flow = f.make();
    await flow.openList();
    expect(f.server.requests[0]!.query).toMatchObject({
      warehouse_id: id(3),
      status: 'DRAFT',
    });
    const { list } = flow.snapshot();
    expect(list!.items.map(item => item.id)).toEqual([DOC]);
    expect(list!.hidden).toBe(1);
    expect(list!.items[0]!.lines[1]!.documentQty).toBe(5);
    expect(JSON.stringify(flow.snapshot())).not.toMatch(/987654|1561/);
  });
});

describe('danh sách lẫn phiếu nhập tự do', () => {
  const free = (page: number) =>
    Array.from({ length: 50 }, (_, n) => ({
      id: id(1000 + page * 100 + n),
      doc_no: 'NK-TU-DO',
      status: 'SCANNING',
      version: 1,
      line_mode: 'SCAN_DRIVEN',
      dst_warehouse_id: id(3),
    }));
  const paged = (lastPage: number, plannedOn: number[]) => {
    const f = setup(),
      original = f.client.request.bind(f.client),
      pages: number[] = [];
    f.client.request = async options => {
      if (options.path !== BASE) return original(options);
      const page = Number(options.query!.page);
      pages.push(page);
      const found = (await original(options)).data as { data: unknown[] };
      return {
        status: 200,
        data: {
          success: true,
          data: [
            ...free(page),
            ...(plannedOn.includes(page) ? [found.data[0]] : []),
          ],
          meta: {
            current_page: page,
            last_page: lastPage,
            total: 50 * lastPage,
          },
        },
      } as never;
    };
    return { f, pages };
  };

  test('trang đầu toàn phiếu tự do: tự đọc tiếp tới phiếu Web, không lặp', async () => {
    const { f, pages } = paged(3, [2, 3]),
      flow = f.make();
    await flow.openList({ status: 'SCANNING' });
    expect(pages).toEqual([1, 2, 3]);
    expect(flow.snapshot().list!.items.map(item => item.id)).toEqual([DOC]);
    expect(flow.snapshot().list!.hidden).toBe(150);
    expect(await flow.loadMore()).toBe(false);
  });

  test('có giới hạn mỗi lần tải; Tải thêm đọc tiếp từ trang sau', async () => {
    const { f, pages } = paged(7, [6]),
      flow = f.make();
    await flow.openList();
    expect(pages).toEqual([1, 2, 3, 4, 5]);
    expect(flow.snapshot().list).toMatchObject({ items: [], page: 5 });
    await flow.loadMore();
    expect(pages).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(flow.snapshot().list!.items).toHaveLength(1);
  });

  test('rời danh sách giữa chừng thì ngừng đọc trang tiếp', async () => {
    const { f, pages } = paged(5, []),
      flow = f.make();
    const opening = flow.openList();
    await flow.inspect(DOC);
    await opening;
    expect(pages.length).toBeLessThan(5);
    expect(flow.snapshot().step).toBe('detail');
  });
});

describe('quét theo phiếu', () => {
  test('lưu nhật ký trước khi gửi, cập nhật đủ/thiếu và phiên bản', async () => {
    const f = setup(),
      flow = await scanning(f),
      original = f.client.request.bind(f.client);
    let stored = '';
    f.client.request = async options => {
      if (options.method === 'POST') stored = [...f.storage.data].join('|');
      return original(options);
    };
    expect(await flow.scan('SKU-A-001', 'CAMERA')).toMatchObject({
      accepted: true,
    });
    const [write] = f.writes();
    expect(stored).toContain(PLANNED_RECEIPT_JOURNAL);
    expect(stored).toContain(write!.headers!['Idempotency-Key']);
    expect(stored).toContain(write!.headers!['X-Request-ID']);
    expect(write!.headers!['Idempotency-Key']).not.toBe(
      write!.headers!['X-Request-ID'],
    );
    expect(write!.headers!['If-Match']).toBe('"4"');
    await flow.scan('SKU-A-002', 'MANUAL');
    expect(f.writes()[1]!.headers!['If-Match']).toBe('"5"');
    expect(plannedTotals(flow.snapshot().document!)).toEqual({
      required: 7,
      scanned: 2,
      remaining: 5,
      complete: false,
    });
    expect(f.storage.data.size).toBe(0);
  });

  test('mã sai/vượt phiếu bị từ chối và không khóa phiếu', async () => {
    const f = setup(),
      flow = await scanning(f);
    expect((await flow.scan('LA', 'CAMERA')).message).toContain(
      'không thuộc phiếu',
    );
    await flow.scan('SKU-A-1', 'CAMERA');
    await flow.scan('SKU-A-2', 'CAMERA');
    expect((await flow.scan('SKU-A-3', 'CAMERA')).message).toContain(
      'Đã đủ số lượng',
    );
    expect(flow.snapshot().attempts.map(item => item.kind)).toEqual([
      'invalid',
      'valid',
      'valid',
      'invalid',
    ]);
    expect(flow.snapshot().journal).toBeUndefined();
  });

  test('SKU không có trong danh mục: báo dễ hiểu và tính vào ô Lỗi', async () => {
    const flow = await scanning(setup());
    expect(await flow.scan('HN1|SKU=KHONG-CO|ITEM=1', 'MANUAL')).toEqual({
      accepted: false,
      message: 'Mã hàng này không có trong danh mục.',
    });
    expect(flow.snapshot().notice).toBeUndefined();
    expect(flow.snapshot().attempts.map(item => item.kind)).toEqual([
      'invalid',
    ]);
  });

  test.each([
    ['2026-12-23 23:44:04+07', '2026-12-23T16:44:04.000Z'],
    ['2026-12-23 23:44:04.123456+07:00', '2026-12-23T16:44:04.123Z'],
    ['2026-12-23 23:44:04', '2026-12-23T16:44:04.000Z'],
    ['2026-12-23T16:44:04Z', '2026-12-23T16:44:04.000Z'],
  ])('giờ quét %s đọc đúng thời điểm', (raw, iso) => {
    const parsed = parseDocumentTimestamp(entryTimestamp(raw));
    expect(parsed).toMatchObject({
      status: 'RECORDED',
      epochMs: Date.parse(iso),
    });
  });
  test('giờ quét lạ hoặc trống không được đoán', () => {
    expect(parseDocumentTimestamp(entryTimestamp('hôm qua')).status).toBe(
      'INVALID',
    );
    expect(entryTimestamp(null)).toBeNull();
  });

  test('hộp linh kiện phải có số lượng trước khi gửi', async () => {
    const f = setup(),
      flow = await scanning(f);
    expect(await flow.scan('BOX-SKU-B-1', 'CAMERA')).toEqual({
      accepted: false,
      requiresInput: true,
    });
    expect(f.writes()).toHaveLength(0);
    await flow.scan('BOX-SKU-B-1', 'CAMERA', 5);
    expect(f.writes()[0]!.body).toMatchObject({ quantity: 5 });
  });

  test('hai mã cùng lúc: chỉ gửi một lệnh', async () => {
    const f = setup(),
      flow = await scanning(f);
    const results = await Promise.all([
      flow.scan('SKU-A-1', 'CAMERA'),
      flow.scan('SKU-A-2', 'CAMERA'),
    ]);
    expect(results.map(item => item.accepted)).toEqual([true, false]);
    expect(f.writes()).toHaveLength(1);
  });

  test('phiếu đổi ở nơi khác: tải lại, không tự quét lại', async () => {
    const f = setup(),
      flow = await scanning(f);
    f.server.version = 9;
    f.server.lines[1]!.scanned = 3;
    expect((await flow.scan('SKU-A-1', 'CAMERA')).accepted).toBe(false);
    expect(f.writes()).toHaveLength(1);
    expect(flow.snapshot().document).toMatchObject({ version: 9 });
    expect(flow.snapshot().document!.lines[1]!.scannedQty).toBe(3);
    expect(flow.snapshot().notice).toContain('hãy quét lại');
    expect(flow.snapshot().journal).toBeUndefined();
  });
});

describe('chưa rõ kết quả', () => {
  test.each([
    ['after', 'đã được ghi nhận'],
    ['before', 'đã được ghi nhận'],
  ] as const)(
    'mất phản hồi (%s): khóa phiếu, gửi lại y hệt, chỉ cộng một lần',
    async (lose, notice) => {
      const f = setup(),
        flow = await scanning(f);
      f.server.lose = lose;
      await flow.scan('SKU-A-1', 'CAMERA');
      expect(flow.snapshot().journal?.pending.outcome).toBe('UNKNOWN');
      expect((await flow.scan('SKU-A-2', 'CAMERA')).accepted).toBe(false);
      expect(f.writes()).toHaveLength(1);
      expect(await flow.resolvePending()).toBe(true);
      const [first, second] = f.writes();
      expect(second).toEqual(first);
      expect(f.server.lines[0]!.scanned).toBe(1);
      expect(flow.snapshot().document!.lines[0]!.scannedQty).toBe(1);
      expect(flow.snapshot().notice).toContain(notice);
      expect(f.storage.data.size).toBe(0);
    },
  );

  test('lệnh gốc chưa chạy và phiếu đã đổi: báo chưa cộng', async () => {
    const f = setup(),
      flow = await scanning(f);
    f.server.lose = 'before';
    await flow.scan('SKU-A-1', 'CAMERA');
    f.server.version = 8;
    expect(await flow.resolvePending()).toBe(true);
    expect(flow.snapshot().notice).toContain('chưa được cộng');
    expect(f.server.lines[0]!.scanned).toBe(0);
  });

  test.each([401, 403, 429])(
    'gửi lại gặp %s thì vẫn giữ lệnh chưa rõ',
    async status => {
      const f = setup(),
        flow = await scanning(f);
      f.server.lose = 'after';
      await flow.scan('SKU-A-1', 'CAMERA');
      f.server.fail = new AppError({ kind: 'http', status, message: 'x' });
      expect(await flow.resolvePending()).toBe(false);
      expect(flow.snapshot().journal).toBeDefined();
      expect(f.storage.data.size).toBe(1);
    },
  );

  test('mở lại app vẫn thấy lệnh chờ ở danh sách và trong phiếu', async () => {
    const f = setup(),
      flow = await scanning(f);
    f.server.lose = 'after';
    await flow.scan('SKU-A-1', 'CAMERA');
    flow.dispose();
    const reopened = f.make();
    await reopened.openList();
    expect(reopened.snapshot().unresolved).toHaveLength(1);
    await reopened.inspect(DOC);
    reopened.startScan();
    expect(reopened.snapshot().step).toBe('detail');
    expect(await reopened.resolvePending()).toBe(true);
    expect(f.server.lines[0]!.scanned).toBe(1);
  });

  test('ca đã đổi: không gửi lại, chỉ đóng sau khi đọc được danh sách mã', async () => {
    const f = setup(),
      flow = await scanning(f);
    f.server.lose = 'after';
    await flow.scan('SKU-A-1', 'CAMERA');
    f.shift.id = id(6);
    expect(await flow.resolvePending()).toBe(false);
    expect(flow.snapshot().journalForeign).toBe(true);
    expect(f.writes()).toHaveLength(1);
    expect(await flow.releaseForeign()).toBe(true);
    expect(f.writes()).toHaveLength(1);
    expect(flow.snapshot().entries!.items[0]!.code).toBe('SKU-A-1');
    expect(flow.snapshot().journal).toBeUndefined();
  });

  test('phiên đăng nhập khác: lệnh cũ được đánh dấu không gửi lại', async () => {
    const f = setup(),
      flow = await scanning(f);
    f.server.lose = 'after';
    await flow.scan('SKU-A-1', 'CAMERA');
    f.current.session = { ...session, authSessionId: id(7) } as Session;
    const next = f.make();
    await next.inspect(DOC);
    expect(next.snapshot().journalForeign).toBe(true);
    expect(await next.resolvePending()).toBe(false);
    expect(f.writes()).toHaveLength(1);
  });
});

describe('gỡ mã', () => {
  test('gỡ xong giảm số đã quét và tải lại danh sách', async () => {
    const f = setup(),
      flow = await scanning(f);
    await flow.scan('SKU-A-1', 'CAMERA');
    await flow.loadEntries();
    expect(await flow.unscan(flow.snapshot().entries!.items[0]!)).toBe(true);
    const write = f.writes()[1]!;
    expect(write.headers).toEqual({
      'X-Request-ID': expect.any(String),
      'If-Match': '"5"',
    });
    expect(flow.snapshot().entries!.items).toHaveLength(0);
    expect(flow.snapshot().document!.lines[0]!.scannedQty).toBe(0);
  });

  test.each([
    ['after', 'Đã gỡ', 0],
    ['before', 'chưa được gỡ', 1],
  ] as const)(
    'mất phản hồi (%s): chỉ đọc để đối chiếu, không gửi lại',
    async (lose, notice, left) => {
      const f = setup(),
        flow = await scanning(f);
      await flow.scan('SKU-A-1', 'CAMERA');
      await flow.loadEntries();
      f.server.lose = lose;
      await flow.unscan(flow.snapshot().entries!.items[0]!);
      expect(flow.snapshot().journal?.pending.command).toBe('UNSCAN');
      expect(await flow.resolvePending()).toBe(true);
      expect(f.writes()).toHaveLength(2);
      expect(flow.snapshot().notice).toContain(notice);
      expect(flow.snapshot().document!.lines[0]!.scannedQty).toBe(left);
    },
  );
});

describe('ghi nhận nhập kho', () => {
  const posts = (f: ReturnType<typeof setup>) =>
    f.writes().filter(item => item.path.endsWith('/post-receipt'));
  async function full(f: ReturnType<typeof setup>) {
    f.server.lines = [f.server.lines[0]!];
    const flow = await scanning(f);
    await flow.scan('SKU-A-1', 'CAMERA');
    await flow.scan('SKU-A-2', 'CAMERA');
    flow.check();
    return flow;
  }

  test('đủ: gửi đúng một lệnh, đúng phiên bản, body rỗng', async () => {
    const f = setup(),
      flow = await full(f);
    expect(await flow.post()).toBe(true);
    expect(posts(f)).toHaveLength(1);
    const [sent] = posts(f);
    expect(sent!.path).toBe(`${BASE}/${DOC}/post-receipt`);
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
    const flow = await scanning(f);
    expect(await flow.post('x')).toBe(false);
    expect(flow.snapshot().notice).toContain('chưa có mã nào');
    await flow.scan('SKU-A-1', 'CAMERA');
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
});
const http403 = () =>
  new AppError({
    kind: 'http',
    status: 403,
    code: 'PERMISSION_DENIED',
    message: 'x',
  });

describe('màn hình', () => {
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
  const mount = async (element: React.ReactElement) => {
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(<AppProviders>{element}</AppProviders>);
    });
    return tree;
  };
  const { P04NativeFlow } = jest.requireMock(
    '../src/features/inbound/P04NativeFlow',
  );

  test('cửa vào có hai lựa chọn; làm tiếp nháp đi thẳng vào nhập tự do', async () => {
    const chooser = await mount(<InboundEntryFlow onExit={jest.fn()} />);
    expect(chooser.root.findAllByType(P04NativeFlow)).toHaveLength(0);
    expect(JSON.stringify(chooser.toJSON())).toContain('Nhận hàng theo phiếu');
    await press(chooser, 'Nhập tự do');
    expect(chooser.root.findAllByType(P04NativeFlow)).toHaveLength(1);
    await act(async () => chooser.unmount());
    const props = [
      { resumeDraftId: DOC },
      { returnDocumentId: DOC },
      { startNewDraft: true },
    ];
    for (const value of props) {
      const direct = await mount(
        <InboundEntryFlow onExit={jest.fn()} {...value} />,
      );
      expect(direct.root.findAllByType(P04NativeFlow)).toHaveLength(1);
      await act(async () => direct.unmount());
    }
  });

  test('danh sách → phiếu → quét thiếu → ghi nhận kèm lý do', async () => {
    const f = setup();
    const tree = await mount(
      <PlannedReceiptNativeFlow onExit={jest.fn()} createFlow={f.make} />,
    );
    await press(tree, 'Xem phiếu NK-20261223-0001');
    expect(JSON.stringify(tree.toJSON())).toContain('Còn thiếu 5');
    await press(tree, 'Bắt đầu quét');
    const screen = () => tree.root.findByType(BusinessScanScreen);
    await act(async () => {
      await screen().props.onScan('SKU-A-1', 'CAMERA');
    });
    expect(screen().props.p04Context.receipt).toMatchObject({
      required: 7,
      scanned: 1,
      complete: false,
    });
    await act(async () => screen().props.onDone());
    const text = JSON.stringify(tree.toJSON());
    expect(text).toContain('Còn thiếu 6');
    expect(text).not.toMatch(/987654|1561/);
    expect(
      tree.root.findAllByType(P04Action).map(node => node.props.label),
    ).toEqual(
      expect.arrayContaining([
        'Ghi nhận nhập kho',
        'Kết thúc quét',
        'Xem mã đã quét',
      ]),
    );
    expect(f.writes().every(item => item.path.endsWith('/scan'))).toBe(true);
    await press(tree, 'Ghi nhận nhập kho');
    expect(JSON.stringify(tree.toJSON())).toContain('Tồn kho sẽ tăng ngay');
    expect(f.server.posts).toBe(0);
    const reason = tree.root.findAll(
      node =>
        node.props.label === 'Lý do nhận thiếu' &&
        typeof node.props.onChangeText === 'function',
    )[0]!;
    await act(async () => reason.props.onChangeText('Nhà cung cấp giao thiếu'));
    const confirm = tree.root
      .findAllByType(P04Action)
      .filter(node => node.props.label === 'Ghi nhận nhập kho')
      .pop()!;
    await act(async () => confirm.props.onPress());
    expect(f.server.posts).toBe(1);
    expect(JSON.stringify(tree.toJSON())).toContain('Đã ghi nhận nhập kho');
    await act(async () => tree.unmount());
  });

  test('chưa rõ kết quả: tạm dừng camera và chỉ cho kiểm tra lại', async () => {
    const f = setup();
    const tree = await mount(
      <PlannedReceiptNativeFlow onExit={jest.fn()} createFlow={f.make} />,
    );
    await press(tree, 'Xem phiếu NK-20261223-0001');
    await press(tree, 'Bắt đầu quét');
    f.server.lose = 'after';
    const screen = () => tree.root.findByType(BusinessScanScreen);
    await act(async () => {
      await screen().props.onScan('SKU-A-1', 'CAMERA');
    });
    expect(screen().props.scanPaused).toBe(true);
    await press(tree, 'Kiểm tra lại');
    expect(f.server.lines[0]!.scanned).toBe(1);
    await press(tree, 'Đã hiểu');
    expect(screen().props.scanPaused).toBe(false);
    await act(async () => tree.unmount());
  });
});
