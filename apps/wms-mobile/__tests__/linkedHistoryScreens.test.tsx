jest.mock('../src/services/wms/linkedHistoryRead', () => ({
  createLinkedHistoryRead: jest.fn(),
}));
jest.mock('../src/services/wms/p09Warranty', () => ({
  ...jest.requireActual('../src/services/wms/p09Warranty'),
  createP09Service: jest.fn(),
}));
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { P21ResumeScreen } from '../src/features/warranty/P21ResumeScreen';
import { P23WarrantySessionsScreen } from '../src/features/history/P23WarrantySessionsScreen';
import {P23SessionCard} from '../src/features/history/P23Presentation';
import {P23Tabs} from '../src/features/history/P23Presentation';
import {P08FilterDialog} from '../src/features/history/P08FilterDialog';
import {RecordTimeBadge} from '../src/ui/RecordTimeBadge';
import { createLinkedHistoryRead } from '../src/services/wms/linkedHistoryRead';
import { createP09Service } from '../src/services/wms/p09Warranty';
import { AppProviders } from '../src/app/App';
import { HistoryHubScreen } from '../src/features/history/HistoryHubScreen';
import { TextInput, ScrollView } from 'react-native';
import { AppError } from '../src/errors/AppError';
import { clearSession, setSession } from '../src/auth/session';
import {
  createStorage,
  createMemoryBackend,
  setAppStorageForTesting,
} from '../src/storage/storage';
import {
  context as sourceContext,
  id,
  caseRow,
  deferred,
} from './fixtures/p09Mock';
const context = () => {
  const c = sourceContext();
  return { session: c.session, user: c.user };
};
let tree: Renderer.ReactTestRenderer, api: any, warranty: any;
const render = async (node: React.ReactElement) =>
  act(async () => {
    tree = Renderer.create(<AppProviders>{node}</AppProviders>);
  });
function content(node: any): string {
  return node == null
    ? ''
    : typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : Array.isArray(node)
    ? node.map(content).join('')
    : content(node.children);
}
const text = () => content(tree.toJSON());
const press = async (label: string) =>
  act(async () =>
    tree.root
      .findAll(
        n =>
          typeof n.props.onPress === 'function' &&
          (n.props.accessibilityLabel === label || n.props.label === label),
      )[0]
      .props.onPress(),
  );
beforeEach(() => {
  jest.clearAllMocks();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession(context().session!);
  api = {
    scopeKey: () => 'verified-scope',
    tasks: jest.fn(),
    task: jest.fn(),
    taskRequest: jest.fn(),
    sessions: jest.fn(),
    session: jest.fn(),
  };
  warranty = {
    contextKey: () => 'verified-scope',
    list: jest.fn(),
    detail: jest.fn(),
    events: jest.fn(),
  };
  (createLinkedHistoryRead as jest.Mock).mockReturnValue(api);
  (createP09Service as jest.Mock).mockReturnValue(warranty);
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  clearSession();
});

test('P23 projected badge cannot enable an unsupported ALL-source status filter',async()=>{
  api.sessions.mockResolvedValue({items:[{id:id(1),status:'COMPLETED',sourceType:'LOOKUP',counts:{total:1,accepted:1,duplicate:0}}],total:1,availableTotal:1,hasMore:false,nextCursor:null});
  await render(<P23WarrantySessionsScreen context={context()} kind="sessions" onBack={()=>{}} onComponents={()=>{}}/>);
  await press('Bộ lọc lịch sử');
  const modal=tree.root.findAllByType(P08FilterDialog).find(n=>n.props.sessionLayout)!;
  expect(modal.props.statusOptions).toEqual([]);
  expect(modal.props.filters).toEqual({date_mode:'ALL',status:undefined});
  const before=api.sessions.mock.calls.length;
  await act(async()=>modal.props.onCancel());
  expect(api.sessions).toHaveBeenCalledTimes(before);
});

