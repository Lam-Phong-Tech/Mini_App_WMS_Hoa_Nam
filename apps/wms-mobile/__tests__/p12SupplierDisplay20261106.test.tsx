import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { P12Screen } from '../src/features/documents/p12/P12Screen';
import { parseStockDetail } from '../src/features/documents/p12/contract';
import { documentPartnerLabel } from '../src/features/documents/p12/presentation';
import { createP12Service } from '../src/features/documents/p12/service';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import {createRepository} from '../src/storage/repository';
import * as m from './fixtures/p12Protocol';
import * as mixed from './fixtures/p12Mixed';

jest.mock('react-native-camera-kit', () => ({ Camera: 'DocumentNativeCameraBridge', CameraType: { Back: 'back' } }));

const recordedName = 'Nhà cung cấp ghi nhận trên phiếu';
const partner = () => ({
  role: 'SUPPLIER', display_name: recordedName, redacted: false,
  availability: 'RECORDED', source: 'mini_app_inbound_record_metadata',
  supplier_snapshot: { status: 'SNAPSHOT_RECORDED', id: m.supplierId, name: recordedName,
    name_status: 'SNAPSHOT_RECORDED', version: 1, recorded_at: '2026-11-03T19:16:58Z', source: 'mini_app_inbound_record_metadata' },
  provenance: { contract: 'p12-partner-snapshot-v1', revision: 'p12-partner-snapshot-r1-20261104',
    document_id: m.business, warehouse_id: m.warehouse, document_version: 3,
    semantics: 'RECORD_SNAPSHOT_NOT_DOCUMENT_TITLE_OR_CURRENT_DIRECTORY' },
});
const ownerProjection = () => ({
  contract: 'p12-owner-projection-v1', revision: 'p12-owner-projection-r1',
  document_id: m.business, warehouse_id: m.warehouse, source: 'INBOUND',
  supplier: partner().supplier_snapshot,
  creator: { actor_id: null, source: null, display_name: null, display_name_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED',
    role: null, role_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED', current_display_name: null,
    current_display_name_status: 'ACTOR_NOT_RECORDED', current_display_name_source: null },
});

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({ accessToken: 'test', userId: m.actor, authSessionId: m.session, activeWarehouseId: m.warehouse });
});
afterEach(() => clearSession());

function parsedOwner() {
  const body = m.detail();
  body.data.p12.owner_projection = ownerProjection();
  Object.assign(body.meta.p12, { owner_projection_contract: 'p12-owner-projection-v1' });
  return parseStockDetail(body, 'inbound', m.business, m.warehouse);
}

test('supplier label uses the validated owner snapshot when the newer partner contract is absent', () => {
  expect(documentPartnerLabel(parsedOwner())).toBe(recordedName);
});

test('an explicit missing recorded supplier remains authoritative over a legacy partner name', () => {
  const body = m.detail();
  const projection = ownerProjection();
  projection.supplier = { status: 'NOT_RECORDED', id: null, name: null, name_status: 'NOT_RECORDED',
    version: null, recorded_at: null, source: null } as any;
  body.data.p12.owner_projection = projection;
  Object.assign(body.meta.p12, { owner_projection_contract: 'p12-owner-projection-v1' });
  body.data.partner = { display_name: 'Tên đối tác cũ', redacted: false, availability: 'RECORDED' };
  const doc = parseStockDetail(body, 'inbound', m.business, m.warehouse);
  expect(documentPartnerLabel(doc)).toBe('Chưa ghi nhận tên nhà cung cấp');
});

test('missing supplier never comes from document title or the live supplier directory', () => {
  const doc = parseStockDetail(m.detail(), 'inbound', m.business, m.warehouse);
  doc.source.supplier = { name: 'Tên hiện tại từ danh mục' };
  expect(documentPartnerLabel(doc)).not.toBe('NCC protocol test');
  expect(documentPartnerLabel(doc)).not.toBe('Tên hiện tại từ danh mục');
});

