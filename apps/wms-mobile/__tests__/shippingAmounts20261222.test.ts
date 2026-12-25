import {percentBasisPoints, shippingAmounts} from '../src/features/transport/shippingAmounts';

const calculate = (fee: string, discount: string, discountKind: 'PERCENT' | 'AMOUNT' = 'PERCENT') =>
  shippingAmounts({fee, discount, discountKind}, 1000000000);

test.each([
  ['0', 0], ['100', 10000], ['10.25', 1025], ['10,25', 1025], ['0.01', 1], ['1.1', 110],
])('percentage %s has an exact integer wire value', (raw, expected) => {
  expect(percentBasisPoints(raw)).toBe(expected);
});
test.each(['', '-1', '100.01', '101', '1e2', '0x10', 'Infinity', '1.001', '1,', '.5', '1 0'])
('rejects invalid percentage %s without silently changing the value', raw => {
  expect(percentBasisPoints(raw)).toBeNull();
});
test.each([
  ['50000', '0', 0, 50000], ['50000', '100', 50000, 0],
  ['50000', '12.55', 6275, 43725], ['1', '50', 1, 0],
  ['3', '50', 2, 1], ['4999', '0.01', 0, 4999], ['5000', '0.01', 1, 4999],
  ['1000000000', '99.99', 999900000, 100000],
])('fee %s and discount %s%% round HALF_UP to one VND', (fee, discount, reduced, net) => {
  expect(calculate(fee, discount)).toMatchObject({valid: true, amounts: {
    feeVnd: Number(fee), discountVnd: reduced, netFeeVnd: net,
  }});
});
test('fixed reduction never changes goods value or generates a negative shipping fee', () => {
  expect(calculate('50000', '15000', 'AMOUNT')).toEqual({valid: true, errors: {}, amounts: {
    feeVnd: 50000, discountKind: 'AMOUNT', discountValue: 15000, discountVnd: 15000, netFeeVnd: 35000,
  }});
  expect(calculate('50000', '50001', 'AMOUNT')).toMatchObject({valid: false, amounts: null});
});
test.each(['', '-50000', '50.000', '5e4', '0x10', 'Infinity', '50000.5', '1000000001'])
('invalid fee %s has no pretend totals', fee => {
  expect(calculate(fee, '0')).toMatchObject({valid: false, amounts: null});
});
test('missing server limit cannot enable a quote', () => {
  expect(shippingAmounts({fee: '100', discount: '0', discountKind: 'AMOUNT'}, NaN))
    .toMatchObject({valid: false, amounts: null});
});
test('integer decomposition remains exact near MAX_SAFE_INTEGER', () => {
  const fee = Number.MAX_SAFE_INTEGER;
  const result = shippingAmounts({fee: String(fee), discount: '99.99', discountKind: 'PERCENT'}, fee);
  const exact = Number((BigInt(fee) * 9999n + 5000n) / 10000n);
  expect(result).toMatchObject({valid: true, amounts: {discountVnd: exact, netFeeVnd: fee - exact}});
});