test('P23 explicit scoped status reaches server and changing source resets it atomically',async()=>{
  api.sessions.mockImplementation(async (q:any)=>({items:[],total:0,availableTotal:0,hasMore:false,nextCursor:null,
    sessionStatusOptions:q.source_type==='LOOKUP'?['COMPLETED']:[]}));
  await render(<P23WarrantySessionsScreen context={context()} kind="sessions" onBack={()=>{}} onComponents={()=>{}}/>);
  const sources=()=>tree.root.findAllByType(P23Tabs).find(n=>n.props.chips.some((c:any)=>c.key==='LOOKUP'))!;
  await act(async()=>sources().props.onSelect('LOOKUP'));
  await press('Bộ lọc lịch sử, đang áp dụng');
  const modal=()=>tree.root.findAllByType(P08FilterDialog).find(n=>n.props.sessionLayout)!;
  await act(async()=>modal().props.onApply({status:'COMPLETED',date_mode:'ALL'}));
  expect(api.sessions.mock.calls.at(-1)[0]).toMatchObject({source_type:'LOOKUP',status:'COMPLETED',date_mode:'ALL',page:1});
  expect(api.sessions.mock.calls.at(-1)[0]).not.toHaveProperty('from');
  await act(async()=>sources().props.onSelect('ALL'));
  expect(api.sessions.mock.calls.at(-1)[0]).toMatchObject({date_mode:'ALL',page:1});
  expect(api.sessions.mock.calls.at(-1)[0]).not.toHaveProperty('status');
  expect(api.sessions.mock.calls.at(-1)[0]).not.toHaveProperty('source_type');
});

test('P23 keeps only same-owner source capabilities during a pending status change and ignores the old response',async()=>{
  const pending=deferred<any>();
  api.sessions.mockImplementation(async(q:any)=>q.status==='COMPLETED'?pending.promise:
    {items:[],total:0,availableTotal:0,hasMore:false,nextCursor:null,sessionStatusOptions:q.source_type==='LOOKUP'?['COMPLETED']:[]});
  await render(<P23WarrantySessionsScreen context={context()} kind="sessions" onBack={()=>{}} onComponents={()=>{}}/>);
  const source=()=>tree.root.findAllByType(P23Tabs).find(n=>n.props.chips.some((c:any)=>c.key==='LOOKUP'))!;
  const modal=()=>tree.root.findAllByType(P08FilterDialog).find(n=>n.props.sessionLayout)!;
  await act(async()=>source().props.onSelect('LOOKUP'));
  await press('Bộ lọc lịch sử, đang áp dụng');
  await act(async()=>modal().props.onApply({date_mode:'ALL',status:'COMPLETED'}));
  await press('Bộ lọc lịch sử, đang áp dụng');
  expect(modal().props.statusOptions).toContain('COMPLETED');
  await act(async()=>modal().props.onApply({date_mode:'ALL'}));
  await act(async()=>pending.resolve({items:[],total:99,availableTotal:99,hasMore:false,nextCursor:null,sessionStatusOptions:['COMPLETED']}));
  expect(text()).toContain('0 kết quả');expect(text()).not.toContain('99 kết quả');
  await act(async()=>source().props.onSelect('ALL'));
  expect(modal().props.statusOptions).toEqual([]);
});

test('P23 network error and retained-data notice are visible in the fixed dock, above long results',async()=>{
  api.sessions.mockResolvedValue({items:[{id:id(1),status:'COMPLETED',sourceType:'LOOKUP',counts:{total:1,accepted:1,duplicate:0}}],total:1,availableTotal:1,hasMore:false,nextCursor:null});
  await render(<P23WarrantySessionsScreen context={context()} kind="sessions" onBack={()=>{}} onComponents={()=>{}}/>);
  api.sessions.mockRejectedValueOnce(new AppError({kind:'network',message:'READ_NETWORK_FAILURE'}));
  await press('Tải lại dữ liệu');
  const dock=tree.root.findByProps({testID:'P23.dock'});
  expect(content(dock)).toContain('READ_NETWORK_FAILURE');
  expect(content(dock)).toContain('Đang giữ kết quả của lần đọc trước.');
});

