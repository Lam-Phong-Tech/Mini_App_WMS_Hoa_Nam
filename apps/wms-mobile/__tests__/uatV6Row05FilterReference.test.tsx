import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { P08FilterDialog } from '../src/features/history/P08FilterDialog';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { Button } from '../src/ui/Button';
import { FilterChipRow } from '../src/ui/FilterChipRow';
import { Dialog } from '../src/ui/Dialog';
import { P08Text } from '../src/features/history/P08Presentation';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import { context, harness } from './fixtures/p08Mock';
import type { P08Filters } from '../src/services/wms/p08Types';

jest.mock('../src/auth/serverClock', () => ({
  serverNow: () => Date.parse('2026-11-23T10:00:00Z'),
}));
let tree: Renderer.ReactTestRenderer;
const apply = jest.fn(), cancel = jest.fn();
async function mount(filters: P08Filters = { date_mode: 'ALL', source: 'ALL' },
  extra: Record<string, unknown> = {}) {
  await act(async () => {
    tree = Renderer.create(<ThemeProvider><P08FilterDialog visible
      filters={filters} timezone="Asia/Ho_Chi_Minh" referenceLayout
      subtitle="Tất cả" statusOptions={['VALID', 'SCANNING', 'CHECKING']}
      onApply={apply} onCancel={cancel} {...extra} /></ThemeProvider>);
  });
}
async function press(label: string) {
  await act(async () => {
    const n = tree.root.findAllByType(Button).find(x => x.props.label === label)
      ?? tree.root.findAll(x => x.props.accessibilityLabel === label &&
        typeof x.props.onPress === 'function')[0];
    expect(n).toBeDefined(); n!.props.onPress();
  });
}
const json = () => JSON.stringify(tree.toJSON());
const radios = () => tree.root.findAll(x => x.props.accessibilityRole === 'radio' &&
  typeof x.props.onPress === 'function').map(x => x.props.accessibilityLabel);
afterEach(async () => { if (tree) await act(async () => tree.unmount()); jest.clearAllMocks(); });

test('Note K14 has both range fields, no extra source/date-mode sections and exactly five stable radios', async () => {
  await mount();
  expect(json()).not.toContain('Nguồn hoạt động');
  expect(tree.root.findAllByType(FilterChipRow)).toHaveLength(0);
  for (const label of ['Hôm nay', '7 ngày', '30 ngày', '90 ngày',
    'Từ ngày: 23/11/2026', 'Đến ngày: 23/11/2026']) expect(json()).toContain(label);
  expect(radios()).toEqual(['Tất cả trạng thái', 'Chờ xử lý trên Web',
    'Đang xử lý', 'Đã liên kết', 'Đã ghi nhận']);
  expect(apply).not.toHaveBeenCalled();
});
test('Hủy uses an unboxed neutral action and cancels staged edits without applying', async () => {
  await mount(); await press('7 ngày'); await press('Đang xử lý');
  expect(tree.root.findAllByType(Button).some(x => x.props.label === 'Hủy')).toBe(false);
  const b = tree.root.findAll(x => x.props.accessibilityLabel === 'Hủy' &&
    typeof x.props.onPress === 'function')[0];
  expect(StyleSheet.flatten(b.props.style)).toMatchObject({ borderWidth: 0 });
  expect(StyleSheet.flatten(b.findByType(P08Text).props.style).color).toBe('#718096');
  await press('Hủy'); expect(cancel).toHaveBeenCalledTimes(1); expect(apply).not.toHaveBeenCalled();
});
test('presets and reset stage an explicit range; reset never commits automatically', async () => {
  await mount(); await press('7 ngày'); await press('Áp dụng');
  expect(apply.mock.calls[0][0]).toMatchObject({ date_mode: 'RANGE',
    from: '2026-11-17', to: '2026-11-23' });
  apply.mockClear(); await press('Đặt lại'); expect(apply).not.toHaveBeenCalled();
  await press('Áp dụng'); expect(apply.mock.calls[0][0]).toMatchObject({
    date_mode: 'RANGE', from: '2026-11-23', to: '2026-11-23', source: 'ALL' });
});
test('initial DATE is shown as the same two endpoints and calendar Back preserves the staged range', async () => {
  await mount({ date_mode: 'DATE', date: '2026-11-19', source: 'ALL' });
  await press('Từ ngày: 19/11/2026');
  await act(async () => tree.root.findByType(Dialog).props.onDismiss());
  expect(json()).toContain('Đến ngày: 19/11/2026');
  await press('Áp dụng'); expect(apply.mock.calls[0][0]).toMatchObject({
    date_mode: 'RANGE', from: '2026-11-19', to: '2026-11-19' });
});
test('full reference Apply clears a hidden legacy source while keeping visible business and keyword', async () => {
  await mount({ date_mode: 'ALL', source: 'NFC', business: 'NFC', keyword: 'UID' });
  await press('Áp dụng'); expect(apply.mock.calls[0][0]).toMatchObject({
    source: 'ALL', business: 'NFC', keyword: 'UID' });
});
test('unverified timezone cannot apply the reference date range', async () => {
  await mount({ date_mode: 'ALL' }, { timezone: 'Invalid/Timezone' });
  await press('Áp dụng'); expect(apply).not.toHaveBeenCalled();
  expect(json()).toContain('Hãy chọn đủ ngày hợp lệ');
});
test('unsupported semantic status never becomes a guessed raw-status query or empty success', async () => {
  await mount(); await press('Chờ xử lý trên Web'); await press('Áp dụng');
  expect(apply).not.toHaveBeenCalled(); expect(cancel).not.toHaveBeenCalled();
  expect(json()).toContain('Bộ lọc trạng thái này chưa khả dụng');
  // The actual USB screen hid the body-bottom error below the last radio.
  // Dialog's fixed header must expose it without requiring a scroll.
  const header = tree.root.findByType(Dialog).props.headerAccessory;
  expect(header.props.accessibilityLiveRegion).toBe('polite');
  expect(header.props.children).toContain('Bộ lọc trạng thái này chưa khả dụng');
  await press('Tất cả trạng thái'); await press('Áp dụng');
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({ status: undefined }));
});
test('a hidden legacy raw status is cleared in the staged reference form only', async () => {
  const filters: P08Filters = { date_mode: 'ALL', status: 'POSTED' };
  await mount(filters); await press('Áp dụng');
  expect(apply.mock.calls[0][0].status).toBeUndefined(); expect(filters.status).toBe('POSTED');
});
test.each([
  ['general', 'records', 'ALL', true],
  ['document result history', 'records', 'DOCUMENT', false],
  ['summary', 'summary', 'ALL', false],
] as const)('the reference composition is scoped to the native general list: %s', async (_name, mode, source, expected) => {
  const h = harness();
  await act(async () => { tree = Renderer.create(<ThemeProvider><P08HistoryScreen
    context={context()} service={h.api} initialMode={mode}
    initialFilters={{ date_mode: 'ALL', source }} onBack={() => {}}
    onOpenDocument={() => {}} /></ThemeProvider>); });
  const filter = tree.root.findByType(P08FilterDialog);
  expect(filter.props.referenceLayout).toBe(expected);
});