async function screenWith(row: Record<string, unknown>, detailRow = row, options?: {
  onOwnerIntent?: jest.Mock;
  openDetail?: boolean;
  rights?: string[];
}) {
  const transport = m.mockTransport();
  const routes = transport.control.replace as Record<string, unknown>;
  routes['/api/v1/mini-app/inbound-documents'] = (q: any) => m.response(m.list('inbound', q, [row]));
  routes['/api/v1/mini-app/inbound-documents/' + m.business] = () => m.response(m.detail(detailRow));
  const user: any = { id: m.actor, auth_session_id: m.session, active_warehouse_id: m.warehouse,
    warehouse_context: { status: 'READY' },
    available_warehouses: [{ warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho kiểm thử' }],
    permissions: options?.rights ?? m.context().rights };
  const client = { async get(path: string, options: any) {
    const response = await transport.request('https://p12.invalid' + path + '?' + new URLSearchParams(options.query ?? {}),
      { method: 'GET', headers: { Authorization: 'Bearer test', ...options.headers }, signal: options.signal });
    return { status: response.status, data: await response.json(), header: (key: string) => response.headers.get(key) };
  } };
  const service = createP12Service(() => ({ user }), { client, origin: 'https://p12.invalid' });
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<AppProviders><P12Screen user={user} service={service} onBack={() => {}}
      onOwnerIntent={options?.onOwnerIntent ?? (() => {})}
      initialDocument={options?.openDetail ? {type: 'inbound', id: m.business} : undefined}
    /></AppProviders>);
  });
  return { tree, transport, service };
}

test('audit P12 legacy aggregate partner comes from the exact recorded supplier owner detail', async () => {
  const legacy = { ...m.stock(), partner: { display_name: 'PN-MOCK-10', redacted: false, availability: 'RECORDED' } };
  const detail = { ...legacy, p12: { ...legacy.p12, owner_projection: ownerProjection() } };
  const { tree, transport, service } = await screenWith(legacy, detail);
  const route = transport.control.replace as Record<string, unknown>;
  route['/api/v1/mini-app/documents'] = (q: any) => {
    const row = mixed.row();
    row.partner.display_name = row.document_no;
    return m.response(mixed.response(q, [row]), 200, {'X-Content-Type-Options': 'nosniff', Vary: 'Authorization'});
  };
  route['/api/v1/mini-app/inbound-documents/' + m.business] = () => {
    const body = m.detail(detail);
    body.data.p12.owner_projection = ownerProjection();
    Object.assign(body.meta.p12, { owner_projection_contract: 'p12-owner-projection-v1' });
    return m.response(body);
  };
  try {
    const page = await service.mixed();
    const inbound = page.items.find(d => d.type === 'inbound')!;
    expect(documentPartnerLabel(inbound)).toBe(recordedName);
    expect(inbound.id).toBe(m.business);
    expect(transport.calls.every((c: any) => c.method === 'GET')).toBe(true);
    expect(transport.calls.filter((c: any) => c.path.endsWith('/inbound/suppliers'))).toHaveLength(0);
  } finally { await act(async () => tree.unmount()); }
});

test('a missing aggregate supplier is read from the same inbound owner snapshot', async () => {
  const {tree, transport, service} = await screenWith(m.stock());
  const route = transport.control.replace as Record<string, unknown>;
  route['/api/v1/mini-app/documents'] = (q: any) => {
    const row = mixed.row();
    row.partner.display_name = null;
    row.partner.availability = 'NOT_RECORDED';
    return m.response(mixed.response(q, [row]), 200, {'X-Content-Type-Options': 'nosniff', Vary: 'Authorization'});
  };
  route['/api/v1/mini-app/inbound-documents/' + m.business] = () => {
    const body = m.detail(m.stock());
    body.data.p12.owner_projection = ownerProjection();
    Object.assign(body.meta.p12, { owner_projection_contract: 'p12-owner-projection-v1' });
    return m.response(body);
  };
  try {
    const page = await service.mixed();
    const inbound = page.items.find(d => d.type === 'inbound')!;
    expect(documentPartnerLabel(inbound)).toBe(recordedName);
    expect(inbound.id).toBe(m.business);
  } finally { await act(async () => tree.unmount()); }
});

test('audit P12 a mismatched owner response cannot replace a list row or its supplier', async () => {
  const {tree, transport, service} = await screenWith(m.stock());
  const route = transport.control.replace as Record<string, unknown>;
  route['/api/v1/mini-app/documents'] = (q: any) => {
    const row = mixed.row();
    row.partner.display_name = row.document_no;
    return m.response(mixed.response(q, [row]), 200, {'X-Content-Type-Options': 'nosniff', Vary: 'Authorization'});
  };
  route['/api/v1/mini-app/inbound-documents/' + m.business] = () => m.response(m.detail({...m.stock(), id: m.id(999)}));
  try {
    const page = await service.mixed();
    const inbound = page.items.find(d => d.type === 'inbound')!;
    expect(inbound.id).toBe(m.business);
    expect(documentPartnerLabel(inbound)).toBe('Chưa xác minh nhà cung cấp');
    expect(inbound.partnerSnapshot).toBeUndefined();
  } finally {await act(async () => tree.unmount());}
});
async function press(tree: Renderer.ReactTestRenderer, label: string) {
  await act(async () => tree.root.findAllByProps({ accessibilityLabel: label }).find(n => typeof n.props.onPress === 'function')!.props.onPress());
}

