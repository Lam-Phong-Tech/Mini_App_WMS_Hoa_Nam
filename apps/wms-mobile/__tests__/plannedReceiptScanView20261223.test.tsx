import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';

jest.mock('../src/services/wms/useDeploymentTier', () => ({
  useDeploymentTier: () => ({ allowed: true, status: 'ok', recheck: jest.fn() }),
}));
const receipt = { required: 7, scanned: 2, complete: false };
async function render(value?: typeof receipt) {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <BusinessScanScreen
          title="Nhập kho"
          documentName="NK-1"
          sessionLabel="x"
          layout="board"
          scannedCount={2}
          onScan={jest.fn()}
          onBack={jest.fn()}
          onDone={jest.fn()}
          p04Context={{ documentRef: 'NK-1', codes: [], attempts: [], receipt: value }}
        />
      </AppProviders>,
    );
  });
  const text = JSON.stringify(tree.toJSON());
  await act(async () => tree.unmount());
  return text;
}
test('màn quét thật hiện tiến độ theo phiếu', async () => {
  const text = await render(receipt);
  expect(text).toContain('Đã nhận 2/7 · Chưa đủ theo phiếu');
  expect(text).toContain('được lưu ngay vào phiếu trên WMS');
  expect(text).not.toContain('Không chọn nhà cung cấp');
  expect(await render({ required: 7, scanned: 7, complete: true })).toContain('Đã đủ theo phiếu');
});
test('nhập tự do giữ nguyên câu chữ cũ', async () => {
  const text = await render();
  expect(text).toContain('Không chọn nhà cung cấp');
  expect(text).toContain('Kiểm tra thông tin và mã đã quét trước khi gửi.');
  expect(text).not.toContain('Đã nhận');
});

describe('thông báo của mã trước không hiện lại', () => {
  const POPUP = 'Không thể thêm mã';
  async function manual(onScan: jest.Mock) {
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <BusinessScanScreen
            title="Nhập kho"
            documentName="NK-1"
            sessionLabel="x"
            layout="board"
            scannedCount={0}
            onScan={onScan}
            onBack={jest.fn()}
            onDone={jest.fn()}
            p04Context={{ documentRef: 'NK-1', codes: [], attempts: [], receipt }}
          />
        </AppProviders>,
      );
    });
    const press = async (label: string) =>
      act(async () => {
        await tree.root
          .findAll(
            node =>
              node.props.accessibilityLabel === label &&
              typeof node.props.onPress === 'function',
          )[0]!
          .props.onPress();
      });
    const submit = async (code: string) => {
      await act(async () => {
        tree.root
          .findAll(
            node =>
              node.props.accessibilityLabel === 'Mã QR/Serial/SKU' &&
              typeof node.props.onChangeText === 'function',
          )[0]!
          .props.onChangeText(code);
      });
      await press('Kiểm tra mã');
    };
    await press('Nhập tay');
    return { tree, press, submit, shown: () => JSON.stringify(tree.toJSON()) };
  }

  test('mã sau do luồng cha tự báo', async () => {
    const onScan = jest
      .fn()
      .mockResolvedValueOnce({ accepted: false, message: 'Mã trước bị trùng' })
      .mockResolvedValueOnce({ accepted: false, requiresInput: true });
    const view = await manual(onScan);
    await view.submit('A');
    expect(view.shown()).toContain('Mã trước bị trùng');
    await view.submit('B');
    expect(onScan).toHaveBeenCalledTimes(2);
    expect(view.shown()).not.toContain(POPUP);
    expect(view.shown()).not.toContain('Mã trước bị trùng');
    await act(async () => view.tree.unmount());
  });

  test('thu gọn ô nhập tay sau một mã lỗi', async () => {
    const view = await manual(
      jest.fn().mockResolvedValue({ accepted: false, message: 'Mã bị trùng' }),
    );
    await view.submit('A');
    expect(view.shown()).toContain('Mã bị trùng');
    await view.press('Thu gọn nhập tay');
    expect(view.shown()).not.toContain(POPUP);
    await act(async () => view.tree.unmount());
  });
});
