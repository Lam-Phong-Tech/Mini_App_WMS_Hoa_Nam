import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from '../src/ui/Text';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import {
  P13NotificationDetail,
  P13ReadableText,
} from '../src/features/notifications/P13NotificationPresentation';
import type { NotificationItem } from '../src/services/wms/notifications';

// Catches fabricated source labels and current-directory overrides of event snapshots.
const event: NotificationItem = {
  id: '13131313-1313-4131-8131-000000000001',
  title: 'QA nguồn thông báo',
  message: 'Nội dung thực của sự kiện.',
  severity: 'info',
  read: false,
  readAt: null,
  createdAt: '2026-11-19T13:00:00Z',
  type: null,
  subject: null,
};
let tree: Renderer.ReactTestRenderer | undefined;
let fetchSpy: jest.SpyInstance;
const onOpen = jest.fn(), onMark = jest.fn();
beforeEach(() => {
  onOpen.mockClear(); onMark.mockClear();
  fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(Error('No network in presenter test'));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
  expect(onMark).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});
type Overrides = Partial<React.ComponentProps<typeof P13NotificationDetail>>;
function detail(overrides: Overrides = {}) {
  return <ThemeProvider><P13NotificationDetail
    item={event} busy={false} canOpen={false} unknown={false}
    onOpen={onOpen} onMark={onMark} expanded {...overrides}
  /></ThemeProvider>;
}
async function mount(overrides: Overrides = {}) {
  await act(async () => { tree = Renderer.create(detail(overrides)); });
}
const value = (id: string) => tree!.root.findAllByType(P13ReadableText)
  .find(n => n.props.testID === 'P13.detail.' + id)!.props.text;
const renderedText = () => tree!.root.findAllByType(Text)
  .map(n => n.props.children).filter(v => typeof v === 'string');

test('generic event without source metadata honestly reports missing actor and warehouse, with no invented role', async () => {
  await mount();
  expect(value('actor')).toBe('Chưa có thông tin người tạo');
  expect(value('warehouse')).toBe('Chưa có thông tin kho');
  expect(renderedText()).not.toEqual(expect.arrayContaining([
    'Quản trị viên 02', 'Kho tổng Hoa Nam', 'Thủ kho', 'Quản trị viên hệ thống', '—',
  ]));
  expect(renderedText()).toContain(event.message);
});

test.each(['Minh Tân', 'admin nguồn', 'Quản trị từ sự kiện'])(
  'persisted actor %s never implies a warehouse or job title', async actorName => {
    await mount({ item: { ...event, actorName } });
    expect(value('actor')).toBe(actorName);
    expect(value('warehouse')).toBe('Chưa có thông tin kho');
    expect(renderedText()).not.toContain('Thủ kho');
    expect(renderedText()).not.toContain('Quản trị viên hệ thống');
  },
);

test('persisted warehouse snapshot is authoritative over a verified current-directory name', async () => {
  await mount({
    item: { ...event, warehouseNameSnapshot: 'Kho lịch sử 🌸', warehouseId: 'warehouse-source' },
    warehouseName: 'Kho tên hiện tại',
  });
  expect(value('warehouse')).toBe('Kho lịch sử 🌸');
  expect(renderedText()).not.toContain('Kho tên hiện tại');
});

test('warehouse snapshot remains usable without a current warehouse id or directory', async () => {
  await mount({ item: { ...event, warehouseNameSnapshot: 'Kho tại thời điểm sự kiện' } });
  expect(value('warehouse')).toBe('Kho tại thời điểm sự kiện');
});

test('explicit caller-verified warehouse label remains available when no snapshot was persisted', async () => {
  await mount({ item: { ...event, warehouseId: 'warehouse-source' }, warehouseName: 'Kho được caller xác minh' });
  expect(value('warehouse')).toBe('Kho được caller xác minh');
});

test('persisted job title takes priority over an explicitly supplied source title', async () => {
  await mount({
    item: { ...event, actorName: 'Nguyễn Văn A', actorJobTitleSnapshot: 'Kỹ thuật viên 🌸' },
    actorRole: 'Chức danh nguồn bổ sung',
  });
  expect(renderedText()).toContain('Kỹ thuật viên 🌸');
  expect(renderedText()).not.toContain('Chức danh nguồn bổ sung');
});

test('an explicit source actor role is displayed without inferring it from the actor name', async () => {
  await mount({ item: { ...event, actorName: 'Nguyễn Văn A' }, actorRole: 'Người duyệt nguồn' });
  expect(renderedText()).toContain('Người duyệt nguồn');
  expect(renderedText()).not.toContain('Thủ kho');
});

test.each([undefined, null, '   '])('absent source role %s renders no role placeholder', async actorRole => {
  await mount({ item: { ...event, actorName: 'Nguyễn Văn A' }, actorRole });
  expect(renderedText()).not.toContain('Thủ kho');
  expect(renderedText()).not.toContain('Quản trị viên hệ thống');
  expect(renderedText()).not.toContain('—');
});

test('whitespace-only labels do not become verified source information', async () => {
  await mount({
    item: { ...event, actorName: ' ', actorJobTitleSnapshot: '\n', warehouseNameSnapshot: '\t' },
    warehouseName: ' ', actorRole: '\n',
  });
  expect(value('actor')).toBe('Chưa có thông tin người tạo');
  expect(value('warehouse')).toBe('Chưa có thông tin kho');
  expect(renderedText()).not.toContain('Thủ kho');
});

test('moving to another generic event does not retain the previous event source metadata', async () => {
  await mount({ item: { ...event, actorName: 'Tác giả cũ', actorJobTitleSnapshot: 'Vai trò cũ', warehouseNameSnapshot: 'Kho cũ' } });
  await act(async () => tree!.update(detail({ item: { ...event, id: '13131313-1313-4131-8131-000000000002' } })));
  expect(value('actor')).toBe('Chưa có thông tin người tạo');
  expect(value('warehouse')).toBe('Chưa có thông tin kho');
  expect(renderedText()).not.toContain('Vai trò cũ');
  expect(renderedText()).not.toContain('Kho cũ');
});
