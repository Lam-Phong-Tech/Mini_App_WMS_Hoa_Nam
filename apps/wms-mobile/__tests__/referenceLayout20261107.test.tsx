import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ScrollView, Text} from 'react-native';
import {AppProviders} from '../src/app/App';
import {P04ScanFooter} from '../src/features/inbound/P04ScanFooter';
import {P04Action, P04Frame} from '../src/features/inbound/P04Frame';
import {P04ScanPresentation} from '../src/features/inbound/P04ScanPresentation';
import {P05ResultContent} from '../src/features/outbound/P05ResultContent';
import {P04Icon} from '../src/features/inbound/P04Icon';
import {documentTabCount} from '../src/features/documents/p12/uiPresentation';

let tree: Renderer.ReactTestRenderer | undefined;
const render = async (node: React.ReactElement) => {
  await act(async () => {tree = Renderer.create(<AppProviders>{node}</AppProviders>);});
};
afterEach(async () => {await act(async () => tree?.unmount()); tree = undefined;});
const noop = () => {};

test.each([false, true])('outbound review takes priority only when quantity is complete: %s', async complete => {
  const review = jest.fn(), resume = jest.fn();
  await render(<P04ScanFooter operation="outbound" busy={false} canReview complete={complete} onReview={review} onContinue={resume}/>);
  const actions = tree!.root.findAllByType(P04Action);
  expect(actions[0].props.secondary).toBe(!complete);
  expect(actions[1].props.secondary).toBe(complete);
  await act(async () => actions[0].props.onPress());
  expect(review).toHaveBeenCalledTimes(1);
  expect(resume).not.toHaveBeenCalled();
});

test('outbound scan keeps wizard and quantity strip outside its scroller', async () => {
  await render(<P04ScanPresentation operation="outbound" planned={2} attempts={[]} codeCount={1} quantity={1} manual filter="all" all={false} busy={false} tools={null} footer={null} onBack={noop} onFilter={noop} onAll={noop} onContext={noop}/>);
  expect(tree!.root.findByType(P04Frame).props.step).toBe(2);
  const strips = tree!.root.findAll(n => n.props.testID === 'p05-live-progress' && typeof n.type === 'string');
  expect(strips).toHaveLength(1);
  for (const scroller of tree!.root.findAllByType(ScrollView)) {
    expect(scroller.findAll(n => n.props.testID === 'p05-live-progress')).toHaveLength(0);
  }
  expect(strips[0].findAllByType(Text).map(n=>n.props.children)).toContain('Đã soạn 1/2');
});

test('outbound waiting result uses monitor, two steps and four source rows', async () => {
  await render(<P05ResultContent documentNo="PX-RAW" warehouseName="Kho nguồn" count={3} planned={3} sentAt="2026-11-06T01:02:03Z" current={null} onRead={noop}/>);
  expect(tree!.root.findAllByType(P04Icon).some(n => n.props.name === 'monitor')).toBe(true);
  const output = JSON.stringify(tree!.toJSON());
  expect(output).toContain('Đã gửi phiếu xuất');
  expect(output).toContain('Chưa ghi sổ · Chưa đổi tồn.');
  expect(output).toContain('3 mã');
  expect(tree!.root.findAll(n => n.props.testID === 'waiting-web-step-sent' && typeof n.type === 'string')).toHaveLength(1);
  expect(tree!.root.findAll(n => n.props.testID === 'waiting-web-step-current' && typeof n.type === 'string')).toHaveLength(1);
});

test('detail tab count preserves known zero and never substitutes loaded rows for an unknown total', () => {
  expect(documentTabCount(undefined)).toBe('—');
  expect(documentTabCount({items: [1, 2], paging: {total: 0}} as any)).toBe('0');
  expect(documentTabCount({items: [1], paging: {total: 9}} as any)).toBe('9');
  expect(documentTabCount({items: [1], paging: {total: null}} as any)).toBe('—');
});
