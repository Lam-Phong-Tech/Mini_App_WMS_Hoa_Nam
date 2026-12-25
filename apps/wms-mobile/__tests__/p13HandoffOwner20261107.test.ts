import { readP13HandoffOwner, type P13OwnerService } from '../src/features/notifications/p13HandoffOwner';
import { parseWebQueue, webQueueQuery } from '../src/services/wms/p13WebQueue';
import { parseStockDetail, type Page, type Scan } from '../src/features/documents/p12/contract';
import { queueBody, scope } from './fixtures/beReleasedReads20261024';
import * as p12 from './fixtures/p12Protocol';

function fixture() {
  const row = parseWebQueue(queueBody(), scope(), webQueueQuery()).items[0];
  const source = p12.stock(row.target.kind);
  Object.assign(source, {id: row.target.id, dst_warehouse_id: row.target.warehouseId, src_warehouse_id: row.target.warehouseId});
  const document = parseStockDetail(p12.detail(source, row.target.kind), row.target.kind, row.target.id, row.target.warehouseId);
  let scopeKey = 'same-scope';
  const service: P13OwnerService = {
    scopeKey: () => scopeKey,
    detail: jest.fn(async () => document),
    scans: jest.fn(async (_kind, _id, q) => {
      const page = Number(q?.page ?? 1);
      const items: Scan[] = Array.from({length: 200}, (_, index) => ({id: p12.id(1000 + (page - 1) * 200 + index), document_id: row.target.id, raw_code: 'local-evidence', serial_number: null, quantity: 1, unit: 'cái', sku_id: p12.id(70), sku_code: 'SKU', sku_name: 'Tên theo chứng từ'}));
      return {items, paging: {total: 2000, page, perPage: 200, lastPage: 10, snapshotConsistent: false}, meta: {}, summary: {...p12.summary(items), entry_count: 2000}} as Page<Scan>;
    }),
  };
  return {row, document, service, changeScope: () => {scopeKey = 'different-scope';}};
}

test('handoff product preview stops after five owner pages and remains explicitly incomplete', async () => {
  const f = fixture();
  const result = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  expect(f.service.scans).toHaveBeenCalledTimes(5);
  expect(result.products?.loaded).toBe(1000);
  expect(result.products?.complete).toBe(false);
  expect(result.products?.groups[0].quantity).toBeNull();
});

test('another owner target cannot supplement a queue row or begin child reads', async () => {
  const f = fixture();
  f.document.id = p12.id(999);
  await expect(readP13HandoffOwner(f.service, f.row, new AbortController().signal)).rejects.toThrow();
  expect(f.service.scans).not.toHaveBeenCalled();
});

test('a late owner response after scope change is rejected before product reads', async () => {
  const f = fixture();
  f.service.detail = jest.fn(async () => {f.changeScope(); return f.document;});
  await expect(readP13HandoffOwner(f.service, f.row, new AbortController().signal)).rejects.toThrow();
  expect(f.service.scans).not.toHaveBeenCalled();
});

test('product source denial preserves the separately verified document without inventing products', async () => {
  const f = fixture();
  f.service.scans = jest.fn(async () => {throw new Error('READ_FORBIDDEN');});
  const result = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  expect(result.document).toBe(f.document);
  expect(result.productsUnavailable).toBe(true);
  expect(result.products).toBeUndefined();
});
