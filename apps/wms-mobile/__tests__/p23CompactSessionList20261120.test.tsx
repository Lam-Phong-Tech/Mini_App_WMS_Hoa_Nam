/** Offline canonical rows only; no Web's sample batch numbers or live requests. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {P23SessionCard, P23CaseCard, P23ListFilters, P23Tabs,p23SessionDayGroups,P23Status} from '../src/features/history/P23Presentation';
import {Input} from '../src/ui/Input';
import {AppIcon} from '../src/ui/AppIcon';
import {View,StyleSheet} from 'react-native';
import {colors} from '../src/theme/tokens';
import type {ScanSessionRow} from '../src/services/wms/linkedHistoryRead';

const id = (n: number) => `23000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n = 1): ScanSessionRow => ({
  id: id(n), number: null, sourceType: 'COMPONENT_ISSUE_DOCUMENT', status: null,
  createdAt: '2026-11-19T13:49:11Z', startedAt: null, endedAt: null,
  counts: {accepted: null, duplicate: 0, explicitRejected: 0, issuedQuantity: null},
});
let tree: Renderer.ReactTestRenderer;
const plain = (node: any): string => typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(plain).join('') : plain(node?.children ?? []);
const text = () => plain(tree.toJSON());
const render = (element: React.ReactElement) => act(async () => {tree = Renderer.create(<ThemeProvider>{element}</ThemeProvider>);});
afterEach(async () => {if (tree) await act(async () => tree.unmount());});

test('component scan-session card keeps the source label and uses the semantic warranty glyph in the reference type header', async () => {
  await render(<P23SessionCard row={row()} onOpen={jest.fn()}/>);
  const glyphs=tree.root.findAllByType(AppIcon).map(n=>n.props.name);
  expect(glyphs).toContain('wrench');
  expect(text()).toContain('Xuất linh kiện');
});

test('day groups use qualified creation dates, keep original canonical order and label counts as loaded rows only',()=>{
 const a=row(1),b=row(2),c={...row(3),createdAt:'2026-11-20T13:49:11Z'},unknown={...row(4),createdAt:null};
 const input=[a,b,c,unknown,a];const before=JSON.stringify(input),groups=p23SessionDayGroups(input);
 expect(groups.flatMap(g=>g.rows)).toEqual(input);expect(JSON.stringify(input)).toBe(before);
 expect(groups.map(g=>g.rows.length)).toEqual([2,1,1,1]);
 expect(groups[0].label).toBe('Ngày tạo 19/11/2026');expect(groups[2].label).toBe('Chưa ghi nhận ngày tạo');
 expect(new Set(groups.map(g=>g.key)).size).toBe(groups.length);
});

test('owner document SCANNING is the waiting-web warning without rewriting the session status or its value',async()=>{
 await render(<P23Status value="SCANNING" displayLabel="Phiếu: Chờ xử lý trên Web" documentStatus listReference/>);
 const paint=tree.root.findAllByType(View).map(n=>StyleSheet.flatten(n.props.style)).find(s=>s?.backgroundColor);
 expect(paint?.backgroundColor).toBe(colors.warningSoft);expect(tree.root.findByType(P23Status).props.value).toBe('SCANNING');
 expect(text()).toContain('Phiếu: Chờ xử lý trên Web');
});

test('unnumbered canonical session uses the approved LS date/time display alias; UUID stays accessible and tap opens the original', async () => {
  const source = row(), before = JSON.stringify(source), open = jest.fn();
  await render(<P23SessionCard row={source} onOpen={open}/>);
  expect(text()).toContain('LS-20261119');
  expect(text()).toContain('#204911');
  expect(text()).not.toContain(source.id);
  expect(text()).not.toMatch(/PQ-202609|Phiên quét mã|Minh Anh/);
  const card = tree.root.findAll(n => n.props.testID === 'P23.session.' + source.id && typeof n.props.onPress === 'function')[0];
  expect(card.props.accessibilityHint).toContain(source.id);
  expect(card.props.accessibilityHint).toContain('nhãn hiển thị');
  await act(async () => card.props.onPress());expect(open).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(source)).toBe(before);
  expect(text()).toContain('Xuất linh kiện');expect(text()).toContain('Lượt đã ghi nhận — · Trùng —');
  expect(text()).not.toContain('Đã xuất');
});

test('two identical date aliases retain distinct canonical destinations, never time-derived identity', async () => {
  const a = row(1), b = row(2), openA = jest.fn(), openB = jest.fn();
  await render(<><P23SessionCard row={a} onOpen={openA}/><P23SessionCard row={b} onOpen={openB}/></>);
  for (const value of [a, b]) {
    const card = tree.root.findAll(n => n.props.testID === 'P23.session.' + value.id && typeof n.props.onPress === 'function')[0];
    expect(card.props.accessibilityHint).toContain(value.id);
    await act(async () => card.props.onPress());
  }
  expect(openA).toHaveBeenCalledTimes(1);expect(openB).toHaveBeenCalledTimes(1);
  expect(text().match(/LS-20261119/g)).toHaveLength(2);
});

test.each([null, '2026-11-19 13:49:11', '2026-02-30T13:49:11Z'])('unverified creation time never produces date/clock aliases: %s', async createdAt => {
  await render(<P23SessionCard row={{...row(), createdAt}} onOpen={jest.fn()}/>);
  expect(text()).toContain('Phiên chưa có mã');
  expect(text()).toContain('Thời gian chưa xác minh');
  expect(text()).not.toMatch(/#\d{6}|LS-\d{8}/);
});

test('published custom batch number remains exact, separate from the creation-time badge and original UUID', async () => {
  await render(<P23SessionCard row={{...row(), number: 'BATCH-CUSTOM-0007'}} onOpen={jest.fn()}/>);
  expect(text()).toContain('BATCH-CUSTOM-0007');
  expect(text()).not.toContain('LS-20261119');
  expect(tree.root.findAllByType(Text).some(n => plain(n.children) === id(1))).toBe(false);
});

test.each([
  ['2026-11-19T14:51:10Z', 'LS-20261119', '#215110'],
  ['2026-11-19T13:49:02Z', 'LS-20261119', '#204902'],
  ['2026-11-19T18:02:03Z', 'LS-20261120', '#010203'],
])('UUID-valued batch code gets the existing Vietnam date/time convention only: %s', async (createdAt, code, badge) => {
  const source={...row(), number:id(1), createdAt}, original=JSON.stringify(source);
  await render(<P23SessionCard row={source} onOpen={jest.fn()}/>);
  expect(text()).toContain(code);expect(text()).toContain(badge);expect(text()).not.toContain(id(1));
  expect(JSON.stringify(source)).toBe(original);
});

test('top timestamp distinguishes verified start/end from creation without fabricating an end', async () => {
  await render(<P23SessionCard row={{...row(), startedAt: '2026-11-19T14:00:00Z', endedAt: '2026-11-19T14:15:00Z'}} onOpen={jest.fn()}/>);
  expect(text()).toContain('19/11/2026 21:00–21:15');
  await act(async () => tree.update(<ThemeProvider><P23SessionCard row={row()} onOpen={jest.fn()}/></ThemeProvider>));
  expect(text()).toContain('Tạo lúc 20:49');
  expect(text()).not.toContain('21:15');
});

test('compact controls retain source total6459 and exact filter keys without sample tabs or implicit requests', async () => {
  const query = jest.fn(), submit = jest.fn(), choose = jest.fn(), dates = jest.fn(), filter = jest.fn(), reload = jest.fn();
  await render(<P23ListFilters keyword="" placeholder="Tìm mã phiên hoặc nguồn quét" searchLabel="Mã phiên quét hoặc nghiệp vụ"
    onKeywordChange={query} onSubmit={submit} submitLabel="Áp dụng bộ lọc" onFilter={filter} filterLabel="Bộ lọc lịch sử"
    dateLabel="Tất cả ngày" dateButtonLabel="Bộ lọc ngày lịch sử" onDates={dates} total={6459}
    onReload={reload} tabs={<P23Tabs compact chips={[{key:'ALL',label:'Tất cả'}, {key:'COMPONENT_ISSUE_DOCUMENT',label:'Xuất linh kiện'}]}
      activeKey="ALL" onSelect={choose}/>}/>);
  expect(text()).toContain('6459 kết quả');expect(text()).not.toContain('8 kết quả');
  expect(text()).not.toContain('Phiên quét mã');
  for (const fn of [query,submit,choose,dates,filter,reload]) expect(fn).not.toHaveBeenCalled();
  await act(async()=>tree.root.findByType(Input).props.onChangeText('canonical query'));
  expect(query).toHaveBeenCalledWith('canonical query');expect(submit).not.toHaveBeenCalled();
  await act(async()=>tree.root.findByType(Input).props.onSubmitEditing());expect(submit).toHaveBeenCalledTimes(1);
  for (const label of ['Xuất linh kiện','Bộ lọc ngày lịch sử','Bộ lọc lịch sử','Tải lại dữ liệu']) {
    const button=tree.root.findAll(n=>n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0];
    await act(async()=>button.props.onPress());
  }
  expect(choose).toHaveBeenCalledWith('COMPONENT_ISSUE_DOCUMENT');
  expect(dates).toHaveBeenCalledTimes(1);expect(filter).toHaveBeenCalledTimes(1);expect(reload).toHaveBeenCalledTimes(1);
});

test('warranty case card adds its existing wrench while preserving BH code, fields and canonical case action', async () => {
  const source={warranty_case_id:id(8),warranty_case_code:'BH-20261119214859',version:1,status:'RETURNED' as const,
    sku_name:'Sản phẩm từ owner',serial_number:'SERIAL-FROM-OWNER',created_at:'2026-11-19T14:48:59Z'};
  const original=JSON.stringify(source), open=jest.fn();
  await render(<P23CaseCard row={source} onOpen={open}/>);
  expect(tree.root.findAllByType(AppIcon).some(n=>n.props.name==='wrench')).toBe(true);
  expect(text()).toContain('BH-20261119');expect(text()).toContain('#214859');expect(text()).not.toContain('LS-');
  expect(text()).toContain(source.sku_name);expect(text()).toContain(source.serial_number);
  expect(text()).toContain('Đã trả khách');expect(text()).toContain('19/11/2026 21:48:59');
  const card=tree.root.findAll(n=>n.props.testID==='P23.case.'+id(8)&&typeof n.props.onPress==='function')[0];
  await act(async()=>card.props.onPress());expect(open).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(source)).toBe(original);
});
