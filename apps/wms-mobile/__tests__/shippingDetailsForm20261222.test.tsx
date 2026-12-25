import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {ShippingDetailsForm, shippingDetailsErrors, emptyShippingDetails,
  type ShippingDetailsDraft} from '../src/features/transport/ShippingDetailsForm';
import {P04Action} from '../src/features/inbound/P04Frame';
import {Input} from '../src/ui/Input';
const limits = {maxFeeVnd: 1000000000, maxPackages: 9999, maxNameLength: 100,
  maxTrackingLength: 100, maxReasonLength: 300};
const validDraft = (): ShippingDetailsDraft => ({...emptyShippingDetails(), carrierType: 'EXTERNAL',
  carrierName: 'Đơn vị từ người dùng', receiverName: 'Người nhận từ người dùng',
  fee: '50000', discount: '10.25', discountReason: 'Lý do được nhập', confirmed: true});
test('starting a handover never presumes a carrier, price, receiver or acknowledgement', () => {
  const draft = emptyShippingDetails();
  expect(draft).toMatchObject({carrierType: '', carrierName: '', receiverName: '', fee: '', discount: '0', confirmed: false});
  expect(shippingDetailsErrors(draft, limits, ['EXTERNAL'], true)).toMatchObject({
    carrierType: expect.any(String), receiverName: expect.any(String), carrierName: expect.any(String),
    fee: expect.any(String), confirmed: expect.any(String),
  });
});
test('discount requires its own capability and a reason', () => {
  const draft = validDraft();
  expect(shippingDetailsErrors(draft, limits, ['EXTERNAL'], false).discount).toBeDefined();
  expect(shippingDetailsErrors({...draft, discountReason: ''}, limits, ['EXTERNAL'], true).discountReason).toBeDefined();
  expect(shippingDetailsErrors({...draft, discount: '0', discountReason: ''}, limits, ['EXTERNAL'], false)).toEqual({});
});

test('a nonzero percent setting still requires permission and reason when it rounds to zero VND', () => {
  const draft = {...validDraft(), fee: '1', discount: '0.01', discountReason: ''};
  expect(shippingDetailsErrors(draft, limits, ['EXTERNAL'], false)).toMatchObject({
    discount: expect.any(String), discountReason: expect.any(String),
  });
});
test.each(['0', '-1', '1.5', '1e2', '10000'])('invalid package count %s is rejected', packageCount => {
  expect(shippingDetailsErrors({...validDraft(), packageCount}, limits, ['EXTERNAL'], true).packageCount).toBeDefined();
});
test.each(['ineligible', 'unresolved', 'busy', 'invalid-form'] as const)
('confirm cannot dispatch when %s even with a direct repeated callback', async condition => {
  const onConfirm = jest.fn(), draft = validDraft();
  if (condition === 'invalid-form') draft.confirmed = false;
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree = Renderer.create(<AppProviders><ShippingDetailsForm
    document={{number: 'PX-TEST-ONLY', warehouseName: 'Kho từ phiếu', recipient: 'Người nhận hàng', address: 'Địa chỉ từ phiếu'}}
    draft={draft} limits={limits} carrierTypes={['EXTERNAL']} canDiscount
    eligible={condition !== 'ineligible'} unresolved={condition === 'unresolved'} busy={condition === 'busy'}
    onChange={jest.fn()} onConfirm={onConfirm} onBack={jest.fn()}/></AppProviders>);});
  try {
    const button = tree.root.findAllByType(P04Action).find(node =>
      ['Xác nhận bàn giao', 'Chờ đối soát kết quả'].includes(node.props.label))!;
    expect(button.props.disabled).toBe(true);
    await act(async () => {button.props.onPress(); button.props.onPress();});
    expect(onConfirm).not.toHaveBeenCalled();
    expect(tree.root.findAllByType(Input).some(node =>
      ['Kho xuất', 'Phiếu xuất', 'Người nhận hàng', 'Địa chỉ giao hàng'].includes(node.props.label))).toBe(false);
  } finally {await act(async () => tree.unmount());}
});