test('P23 observed source choices survive empty filters and clear for a different read owner',async()=>{
 let owner='SOURCE_OWNER_A';api.scopeKey=()=>owner;
 api.sessions.mockImplementation(async(q:any)=>({items:owner==='SOURCE_OWNER_A'&&!q.keyword?
  [{id:id(1),sourceType:'INBOUND',counts:{total:1,accepted:1,duplicate:0}},{id:id(2),sourceType:'OUTBOUND',counts:{total:1,accepted:1,duplicate:0}},
   {id:id(3),sourceType:'S'.repeat(51),counts:{total:1,accepted:1,duplicate:0}}]:[],
  total:owner==='SOURCE_OWNER_A'&&!q.keyword?3:0,availableTotal:owner==='SOURCE_OWNER_A'&&!q.keyword?3:0,hasMore:false,nextCursor:null}));
 const screen=()=> <AppProviders><P23WarrantySessionsScreen context={context()} kind="sessions" onBack={()=>{}} onComponents={()=>{}}/></AppProviders>;
 await act(async()=>{tree=Renderer.create(screen());});
 const sources=()=>tree.root.findAllByType(P23Tabs).find(n=>n.props.chips.some((c:any)=>c.key==='LOOKUP'))!.props.chips.map((c:any)=>c.key);
 expect(sources()).toEqual(expect.arrayContaining(['INBOUND','OUTBOUND']));
 expect(sources()).not.toContain('S'.repeat(51)); // backend source_type max50, no invented alias.
 const input=tree.root.findAllByType(TextInput).find(n=>n.props.accessibilityLabel==='Mã phiên quét hoặc nghiệp vụ')!;
 await act(async()=>input.props.onChangeText('NO_MATCHING_SOURCE'));
 await press('Áp dụng bộ lọc');expect(text()).toContain('0 kết quả');
 expect(sources()).toEqual(expect.arrayContaining(['INBOUND','OUTBOUND']));
 owner='SOURCE_OWNER_B';await act(async()=>tree.update(screen()));
 expect(sources()).not.toContain('INBOUND');expect(sources()).not.toContain('OUTBOUND');
});

