import React, { useState } from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Platform } from 'react-native';
import { AppProviders } from '../src/app/App';
import { P18HandoverScreen } from '../src/features/warranty/P18HandoverScreen';
import { P09Action } from '../src/features/warranty/P09Presentation';
import { Input } from '../src/ui/Input';
import { Checkbox } from '../src/ui/Checkbox';
import type { P09Handover } from '../src/services/wms/p09Handover';
import { caseRow } from './fixtures/p09Mock';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';

const originalOS = Platform.OS;
const trees: Renderer.ReactTestRenderer[] = [];
const original = (): P09Handover => ({ receiver: 'TEST receiver', handover_date: '2026-10-20', handover_checked: true, note: 'TEST note' });
beforeEach(() => resetHardwareBackForTest());
afterEach(async () => {
  await act(async () => trees.splice(0).forEach(tree => tree.unmount()));
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  resetHardwareBackForTest();
});
async function form(initial = original(), busy = false) {
  let observed = initial;
  const confirm = jest.fn(), change = jest.fn(), webFocus = jest.fn();
  function Form() {
    const [draft, setDraft] = useState(initial);
    observed = draft;
    return <P18HandoverScreen current={{ ...caseRow(), status: 'COMPLETED' }} draft={draft}
      onChange={value => { change(value); setDraft(value); }} onBack={() => undefined}
      onConfirm={confirm} blocked={false} busy={busy} recovery={null} />;
  }
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<AppProviders><Form /></AppProviders>, {
    createNodeMock: element => element.type === 'input' ? { focus: webFocus } : null,
  }); });
  trees.push(tree);
  const note = () => tree.root.findAllByType(Input).find(node => node.props.accessibilityLabel === 'Ghi chú bàn giao')!;
  const submit = () => act(async () => tree.root.findAllByType(P09Action).find(node => node.props.label === 'Xác nhận bàn giao')!.props.onPress());
  return { tree, note, submit, confirm, change, webFocus, draft: () => observed };
}

test('web handover uses the labelled browser date control and retains the selected ISO date', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const view = await form();
  const date = view.tree.root.findAllByType('input').find(node => node.props.type === 'date');
  expect(date).toBeDefined();
  expect(date!.props['aria-label']).toBe('Ngày bàn giao');
  expect(date!.props.required).toBe(true);
  expect(date!.props.value).toBe('2026-10-20');
  expect(typeof date!.props.onFocus).toBe('function');
  await act(async () => date!.props.onChange({ currentTarget: { value: '2026-10-21' } }));
  expect(view.draft()).toEqual({ ...original(), handover_date: '2026-10-21' });
  expect(view.confirm).not.toHaveBeenCalled();
});

test.each(['', '2026-02-30', '2099-01-01'])('invalid web date %s remains explicit validation and focuses the browser field', async invalid => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const view = await form({ ...original(), handover_date: invalid });
  await view.submit();
  expect(view.confirm).not.toHaveBeenCalled();
  expect(view.webFocus).toHaveBeenCalledTimes(1);
  const date = view.tree.root.findByType('input');
  expect(date.props['aria-invalid']).toBe(true);
  expect(view.draft().handover_date).toBe(invalid);
});

test('loaded over-limit note is preserved, explained and blocked until explicitly edited within 200', async () => {
  const loaded = { ...original(), note: 'N'.repeat(241) };
  const view = await form(loaded);
  expect(view.note().props.value).toBe(loaded.note);
  expect(view.note().props.maxLength).toBeUndefined();
  expect(view.change).not.toHaveBeenCalled();
  expect(JSON.stringify(view.tree.toJSON())).toContain('200 ký tự');
  await view.submit();
  expect(view.confirm).not.toHaveBeenCalled();
  expect(view.note().props.errorText).toBeTruthy();
  expect(view.draft()).toEqual(loaded);
  await act(async () => view.note().props.onChangeText('N'.repeat(200)));
  expect(view.note().props.maxLength).toBe(200);
  await view.submit();
  expect(view.confirm).toHaveBeenCalledTimes(1);
  expect(view.draft()).toEqual({ ...loaded, note: 'N'.repeat(200) });
});

test('note and verification remain required, UI note limit is 200 and a locked browser date cannot edit', async () => {
  const view = await form({ ...original(), note: '', handover_checked: false });
  expect(view.note().props.maxLength).toBe(200);
  expect(view.note().props.label).toBe('Ghi chú bàn giao*');
  expect(view.tree.root.findByType(Checkbox).props.label).toContain('*');
  await view.submit();
  expect(view.confirm).not.toHaveBeenCalled();
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const locked = await form(original(), true);
  const date = locked.tree.root.findByType('input');
  expect(date.props.disabled).toBe(true);
  await act(async () => date.props.onChange({ currentTarget: { value: '2026-10-21' } }));
  expect(locked.draft()).toEqual(original());
  expect(locked.change).not.toHaveBeenCalled();
});
