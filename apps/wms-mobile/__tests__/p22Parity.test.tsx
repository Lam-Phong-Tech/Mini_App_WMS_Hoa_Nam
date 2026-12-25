jest.mock('../src/services/wms/linkedHistoryRead', () => ({
  createLinkedHistoryRead: jest.fn(),
}));
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { AppProviders } from '../src/app/App';
import { HistoryHubScreen } from '../src/features/history/HistoryHubScreen';
import { P22Frame } from '../src/features/history/P22Frame';
import { createLinkedHistoryRead } from '../src/services/wms/linkedHistoryRead';
import { clearSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { context } from './fixtures/p09Mock';

let tree: Renderer.ReactTestRenderer | undefined;
const render = async (child: React.ReactElement) => {
  await act(async () => {
    tree = Renderer.create(<AppProviders>{child}</AppProviders>);
  });
};
const content = (n: any): string =>
  n == null
    ? ''
    : typeof n === 'string' || typeof n === 'number'
    ? String(n)
    : Array.isArray(n)
    ? n.map(content).join('')
    : content(n.children);
const text = () => content(tree!.toJSON());
function button(label: string) {
  return tree!.root.findAll(
    n =>
      typeof n.props.onPress === 'function' &&
      (n.props.accessibilityLabel === label || n.props.label === label),
  )[0];
}
const press = async (label: string) => {
  await act(async () => {
    button(label).props.onPress();
  });
};
beforeEach(() => {
  jest.clearAllMocks();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession(context().session!);
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
  jest.restoreAllMocks();
});

test('P22 hub keeps five owner entries, no NFC entry, without drafts or API; title has no forced newline', async () => {
  const openOwner = jest.fn();
  await render(
    <HistoryHubScreen
      warehouseName="Kho TEST"
      onBack={() => {}}
      onOpen={openOwner}
    />,
  );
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
    expect(openOwner).toHaveBeenLastCalledWith(route);
  }
  expect(text()).toContain('Xem lại công việc đã thực hiện');
  expect(text()).not.toContain('Phiếu dở');
  expect(text()).not.toContain('NFC');
  expect(createLinkedHistoryRead).not.toHaveBeenCalled();
});
test('P22 hub accepts the parent-owned locked nav without rendering a second local footer', async () => {
  await render(<HistoryHubScreen onOpen={() => {}} onBack={() => {}} footer={<Text testID="parent-footer">Chân trang</Text>} />);
  expect(tree!.root.findAll(n => n.type === Text && n.props.testID === 'parent-footer')).toHaveLength(1);
  expect(tree!.root.findByType(P22Frame).props.footerOverride).toBeTruthy();
  expect(button('Về Trang chủ')).toBeUndefined();
});