test.each(['warranty','sessions'] as const)('P23 %s keeps its search in a fixed dock and uses the requested list guidance',async kind=>{
  api.sessions.mockResolvedValue({items:[],total:0,availableTotal:0,hasMore:false,nextCursor:null});
  warranty.list.mockResolvedValue({items:[],meta:{total:0,page:1,per_page:20,last_page:1}});
  await render(<P23WarrantySessionsScreen context={context()} kind={kind} onBack={()=>{}} onComponents={()=>{}}/>);
  if(kind==='warranty')expect(text()).toContain('Mở hồ sơ để xem quá trình xử lý và linh kiện đã xuất.');
  // P23.S03 final-a23199ef8256 renders this guidance above its fixed search.
  else expect(text()).toContain('Phiên quét và kết quả chứng từ là hai thông tin riêng biệt.');
  expect(tree.root.findAllByType(TextInput).some(n=>n.props.accessibilityLabel===(kind==='warranty'?'Mã hồ sơ hoặc serial':'Mã phiên quét hoặc nghiệp vụ'))).toBe(true);
  const scroll=tree.root.findAllByType(ScrollView).find(n=>n.props.testID==='History.scroll')!;
  expect(scroll.findAllByType(TextInput)).toHaveLength(0);
});
test('P21 empty page with positive source total is not no-work; never exposes RECORD', async () => {
  api.tasks.mockResolvedValue({
    items: [],
    total: 4,
    hasMore: false,
    nextPage: null,
  });
  await render(
    <P21ResumeScreen
      context={context()}
      onBack={() => {}}
      onOpenResult={() => {}}
    />,
  );
  expect(text()).toContain('Trang rỗng nhưng tổng nguồn còn dữ liệu');
  expect(text()).not.toContain('Chưa có công việc');
  expect(api.taskRequest).not.toHaveBeenCalled();
});
test('P21 existing result opens exact business UUID, not staging or document number', async () => {
  const row = {
    id: id(8),
    caseId: id(4),
    scanSessionId: id(9),
    version: 2,
    businessId: id(11),
    businessVersion: 3,
    canOpenBusiness: true,
    policy: 'OPEN_EXISTING_RESULT',
    quantity: null,
    codeCount: 600,
    number: 'XLK-offline',
  };
  api.tasks.mockResolvedValue({ items: [row], total: 1, hasMore: false });
  api.task.mockResolvedValue(row);
  const open = jest.fn();
  await render(
    <P21ResumeScreen
      context={context()}
      onBack={() => {}}
      onOpenResult={open}
    />,
  );
  await press('Xem checkpoint');
  expect(text()).toContain('Chưa xác minh linh kiện');
  await press('Mở phiếu đã ghi nhận');
  expect(open).toHaveBeenCalledWith(id(4), id(11));
});
test('P23 timeline failure stays local while case identity/current status remain visible', async () => {
  warranty.detail.mockResolvedValue({
    ...caseRow(),
    warranty_case_code: 'BH-offline',
  });
  warranty.events.mockRejectedValue(
    new AppError({
      kind: 'http',
      status: 503,
      message: 'Timeline chưa khả dụng',
    }),
  );
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="warranty"
      initialCaseId={id(4)}
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  expect(text()).toContain('BH-offline');
  expect(text()).toContain('Đã tiếp nhận');
  expect(text()).not.toContain('Trạng thái hiện tại: RECEIVED');
  expect(text()).toContain('Lỗi dòng thời gian: Timeline chưa khả dụng');
  expect(text()).not.toContain('Chưa có hồ sơ');
});
test('P23 collection and events keep distinct cursor identities and null issued quantity', async () => {
  api.sessions.mockResolvedValue({
    items: [
      {
        id: id(8),
        number: 'PQ-offline',
        sourceType: null,
        status: 'RESOLVED',
        createdAt: null,
        counts: { accepted: 0, duplicate: 0, explicitRejected: null },
      },
    ],
    total: null,
    availableTotal: 1,
    hasMore: true,
    nextCursor: 'collection-cursor',
  });
  api.session.mockResolvedValue({
    batch: {
      number: 'PQ-offline',
      status: null,
      startedAt: null,
      endedAt: null,
      counts: {
        total: 0,
        accepted: 0,
        duplicate: 0,
        explicitRejected: null,
        rejected: null,
        issuedQuantity: null,
      },
    },
    events: [
      { id: 'SCAN:' + id(90), status: 'RESOLVED', action: null, time: null },
    ],
    total: 2,
    hasMore: true,
    nextCursor: 'event-cursor',
  });
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="sessions"
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  expect(text()).toContain('Tổng phiên: —');
  await press('Xem thông tin phiên quét');
  await press('Thông tin kỹ thuật phiên quét');
  expect(text()).toContain('Linh kiện đã xuất—');
  const originalSession = await api.session.mock.results[0].value;
  api.session.mockResolvedValueOnce({
    ...originalSession,
    events: [
      { id: 'SCAN:' + id(91), status: 'REJECTED', action: null, time: null },
    ],
    hasMore: false,
    nextCursor: null,
  });
  await press('Trang sự kiện tiếp theo');
  expect(api.session.mock.calls.at(-1).slice(0, 2)).toEqual([
    id(8),
    'event-cursor',
  ]);
  expect(api.sessions).toHaveBeenCalledTimes(1);
  expect(text()).toContain('Đã phân giải');
  expect(text()).toContain('Bị từ chối');
});

test('P23 warranty timeline retains the first event and offers the returned-state server filter', async () => {
  const record = { ...caseRow(), warranty_case_id: id(4) };
  warranty.list.mockResolvedValue({
    items: [record],
    meta: { total: 1, hasMore: false, nextCursor: null, nextPage: null },
  });
  warranty.detail.mockResolvedValue(record);
  const event = (n: number) => ({
    event_id: id(n),
    warranty_case_id: id(4),
    actor: { user_id: null },
    message: 'Persisted event ' + n,
    event_at: null,
    from_status: null,
    to_status: 'CHECKING',
  });
  warranty.events.mockImplementation((_id: string, q: any) =>
    Promise.resolve({
      items: [event(q.cursor ? 61 : 60)],
      meta: {
        total: 2,
        hasMore: !q.cursor,
        nextCursor: q.cursor ? null : 'case-events-2',
        nextPage: null,
      },
    }),
  );
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="warranty"
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  await press('Đã trả khách');
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({
    page: 1,
    status: 'RETURNED',
  });
  await press('Xem quá trình bảo hành');
  await press('Trang tiếp theo');
  expect(warranty.events.mock.calls.at(-1)[1]).toMatchObject({
    cursor: 'case-events-2',
  });
  expect(text()).toContain('Persisted event 60');
  expect(text()).toContain('Persisted event 61');
  await press('Tải lại dữ liệu');
  expect(text()).toContain('Persisted event 60');
  expect(text()).toContain('Persisted event 61');
});


