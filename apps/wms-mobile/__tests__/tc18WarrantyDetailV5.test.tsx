import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { P09Card, P09Hero, P09Value, P09Action } from '../src/features/warranty/P09Presentation';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { harness, envelope, caseRow, pageMeta, id } from './fixtures/p09Mock';

let tree: Renderer.ReactTestRenderer;
const content = (node: Renderer.ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(content).join(' ');
beforeEach(() => setAppStorageForTesting(createStorage(createMemoryBackend())));
afterEach(async () => { if (tree) await act(() => tree.unmount()); });

it('TC_UAT_18: gates handover shortcut to COMPLETED and uses Xem tất cả in info tab', async () => {
  const checkingRow = { ...caseRow(), status: 'CHECKING' as const, serial_number: 'SER-EXACT', confirmed_defect: 'Persisted diagnosis', accessories_received: 'Persisted accessory' };
  const hChecking = harness(o => o.path.endsWith('/'+id(4)) ? envelope(checkingRow) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => { tree = Renderer.create(<AppProviders><WarrantyCaseDetail service={hChecking.service} warrantyCase={checkingRow} onBack={jest.fn()} /></AppProviders>); });

  const hero = content(tree.root.findByType(P09Hero));
  expect(hero.includes('Serial:')).toBe(true);
  expect(hero.includes('SER-EXACT')).toBe(true);

  expect(tree.root.findAllByProps({ testID: 'warranty-handover-shortcut-btn' })).toHaveLength(0);
  expect(content(tree.root)).not.toContain('Bàn giao bảo hành');

  const viewPartsBtn = tree.root.findByProps({ accessibilityLabel: 'Xem tất cả →' });
  expect(viewPartsBtn).toBeTruthy();
  expect(content(viewPartsBtn)).toContain('Xem tất cả →');

  await act(() => tree.unmount());
  const completedRow = { ...checkingRow, status: 'COMPLETED' as const };
  const hCompleted = harness(o => o.path.endsWith('/'+id(4)) ? envelope(completedRow) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => { tree = Renderer.create(<AppProviders><WarrantyCaseDetail service={hCompleted.service} warrantyCase={completedRow} onBack={jest.fn()} /></AppProviders>); });

  const handoverBtn = tree.root.findByProps({ testID: 'warranty-handover-shortcut-btn' });
  expect(handoverBtn).toBeTruthy();
  expect(content(handoverBtn)).toContain('Bàn giao khách hàng →');
  expect(tree.root.findAllByType(P09Action).some(a => a.props.label === 'Bàn giao khách hàng')).toBe(true);
});

it('TC_UAT_19: tab parts gates issue buttons on CHECKING/REPAIRING and disables on RECEIVED/COMPLETED', async () => {
  const row = { ...caseRow(), status: 'CHECKING' as const };
  const h = harness(o => o.path.endsWith('/'+id(4)) ? envelope(row, { scope_policy: 'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL' }) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={row}
          initialTab="parts"
          onBack={jest.fn()}
          onIssueComponents={jest.fn()}
        />
      </AppProviders>
    );
  });

  const titles = tree.root.findAllByType(P09Card).map(n => n.props.title);
  expect(titles).toContain('Tác vụ linh kiện');

  const draftBtn = tree.root.findByProps({ label: 'Phiếu dở / Tiếp tục' });
  expect(draftBtn.props.disabled).toBe(false);

  const issueBtn = tree.root.findByProps({ label: 'Xuất linh kiện' });
  expect(issueBtn.props.disabled).toBe(false);

  await act(() => tree.unmount());
  const receivedRow = { ...caseRow(), status: 'RECEIVED' as const };
  const hReceived = harness(o => o.path.endsWith('/'+id(4)) ? envelope(receivedRow, { scope_policy: 'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL' }) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={hReceived.service}
          warrantyCase={receivedRow}
          initialTab="parts"
          onBack={jest.fn()}
          onIssueComponents={jest.fn()}
        />
      </AppProviders>
    );
  });

  expect(tree.root.findByProps({ label: 'Phiếu dở / Tiếp tục' }).props.disabled).toBe(true);
  expect(tree.root.findByProps({ label: 'Xuất linh kiện' }).props.disabled).toBe(true);
});

it('TC_UAT_20: tab events renders only Quá trình xử lý while info tab holds Thông tin tiếp nhận khác and Tệp đính kèm', async () => {
  const row = { ...caseRow(), status: 'CHECKING' as const };
  const h = harness(o => o.path.endsWith('/'+id(4)) ? envelope(row) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={row}
          initialTab="events"
          onBack={jest.fn()}
        />
      </AppProviders>
    );
  });

  const eventsText = content(tree.root);
  expect(eventsText).toContain('Quá trình xử lý');
  expect(eventsText).not.toContain('Thông tin tiếp nhận khác');
  expect(eventsText).not.toContain('Tệp đính kèm');

  const infoTab = tree.root.findAllByProps({ accessibilityRole: 'tab', accessibilityLabel: 'Thông tin' })
    .find(n => typeof n.props.onPress === 'function')!;
  await act(async () => { infoTab.props.onPress(); });

  const infoText = content(tree.root);
  expect(infoText).toContain('Thông tin tiếp nhận khác');
  expect(infoText).toContain('Tệp đính kèm');
});

it('TC_UAT_21: opens Cập nhật xử lý dialog with valid status transitions and dynamic inputs', async () => {
  const row = { ...caseRow(), status: 'CHECKING' as const, confirmed_defect: 'Lỗi nguồn' };
  const h = harness(o => o.path.endsWith('/'+id(4)) ? envelope(row) : envelope([], { ...pageMeta, total: 0 }));
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={row}
          onBack={jest.fn()}
        />
      </AppProviders>
    );
  });

  const updateBtn = tree.root.findAllByType(P09Action).find(a => a.props.label === 'Cập nhật xử lý');
  expect(updateBtn).toBeTruthy();

  await act(async () => {
    updateBtn!.props.onPress();
  });

  const allText = content(tree.root);
  expect(allText).toContain('Cập nhật xử lý');
  expect(allText).toContain('Chỉ ghi chú');
  expect(allText).toContain('Sửa chữa');
  expect(allText).toContain('Hoàn tất');
  expect(allText).toContain('Hủy hồ sơ');
  expect(allText).toContain('Kết quả kiểm tra');
  expect(allText).toContain('Ghi chú mới / lý do hủy');
  expect(allText).toContain('Xác nhận cập nhật');

  const cancelRadio = tree.root.findAllByProps({ accessibilityRole: 'radio', accessibilityLabel: 'Hủy hồ sơ' })
    .find(n => typeof n.props.onPress === 'function');
  expect(cancelRadio).toBeTruthy();
  await act(async () => {
    cancelRadio!.props.onPress();
  });
  expect(content(tree.root)).toContain('Hủy hồ sơ bảo hành');
});
