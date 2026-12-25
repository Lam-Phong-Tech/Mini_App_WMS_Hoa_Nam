import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ScrollView, Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {WarrantyCaseDetail} from '../src/features/warranty/WarrantyCaseDetail';
import {p09CommandOwner} from '../src/features/warranty/p09Controller';
import {Button} from '../src/ui/Button';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {caseRow, envelope, harness, id, pageMeta, receipt} from './fixtures/p09Mock';

let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => setAppStorageForTesting(createStorage(createMemoryBackend())));
afterEach(async () => {if (tree) await act(async () => tree!.unmount()); tree = undefined;});
const product = 'Khoan búa dùng pin không chổi than – DCZC04-24 (EM/FK/Z)\n' + 'Sản phẩm TEST 長🙂 '.repeat(12);
const note = ('QA_R2_20261118; Ho so kiem thu phan mem tren DEVTEST;\n' +
  'khong giao thiet bi that, khong xac nhan phan cung. '.repeat(12)).trim();
const customer = 'Nhà phân phối Hoa Nam Miền Bắc\n' + 'Tên khách hàng TEST 長🙂 '.repeat(5);
const serial = 'SN-' + 'TEST-LONG-'.repeat(12);
const caseCode = 'BH-20261118135531-TEST-LONG-IDENTIFIER';
const actor = ('Kỹ thuật viên TEST ' + 'Tên người thực hiện 長🙂 '.repeat(5)).trim();

async function result(status: 'CHECKING' | 'COMPLETED' | 'RETURNED', redacted = false, componentCount: 0 | 1 = 0,
  navigation: {onBack(): void; onReturnToList?(): void} = {onBack() {}}) {
  const row = {...caseRow(), status, version: 3, sku_name: product, free_text_redacted: redacted,
    customer_name: customer, serial_number: serial, warranty_case_code: caseCode,
    updated_at: '2026-11-18T07:15:00Z',
    handover: status === 'RETURNED' ? {contract: 'p09-warranty-handover-v1' as const,
      receiver: 'QA_R2_20261118', receiver_masked: false, handover_date: '2026-10-20', handover_checked: true,
      note: redacted ? null : note, note_redacted: redacted, returned_at: '2026-11-18T04:15:00Z',
      returned_at_source: 'warranty_case.returned_at_server_time' as const} : undefined};
  const h = harness(options => options.method === 'PATCH'
    ? envelope({receipt: receipt('SUCCEEDED', {operation: 'UPDATE', request_id: options.headers?.['X-Request-ID'], version: 3, status})})
    : options.path.endsWith('/' + id(4)) ? envelope(row)
    : options.path.endsWith('/events') ? envelope([{event_id: id(90), warranty_case_id: id(4),
      actor: {user_id: id(1), display_name: actor}, event_at: row.updated_at,
      from_status: null, to_status: status, message: null, message_redacted: false}], {...pageMeta, total: 1})
    : options.path.endsWith('/component-issues')
      ? envelope(componentCount ? [{component_issue_document_id: id(99), warranty_case_id: id(4),
          status: 'POSTED', can_open: false, detail_url: null}] : [], {...pageMeta, total: componentCount})
      : envelope([], {...pageMeta, total: 0}));
  await p09CommandOwner(h.service).confirm(() => status === 'RETURNED'
    ? h.service.prepareHandover({...row, status: 'COMPLETED', version: 2},
      {receiver: 'QA_R2_20261118', handover_date: '2026-10-20', handover_checked: true, note})
    : h.service.prepareUpdate({...row, status: status === 'CHECKING' ? 'RECEIVED' : 'REPAIRING', version: 2}, {status, note}));
  expect(p09CommandOwner(h.service).snapshot().phase).toBe('succeeded');
  await act(async () => {tree = Renderer.create(<AppProviders><WarrantyCaseDetail service={h.service}
    warrantyCase={row} onBack={navigation.onBack} onReturnToList={navigation.onReturnToList} /></AppProviders>);});
  return h;
}

test.each(['CHECKING', 'COMPLETED', 'RETURNED'] as const)('long result %s exposes every value, including full customer, identifiers and TEST disclaimer, as selectable unbounded text', async status => {
  const h = await result(status);
  expect(tree!.root.findAll(node => node.props.testID === 'P09.S04').length).toBeGreaterThan(0);
  for (const value of [customer, serial, caseCode, actor, product, note]) {
    const visible = tree!.root.findAllByType(NativeText).find(node => node.props.children === value && node.props.selectable);
    expect(visible).toBeDefined();
    // This is the rendered text contract, not a source/style snapshot. A full
    // string in React props with a finite native line clamp still hides content.
    expect(visible!.props.numberOfLines ?? 0).toBe(0);
    let parent = visible!.parent, inScroll = false;
    while (parent) {
      expect(parent.props.importantForAccessibility).not.toBe('no-hide-descendants');
      if (parent.type === ScrollView) inScroll = true;
      parent = parent.parent;
    }
    expect(inScroll).toBe(true);
  }
  const allValues = tree!.root.findAllByType(NativeText).filter(node => node.props.selectable);
  expect(allValues).toHaveLength(9);
  expect(allValues.every(node => !node.props.numberOfLines)).toBe(true);
  expect(tree!.root.findAllByType(Button).map(node => node.props.label)).toEqual(
    expect.arrayContaining(['Xem hồ sơ', 'Về danh sách bảo hành']));
  expect(h.calls.filter(call => call.method === 'PATCH')).toHaveLength(1);
});

test('result note still respects the current authoritative free-text redaction', async () => {
  await result('RETURNED', true);
  const output = JSON.stringify(tree!.toJSON());
  expect(output).toContain('Nội dung được ẩn theo quyền');
  expect(output).not.toContain('khong giao thiet bi that');
});

test.each([0, 1] as const)('complete component result with %i posted issues distinguishes verified zero from unknown quantity', async componentCount => {
  await result('CHECKING', false, componentCount);
  const output = JSON.stringify(tree!.toJSON());
  if (componentCount === 0) {
    expect(output).toContain('0 linh kiện');
    expect(output).not.toContain('0 phiếu · Chưa có dữ liệu số lượng');
  } else {
    expect(output).toContain('1 phiếu · Chưa có dữ liệu số lượng');
    expect(output).not.toContain('0 linh kiện');
  }
});

test.each([false, true])('explicit warranty list action does not invoke the document caller after acknowledged result=%s', async acknowledged => {
  const callerBack = jest.fn(), warrantyList = jest.fn();
  const h = await result('COMPLETED', false, 0, {onBack: callerBack, onReturnToList: warrantyList});
  async function press(label: string) {
    const buttons = tree!.root.findAllByType(Button).filter(n => n.props.label === label);
    expect(buttons).toHaveLength(1);
    await act(async () => {buttons[0].props.onPress();});
  }
  if (acknowledged) {
    await press('Xem hồ sơ');
    expect(callerBack).not.toHaveBeenCalled();
    expect(warrantyList).not.toHaveBeenCalled();
  }
  await press('Về danh sách bảo hành');
  expect(warrantyList).toHaveBeenCalledTimes(1);
  expect(callerBack).not.toHaveBeenCalled();
  expect(h.calls.filter(call => call.method === 'PATCH')).toHaveLength(1);
});
