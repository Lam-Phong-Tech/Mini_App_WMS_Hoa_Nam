import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { Button } from '../src/ui/Button';
import { context, event, harness, id } from './fixtures/p08Mock';

const projection = (overrides: Record<string, unknown> = {}) => ({
  contract: 'p08-document-web-handoff-v1', document_id: id(9), warehouse_id: id(3),
  business: 'INBOUND', latest_activity_id: 'DOCUMENT:' + id(10),
  canonical_status: 'SCANNING', current_document_version: 3,
  availability: 'RECORDED', current_waiting_for_web: true,
  submitted_at: '2026-10-10T01:00:00Z', document_version_at_record: 2,
  source: 'mini_app_web_post_handoffs+stock_documents.status',
  semantics: 'PERSISTED_SUBMISSION_INTENT_NOT_WEB_DELIVERY_ACK',
  stock_effect: 'READ_ONLY_PROJECTION', ...overrides,
});
function fixture(extra: Record<string, unknown> = {}, options: { old?: boolean; status?: string } = {}) {
  return harness((body, url) => {
    const current = { ...event(10), status: options.status ?? 'SCANNING',
      ...(!options.old ? { document_web_handoff: projection(extra) } : {}), actorName: 'Poster B' };
    if (/\/records\//.test(url.pathname)) {
      body.data.selectedActivity = current;
      body.data.events = [current, { ...event(11), status: 'DRAFT', actorName: 'Creator A' }];
      body.meta.total = 2;
    } else if (url.pathname.endsWith('/records')) body.data = [current];
  });
}
let tree: Renderer.ReactTestRenderer | undefined;
const textOf = (v: any): string => typeof v === 'string' || typeof v === 'number'
  ? String(v) : Array.isArray(v) ? v.map(textOf).join('|') : textOf(v?.children ?? '');
const text = () => textOf(tree!.toJSON());
const section = (testID: string) => textOf(tree!.root.findAll(n => n.props.testID === testID)[0].children);
async function press(label: string) {
  await act(async () => {
    const target = tree!.root.findAllByType(Button).find(n => n.props.label === label)
      ?? tree!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
    expect(target).toBeDefined(); await target!.props.onPress();
  });
}
async function mount(h = fixture()) {
  const c = context(); c.user = { ...c.user!, display_name: 'Viewer C' }; h.setContext(c);
  await act(async () => { tree = Renderer.create(<ThemeProvider><P08HistoryScreen
    context={c} service={h.api} onBack={() => {}} onOpenDocument={() => {}} /></ThemeProvider>); });
  await press('Xem chi tiết'); return h;
}
async function getDocumentWebHandoff(h: ReturnType<typeof fixture>) {
  const result = await h.api.detail('DOCUMENT:' + id(9), 'DOCUMENT:' + id(10));
  expect(result.data.selectedActivity?.activityId).toBe('DOCUMENT:' + id(10));
  expect(result.data.selectedActivity?.status).toBe('SCANNING');
  expect(result.data.events.map(e => e.status)).toEqual(['SCANNING', 'DRAFT']);
  return result.data.selectedActivity?.documentWebHandoff;
}
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; });

test('strict exact handoff is retained as a separate axis without changing historical SCANNING', async () => {
  const h = fixture(); const result = await h.api.detail('DOCUMENT:' + id(9), 'DOCUMENT:' + id(10));
  expect(result.data.selectedActivity?.status).toBe('SCANNING');
  expect((result.data.selectedActivity as any).documentWebHandoff).toMatchObject({
    documentId: id(9), warehouseId: id(3), latestActivityId: 'DOCUMENT:' + id(10),
    canonicalStatus: 'SCANNING', availability: 'RECORDED', waitingForWeb: true,
  });
  expect(result.data.events.map(e => e.status)).toEqual(['SCANNING', 'DRAFT']);
  expect(h.calls.every(c => c.path.startsWith('/api/v1/mini-app/history/records/'))).toBe(true);
});

test('missing canonical event actor never falls back to a document creator field', async () => {
  const h = harness((body, url) => {
    if (/\/records\//.test(url.pathname)) Object.assign(body.data.selectedActivity, {
      actorName: null, created_by: 'Creator A',
    });
  });
  const d = await h.api.detail('DOCUMENT:' + id(9), 'DOCUMENT:' + id(10));
  expect(d.data.selectedActivity?.actorName).toBeNull();
});

test('verified current latest activity shows waiting but timeline keeps raw event status and actors', async () => {
  const h = await mount();
  expect(text()).toContain('Chờ xử lý trên Web');
  expect(section('P08.detail.info')).toContain('Poster B');
  expect(section('P08.detail.info')).not.toContain('Viewer C');
  const calls = h.calls.length;
  await press('Xem dòng thời gian');
  expect(text()).toContain('Lịch sử thao tác');
  expect(text()).toContain('Creator A');
  expect(h.calls).toHaveLength(calls);
});