test('P23 retains collection pages and never dispatches an old cursor under a new filter', async () => {
  api.sessions.mockImplementation((q: any) =>
    Promise.resolve({
      items: [
        {
          id: id(q.cursor ? 82 : 81),
          number: q.cursor ? 'PQ-second' : 'PQ-first',
          sourceType: 'LOOKUP',
          status: 'COMPLETED',
          createdAt: null,
          counts: { accepted: 0, duplicate: 0, explicitRejected: null },
        },
      ],
      total: 2,
      availableTotal: 2,
      hasMore: !q.cursor,
      nextCursor: q.cursor ? null : 'collection-page-two',
      sessionStatusOptions:q.source_type==='LOOKUP'?['COMPLETED']:[],
    }),
  );
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="sessions"
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  await press('Tra cứu');
  await press('Trang tiếp theo');
  expect(text()).toContain('PQ-first');
  expect(text()).toContain('PQ-second');
  const before = api.sessions.mock.calls.length;
  await press('Bộ lọc lịch sử, đang áp dụng');
  await press('Hoàn tất');
  await press('Áp dụng');
  const calls = api.sessions.mock.calls.slice(before);
  expect(calls.length).toBeGreaterThan(0);
  for (const [query] of calls) {
    expect(query).toMatchObject({ page: 1, source_type:'LOOKUP',status: 'COMPLETED' });
    expect(query).not.toHaveProperty('cursor');
  }
});

test('P23 timeline keeps verified events during append failure and retries the original cursor', async () => {
  warranty.detail.mockResolvedValue({
    ...caseRow(),
    warranty_case_code: 'BH-retained',
  });
  let fail = true;
  warranty.events.mockImplementation((_id: string, q: any) => {
    if (q.cursor && fail)
      throw new AppError({
        kind: 'http',
        status: 503,
        message: 'Timeline temporarily unavailable',
      });
    return Promise.resolve({
      items: [
        {
          event_id: id(q.cursor ? 72 : 71),
          event_at: null,
          actor: { user_id: null },
          message: q.cursor ? 'Event second retained' : 'Event first retained',
        },
      ],
      meta: {
        total: 2,
        hasMore: !q.cursor,
        nextCursor: q.cursor ? null : 'original-event-cursor',
        nextPage: null,
      },
    });
  });
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="warranty"
      initialCaseId={id(4)}
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  await press('Trang tiếp theo');
  expect(text()).toContain('Timeline temporarily unavailable');
  expect(text()).toContain('BH-retained');
  expect(text()).toContain('Event first retained');
  fail = false;
  await press('Tải lại dữ liệu');
  expect(warranty.events.mock.calls.at(-1)[1]).toMatchObject({
    cursor: 'original-event-cursor',
  });
  expect(text()).toContain('Event first retained');
  expect(text()).toContain('Event second retained');
});


test('P23 meta timezone cannot silently assign a storage zone to naive persisted timestamps; qualified latest stays in detail', async () => {
  const source={
    id: id(8),
    number: 'PQ-offline',
    sourceType: null,
    status: null,
    createdAt: '2026-10-15 03:45:57',
    timezone: 'Asia/Ho_Chi_Minh',
    latestEvent: { occurredAt: '2026-10-15T03:45:57Z' },
    counts: { accepted: 0, duplicate: 0, explicitRejected: null },
  };
  api.sessions.mockResolvedValue({
    items: [source],
    total: 1,
    availableTotal: 1,
    hasMore: false,
  });
  api.session.mockResolvedValue({batch:source,latestEvent:source.latestEvent,events:[],total:0,availableTotal:0,hasMore:false,nextCursor:null,nextPage:null,meta:{}});
  await render(
    <P23WarrantySessionsScreen
      context={context()}
      kind="sessions"
      onBack={() => {}}
      onComponents={() => {}}
    />,
  );
  expect(text()).toContain('Thời gian chưa xác minh');
  const card=tree.root.findByType(P23SessionCard);
  expect(card.props.row.createdAt).toBe('2026-10-15 03:45:57');
  expect(card.findAllByType(RecordTimeBadge)).toHaveLength(0);
  expect(text()).not.toContain('PQ-20261015');
  expect(text()).not.toContain('15/10/2026 10:45:57');
  await press('Xem thông tin phiên quét');
  expect(api.session.mock.calls[0][0]).toBe(id(8));
  await press('Thông tin kỹ thuật phiên quét');
  expect(text()).toContain('Hoạt động mới nhất15/10/2026 10:45:57');
  expect(text()).not.toContain('PQ-20261015');
});

