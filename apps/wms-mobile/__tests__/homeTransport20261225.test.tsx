import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { TransportHandoverScreen } from '../src/features/transport/TransportHandoverScreen';

test('màn Bàn giao nói rõ chưa có API, không có nút xác nhận và quay lại được', async () => {
  const back = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <TransportHandoverScreen onBack={back} />
      </AppProviders>,
    );
  });
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('Chưa ghi nhận được bàn giao');
  expect(text).not.toContain('Xác nhận bàn giao');
  await act(async () =>
    tree.root
      .findAll(
        n =>
          n.props.label === 'Về Trang chủ' &&
          typeof n.props.onPress === 'function',
      )[0]!
      .props.onPress(),
  );
  expect(back).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
