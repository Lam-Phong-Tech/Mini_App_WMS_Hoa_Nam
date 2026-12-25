import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Platform, Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {Button} from '../src/ui/Button';
import {P09Dialog, P09Hero} from '../src/features/warranty/P09Presentation';
import type {P09Case} from '../src/services/wms/p09Warranty';
import {caseRow, id} from './fixtures/p09Mock';

const originalOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
const code = 'BH-20261118082417';
const product = 'Bộ thiết bị điều khiển thông minh phiên bản chuyên dụng với tên sản phẩm dài';
let tree: Renderer.ReactTestRenderer | undefined;
const row = (): P09Case => ({
  ...caseRow(),
  warranty_case_code: code,
  sku_name: product,
  manual_product_description: 'Manual description must not override the canonical SKU',
});

beforeEach(() => Object.defineProperty(Platform, 'OS', {configurable: true, value: 'android'}));
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  if (originalOS) Object.defineProperty(Platform, 'OS', originalOS);
});

async function render(value: P09Case) {
  await act(async () => {
    const element = <AppProviders><P09Hero row={value}/></AppProviders>;
    if (tree) tree.update(element);
    else tree = Renderer.create(element);
  });
}
async function open(label: string) {
  const trigger = tree!.root.findAllByProps({
    accessibilityRole: 'button', accessibilityLabel: label,
  }).find(node => typeof node.props.onPress === 'function');
  expect(trigger).toBeDefined();
  await act(async () => trigger!.props.onPress());
}
function expectFullValue(value: string) {
  const dialog = tree!.root.findByType(P09Dialog);
  expect(dialog.props.visible).toBe(true);
  expect(dialog.findAllByType(NativeText).some(node =>
    node.props.children === value && node.props.selectable === true &&
    node.props.numberOfLines === undefined)).toBe(true);
}

test.each([
  ['Xem đầy đủ mã hồ sơ', code],
  ['Xem đầy đủ sản phẩm', product],
])('hero opens the full canonical value via %s', async (label, expected) => {
  await render(row());
  await open(label);
  expectFullValue(expected);
  expect(JSON.stringify(tree!.toJSON())).not.toContain('Manual description must not override');
  await act(async () => tree!.root.findAllByType(Button)
    .find(node => node.props.label === 'Đóng')!.props.onPress());
  expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(0);
});

test.each(['Xem đầy đủ mã hồ sơ', 'Xem đầy đủ sản phẩm'])(
  'case identity replacement closes %s even when the displayed value is unchanged', async label => {
    await render(row());
    await open(label);
    expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(1);
    await render({...row(), warranty_case_id: id(9)});
    expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(0);
  },
);

test.each([
  ['Xem đầy đủ mã hồ sơ', {warranty_case_code: 'BH-20261118090000'}, 'BH-20261118090000'],
  ['Xem đầy đủ sản phẩm', {sku_name: 'Tên sản phẩm mới'}, 'Tên sản phẩm mới'],
] as const)('changed source closes %s and reopens only the current value', async (label, update, expected) => {
  await render(row());
  await open(label);
  await render({...row(), ...update});
  expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(0);
  await open(label);
  expectFullValue(expected);
});

test.each([
  ['[ANONYMIZED]', 'Đã ẩn danh'],
  ['Thiết bị của H*** V***', 'Thiết bị của H*** V***'],
  [null, 'Sản phẩm chưa xác định'],
])('product reader preserves the existing manual-description fallback for %s', async (manual, expected) => {
  await render({...row(), sku_name: null, manual_product_description: manual});
  await open('Xem đầy đủ sản phẩm');
  expectFullValue(expected!);
  expect(JSON.stringify(tree!.toJSON())).not.toContain('[ANONYMIZED]');
});

test('missing case code reads the supplied case identity without inventing a code', async () => {
  await render({...row(), warranty_case_code: undefined});
  await open('Xem đầy đủ mã hồ sơ');
  expectFullValue('90000000-0000-4000-8000-000000000004');
  expect(JSON.stringify(tree!.toJSON())).not.toContain(code);
});