test('inbound tab keeps the recorded supplier visible on each document row', async () => {
  const { tree } = await screenWith({ ...m.stock(), partner: partner() });
  try {
    await press(tree, 'Nhập kho');
    const row = tree.root.findAllByProps({ testID: 'P12.document-row' })[0];
    expect(row.findAll(n => n.props.children === recordedName).length).toBeGreaterThan(0);
  } finally { await act(async () => tree.unmount()); }
});

test('detail keeps the legacy parent partner name that is already visible in aggregate rows', async () => {
  const legacyName = 'Nhà cung cấp trên dữ liệu cha';
  const { tree, transport } = await screenWith({ ...m.stock(), partner: { display_name: legacyName, redacted: false, availability: 'RECORDED' } });
  try {
    await press(tree, 'Nhập kho');
    await press(tree, 'Mở chứng từ PN-MOCK-10');
    expect(tree.root.findAll(n => n.props.children === legacyName).length).toBeGreaterThan(0);
    expect(transport.calls.filter((c: any) => c.path.endsWith('/inbound/suppliers'))).toHaveLength(0);
  } finally { await act(async () => tree.unmount()); }
});

test('attachment list context retains the same recorded supplier as its parent document', async () => {
  const { tree } = await screenWith({ ...m.stock(), partner: partner() });
  try {
    await press(tree, 'Nhập kho');
    await press(tree, 'Mở chứng từ PN-MOCK-10');
    await press(tree, 'Xem tất cả tài liệu →');
    const context = tree.root.findAllByProps({ testID: 'P18.attachment.context' })[0];
    expect(context.findAll(n => n.props.children === recordedName).length).toBeGreaterThan(0);
  } finally { await act(async () => tree.unmount()); }
});

test('selecting an inbound DRAFT resumes its exact ID without creating another document', async () => {
  const row = m.record({...m.stock(), status: 'DRAFT'}, 'inbound');
  const parsed = parseStockDetail(m.detail(row), 'inbound', m.business, m.warehouse);
  expect(parsed.p12.status.canonical).toBe('DRAFT');
  expect(parsed.warehouseId).toBe(m.warehouse);
  createRepository<any>(getAppStorage(), 'p04.runs.v1').put({
    id: 'fixture-run', closed: false, result: undefined,
    scope: {actorId: m.actor, authSessionId: m.session, warehouseId: m.warehouse},
    identity: {documentId: m.id(98), scanSessionId: m.id(99)},
    server: {status: 'DRAFT', document_no: 'PN-MOCK-10'},
  });
  const onOwnerIntent = jest.fn();
  const {tree, transport} = await screenWith(row, row, {
    onOwnerIntent, rights: [...m.context().rights, 'inbound.scan'],
  });
  try {
    await press(tree, 'Nhập kho');
    await press(tree, 'Mở chứng từ PN-MOCK-10');
    expect(tree.root.findAll(n => typeof n.props.label === 'string').map(n => n.props.label))
      .toContain('Tiếp tục chỉnh sửa phiếu nháp');
    await press(tree, 'Tiếp tục chỉnh sửa phiếu nháp');
    expect(onOwnerIntent).toHaveBeenCalledTimes(1);
    expect(onOwnerIntent.mock.calls[0][0]).toMatchObject({
      type: 'inbound', seed: null, resumeDraftId: m.id(98),
    });
    expect(transport.calls.every((call: any) => call.method === 'GET')).toBe(true);
  } finally {await act(async () => tree.unmount());}
});

test('a server draft without the exact local journal has no resume action', async () => {
  const row = m.record({...m.stock(), status: 'DRAFT'}, 'inbound');
  const onOwnerIntent = jest.fn();
  const {tree} = await screenWith(row, row, {
    onOwnerIntent, rights: [...m.context().rights, 'inbound.scan'],
  });
  try {
    await press(tree, 'Nhập kho');
    await press(tree, 'Mở chứng từ PN-MOCK-10');
    expect(tree.root.findAll(n => n.props.label === 'Tiếp tục chỉnh sửa phiếu nháp')).toHaveLength(0);
    expect(onOwnerIntent).not.toHaveBeenCalled();
  } finally {await act(async () => tree.unmount());}
});