test('recent card describes validated loaded events and existing timeline, never an invented latest activity', async () => {
  const h = await mount();
  expect(section('P08.detail.latest')).toContain('2');
  expect(section('P08.detail.latest')).toContain('hoạt động đã tải');
  expect(section('P08.detail.latest')).not.toContain('Chưa có dữ liệu hoạt động gần nhất');
  expect(section('P08.detail.latest')).not.toContain('Poster B');
  await press('Xem dòng thời gian');
  expect(text()).toContain('Lịch sử thao tác');
  expect(h.calls.every(c => c.path.startsWith('/api/v1/mini-app/history/'))).toBe(true);
});

test('a selected older activity never borrows the latest record workflow label', async () => {
  const h = fixture({ latest_activity_id: 'DOCUMENT:' + id(11),
    canonical_status: 'POSTED', current_waiting_for_web: false });
  await mount(h);
  expect(await getDocumentWebHandoff(h)).toMatchObject({
    latestActivityId: 'DOCUMENT:' + id(11), canonicalStatus: 'POSTED', waitingForWeb: false,
  });
  expect(text()).toContain('Chờ xử lý trên Web'); expect(text()).not.toContain('Đã ghi sổ');
});

test('old server without optional namespace retains honest SCANNING compatibility', async () => {
  const h = fixture({}, { old: true });
  await mount(h);
  expect(await getDocumentWebHandoff(h)).toBeUndefined();
  expect(text()).toContain('Chờ xử lý trên Web');
});

test.each([
  ['foreign document', { document_id: id(88) }],
  ['foreign warehouse', { warehouse_id: id(88) }],
  ['foreign business', { business: 'OUTBOUND' }],
  ['unknown contract', { contract: 'unapproved' }],
  ['missing current version', { current_document_version: null }],
  ['fractional current version', { current_document_version: 3.5 }],
  ['foreign latest source', { latest_activity_id: 'SCAN:' + id(10) }],
  ['malformed latest identity', { latest_activity_id: 'DOCUMENT:not-a-uuid' }],
  ['inconsistent waiting evidence', { current_waiting_for_web: false }],
  ['unavailable cannot be positive', { availability: 'SOURCE_UNAVAILABLE', current_waiting_for_web: true,
    submitted_at: null, document_version_at_record: null }],
  ['unverified source', { source: 'scan_readiness' }],
  ['wrong effect semantics', { stock_effect: 'DECREASE' }],
  ['delivery claim', { semantics: 'DELIVERED_ACK' }],
  ['malformed waiting flag', { current_waiting_for_web: 'true' }],
  ['missing submission proof', { submitted_at: null }],
  ['future submission version', { document_version_at_record: 4 }],
])('%s is withheld as handoff evidence while SCANNING keeps its display-only label', async (_name, extra) => {
  const h = fixture(extra as Record<string, unknown>);
  await mount(h);
  expect(await getDocumentWebHandoff(h)).toBeUndefined();
  expect(text()).toContain('Chờ xử lý trên Web');
});

test.each([
  ['SOURCE_UNAVAILABLE', null],
  ['NOT_ESTABLISHED', false],
])('%s retains neutral handoff evidence independently of the SCANNING label', async (availability, waitingForWeb) => {
  const h = fixture({ availability, current_waiting_for_web: waitingForWeb,
    submitted_at: null, document_version_at_record: null });
  await mount(h);
  expect(await getDocumentWebHandoff(h)).toMatchObject({ availability, waitingForWeb });
  expect(text()).toContain('Chờ xử lý trên Web');
});

test('POSTED event wins over any older handoff and actor remains the explicit event actor', async () => {
  await mount(fixture({ canonical_status: 'POSTED', current_waiting_for_web: false }, { status: 'POSTED' }));
  expect(text()).toContain('Đã ghi sổ'); expect(text()).not.toContain('Chờ xử lý trên Web');
  expect(section('P08.detail.info')).toContain('Poster B');
});

test('verified current POSTED wins on the latest activity without rewriting raw SCANNING evidence', async () => {
  const h = fixture({ canonical_status: 'POSTED', current_waiting_for_web: false });
  await mount(h);
  expect(text()).toContain('Đã ghi sổ'); expect(text()).not.toContain('Chờ xử lý trên Web');
  const d = await h.api.detail('DOCUMENT:' + id(9), 'DOCUMENT:' + id(10));
  expect(d.data.selectedActivity?.status).toBe('SCANNING');
});
