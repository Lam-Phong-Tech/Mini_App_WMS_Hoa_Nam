import { createP06CatalogService } from '../src/services/wms/p06Catalog';
import { p06DocumentTarget } from '../src/features/lookup/p06LookupFlow';
import { mockId, p06MockHarness, p06MockEvents } from '../src/web/p06ReviewFixtures';
import type { ReadClient } from '../src/services/wms/readOnlyClient';
import type { RequestOptions } from '../src/api/client';

const CONTRACT = 'p06-component-issue-link-v1';
const HEADER = 'X-P06-Timeline-Link-Contract';
const identity = { type: 'SKU' as const, id: mockId(100) };
const link = () => ({ kind: 'COMPONENT_ISSUE_DOCUMENT', id: mockId(800), warranty_case_id: mockId(801), warehouse_id: mockId(3),
  number: 'CID-20261107-001', number_status: 'RECORDED', current_status: 'POSTED', can_open: true, identity_source: 'PERSISTED_STOCK_MOVEMENT_SOURCE' });

function harness(change: (body: any) => void = () => {}, claimed = true) {
  const h = p06MockHarness();
  const client: ReadClient = {
    async get<T>(path: string, options?: Omit<RequestOptions, 'path' | 'method'>) {
      const response = await h.client.get<any>(path, options);
      if (path.endsWith('/timeline')) {
        if (claimed) {
          response.data.meta.timeline_link_contract = CONTRACT;
          response.data.meta.component_issue_links = { supported: true, read_permitted: true, target_owner: 'P20', owner_revalidation_required: true };
          response.data.data.forEach((event: any) => Object.assign(event, { component_issue_link: null, component_issue_link_status: 'NOT_APPLICABLE' }));
          Object.assign(response.data.data[0], { source: 'LEDGER', event_type: 'COMPONENT_ISSUE', signed_quantity: -2, quantity_applicability: 'STOCK_DELTA',
            document: null, component_issue_link: link(), component_issue_link_status: 'AVAILABLE' });
        }
        change(response.data);
      }
      return response as { status: number; data: T };
    },
  };
  return { ...h, service: createP06CatalogService(client, h.readSession, () => true) };
}

test('timeline alone negotiates exact CID and preserves its P20 namespace', async () => {
  const h = harness();
  const c = (await h.service.context()).data;
  await h.service.detail(c, identity);
  const timeline = await h.service.timeline(c, identity);
  expect(h.calls.filter(v => !v.path.endsWith('/timeline')).every(v => !Object.hasOwn(v.options?.headers ?? {}, HEADER))).toBe(true);
  expect(h.calls.at(-1)?.options?.headers?.[HEADER]).toBe(CONTRACT);
  expect(p06DocumentTarget(timeline.data[0])).toEqual({ owner: 'P20', id: mockId(800), caseId: mockId(801), type: 'COMPONENT_ISSUE_DOCUMENT' });
  expect(timeline.data[0].document).toBeNull();
});

test('new FE accepts old BE without a claimed extension and keeps existing events', async () => {
  const h = harness(() => {}, false);
  const c = (await h.service.context()).data;
  const timeline = await h.service.timeline(c, identity);
  expect(timeline.data).toHaveLength(20);
  expect(timeline.data.every(v => p06DocumentTarget(v)?.owner !== ('P20' as string))).toBe(true);
});

test.each([
  (b: any) => { b.meta.timeline_link_contract = 'unknown'; },
  (b: any) => { delete b.meta.component_issue_links; },
  (b: any) => { b.meta.component_issue_links.read_permitted = false; },
  (b: any) => { b.data[0].component_issue_link.warehouse_id = mockId(999); },
  (b: any) => { b.data[0].component_issue_link.warranty_case_id = 'CID-not-case'; },
  (b: any) => { b.data[0].component_issue_link.id = 'CID-number'; },
  (b: any) => { b.data[0].component_issue_link.kind = 'issue'; },
  (b: any) => { b.data[0].component_issue_link.current_status = 'DRAFT'; },
  (b: any) => { b.data[0].component_issue_link.identity_source = 'SKU_MATCH'; },
  (b: any) => { b.data[0].component_issue_link_status = 'FORBIDDEN'; },
  (b: any) => { b.data[0].source = 'WARRANTY'; b.data[0].signed_quantity = null; b.data[0].quantity_applicability = 'NOT_APPLICABLE'; },
  (b: any) => { delete b.data[0].component_issue_link_status; },
])('rejects malformed or cross-scope claimed component extension %#', async change => {
  const h = harness(change);
  const c = (await h.service.context()).data;
  await expect(h.service.timeline(c, identity)).rejects.toMatchObject({ kind: 'parse' });
});

test('denied component links retain ledger event without a P20 target', async () => {
  const h = harness(b => {
    b.meta.component_issue_links.read_permitted = false;
    b.data[0].component_issue_link = null;
    b.data[0].component_issue_link_status = 'FORBIDDEN';
  });
  const c = (await h.service.context()).data;
  const timeline = await h.service.timeline(c, identity);
  expect(timeline.data[0].signed_quantity).toBe(-2);
  expect(p06DocumentTarget(timeline.data[0])).toBeUndefined();
});

test('unclaimed injected component fields cannot create a P20 link', async () => {
  const h = harness(b => { b.data[0].component_issue_link = link(); b.data[0].component_issue_link_status = 'AVAILABLE'; }, false);
  const c = (await h.service.context()).data;
  await expect(h.service.timeline(c, identity)).rejects.toMatchObject({ kind: 'parse' });
});

test('existing receipt/issue/warranty owner dispatch remains unchanged', () => {
  const event = p06MockEvents()[0];
  for (const [type, owner] of [['receipt', 'P12'], ['issue', 'P12'], ['WARRANTY_CASE', 'P09']]) {
    expect(p06DocumentTarget({ ...event, document: { id: mockId(900), type, number: 'original', current_status: 'POSTED', can_open: true } }))
      .toEqual({ owner, id: mockId(900), type });
  }
});

test('a component event never falls through to a legacy outbound document target', () => {
  const event = { ...p06MockEvents()[0], event_type: 'COMPONENT_ISSUE', signed_quantity: -2,
    document: { id: mockId(900), type: 'issue', number: 'CID-like-number', current_status: 'POSTED', can_open: true } };
  expect(p06DocumentTarget(event)).toBeUndefined();
});