test('P23 compact controls clear query and filters independently', async () => {
  warranty.list.mockResolvedValue({items:[caseRow()],meta:{total:1,hasMore:false,nextCursor:null,nextPage:null}});
  await render(<P23WarrantySessionsScreen context={context()} kind="warranty" onBack={()=>{}} onComponents={()=>{}}/>);
  await press('Đã trả khách');
  const input=()=>tree.root.findAllByType(TextInput).find(node=>node.props.accessibilityLabel==='Mã hồ sơ hoặc serial')!;
  await act(async()=>input().props.onChangeText('SN-raw'));
  await press('Áp dụng bộ lọc');
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({search:'SN-raw',status:'RETURNED'});
  await press('Xóa từ khóa');
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({status:'RETURNED'});
  expect(warranty.list.mock.calls.at(-1)[0]).not.toHaveProperty('search');
  await act(async()=>input().props.onChangeText('SN-keep'));
  await press('Áp dụng bộ lọc');
  await press('Xóa bộ lọc');
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({search:'SN-keep'});
  expect(warranty.list.mock.calls.at(-1)[0]).not.toHaveProperty('status');
});

test('P23 expanded filter commits only Apply and Cancel keeps the previous owner query', async () => {
  warranty.list.mockResolvedValue({items:[caseRow()],meta:{total:1,hasMore:false,nextCursor:null,nextPage:null}});
  await render(<P23WarrantySessionsScreen context={context()} kind="warranty" onBack={()=>{}} onComponents={()=>{}}/>);
  await press('Bộ lọc lịch sử');
  const before=warranty.list.mock.calls.length;
  await press('Đang sửa chữa');
  expect(warranty.list).toHaveBeenCalledTimes(before);
  await press('Hủy');
  expect(warranty.list).toHaveBeenCalledTimes(before);
  await press('Bộ lọc lịch sử');
  await press('Chờ bàn giao');
  await press('Áp dụng');
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({status:'COMPLETED'});
  await press('Bộ lọc lịch sử, đang áp dụng');
  const committed=warranty.list.mock.calls.length;
  await press('Đặt lại');
  await press('Hủy');
  expect(warranty.list).toHaveBeenCalledTimes(committed);
  expect(warranty.list.mock.calls.at(-1)[0]).toMatchObject({status:'COMPLETED'});
});

test('locked hub preserves six exact GET-owner routes and returns to caller without a fake draft count', async () => {
  const open = jest.fn(),
    back = jest.fn();
  await render(
    <HistoryHubScreen onOpen={open} onBack={back} warehouseName="Kho TEST" />,
  );
  expect(text()).toContain('Xem lại công việc');
  expect(text()).toContain('KHO TEST');
  expect(text()).not.toContain('1 phiếu linh kiện');
  for (const [label, route] of [
    ['Lịch sử chung', { owner: 'P08', mode: 'records' }],
    ['Tổng hợp theo ngày', { owner: 'P08', mode: 'summary' }],
    [
      'Lịch sử nhập / xuất',
      { owner: 'P08', mode: 'records', source: 'DOCUMENT' },
    ],
    ['Lịch sử bảo hành', { owner: 'P23', kind: 'warranty' }],
    ['Lịch sử phiên quét', { owner: 'P23', kind: 'sessions' }],
  ] as const) {
    await press(label);
    expect(open).toHaveBeenLastCalledWith(route);
  }
  await press('Về Trang chủ');
  expect(back).toHaveBeenCalledTimes(1);
});
