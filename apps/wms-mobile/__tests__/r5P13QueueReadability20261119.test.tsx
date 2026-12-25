import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {View} from 'react-native';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {
  P13WebQueueRow,
} from '../src/features/notifications/P13WebQueuePresentation';
import {parseWebQueue, webQueueQuery} from '../src/services/wms/p13WebQueue';
import {queueBody, scope} from './fixtures/beReleasedReads20261024';

let tree: Renderer.ReactTestRenderer | undefined;
const textOf=(node:any):string=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(textOf).join('|'):textOf(node?.children??'');
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

async function mount(number: string, busy = false) {
  const row = parseWebQueue(queueBody(), scope(), webQueueQuery()).items[0];
  row.number = {supplied: true, value: number};
  row.created = {supplied: true, value: '2026-11-18T10:15:00Z'};
  const original = JSON.stringify(row);
  const open = jest.fn();
  await act(async () => {
    tree = Renderer.create(
      <ThemeProvider>
        <View style={{width: 411}}>
          <P13WebQueueRow row={row} busy={busy} onPress={open} />
        </View>
      </ThemeProvider>,
    );
  });
  return {row, open, original};
}

function textNode(value: string) {
  const node = tree!.root.findAllByType(Text).find(item => item.props.children === value);
  expect(node).toBeDefined();
  return node!;
}

test.each([['PN-20261118170047','PN-20261118','#170047'], ['PX-20261118212815','PX-20261118','#212815']])(
  'queue preserves complete timestamp identity %s as the established date code and exact suffix',
  async (number, dateCode, suffix) => {
    await mount(number);
    expect(textNode(dateCode)).toBeDefined();
    expect(textOf(tree!.toJSON())).toContain(suffix);
    expect(dateCode + suffix.substring(1)).toBe(number);
    expect(tree!.root.findAll(node => node.props.accessibilityLabel === 'Bàn giao '+number).length).toBeGreaterThan(0);
  },
);

test('custom or qualified identifiers never lose a trailing part or borrow creation time', async () => {
  await mount('PN-20261118170047-REV2');
  expect(textNode('PN-20261118170047-REV2')).toBeDefined();
  expect(textOf(tree!.toJSON())).not.toContain('#170047');
  expect(textOf(tree!.toJSON())).not.toContain('#171500');
});

test('metadata keeps actual date/time and unknown line count, without inventing a creator', async () => {
  await mount('PN-20261118170047');
  for (const value of ['Dòng chứng từ', 'Người tạo', '18/11/2026', '17:15']) {
    expect(textNode(value)).toBeDefined();
  }
  expect(textOf(tree!.toJSON())).toContain('—|Dòng chứng từ');
});

test.each([false, true])('row callback, whole-card hit target and busy=%s remain the original owner contract', async busy => {
  const {row, open, original} = await mount('PX-20261118212815', busy);
  const button = tree!.root.findAll(node =>
    node.props.accessibilityLabel === 'Bàn giao PX-20261118212815' &&
    typeof node.props.onPress === 'function')[0];
  expect(button).toBeDefined();
  expect(button.props.accessibilityLabel).toBe('Bàn giao PX-20261118212815');
  expect(button.props.onPress).toBe(open);
  expect(button.props.disabled).toBe(busy);
  expect(new Set(tree!.root.findAll(node => typeof node.props.onPress === 'function')
    .map(node => node.props.onPress))).toEqual(new Set([open]));
  expect(JSON.stringify(row)).toBe(original);
  if (!busy) {
    await act(async () => button.props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
  }
});
