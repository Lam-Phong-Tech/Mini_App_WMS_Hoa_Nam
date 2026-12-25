import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Platform, StyleSheet, Text as NativeText, View} from 'react-native';
import {AppProviders} from '../src/app/App';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {Page} from '../src/ui/Page';
import {BottomNav} from '../src/ui/BottomNav';
import {HistoryFilterBar} from '../src/features/history/HistoryFilterBar';
import {Input} from '../src/ui/Input';
import {boardGradientLine} from '../src/ui/BoardGradient';
import {FilterChipRow} from '../src/ui/FilterChipRow';

test('CSS gradient is recomputed for component geometry, not stretched like a bitmap', () => {
  expect(boardGradientLine(494,86,90)).toEqual({x1:0,y1:43.000000000000014,x2:494,y2:42.999999999999986});
  const header=boardGradientLine(494,86,115), chip=boardGradientLine(104,44,120);
  expect(header.x2-header.x1).toBeGreaterThan(400);
  expect((header.y2-header.y1)/(header.x2-header.x1)).toBeCloseTo(Math.tan(25*Math.PI/180),10);
  expect((chip.y2-chip.y1)/(chip.x2-chip.x1)).toBeCloseTo(Math.tan(30*Math.PI/180),10);
});

test('board font metrics are opt-in and system font enlargement remains locked', async () => {
  let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<><ThemeProvider fontFamily="Arimo"><Text>Existing board</Text></ThemeProvider><ThemeProvider fontFamily="Arimo" referenceFontMetrics><Text>Reference board</Text></ThemeProvider></>);});
  try {
    const [oldBoard,referenceBoard]=tree.root.findAllByType(NativeText);
    expect(StyleSheet.flatten(oldBoard.props.style).fontFamily).toBe(Platform.OS==='web'?'Arimo':'Inter');
    expect(StyleSheet.flatten(referenceBoard.props.style).fontFamily).toBe('Arimo');
    expect(referenceBoard.props.allowFontScaling).toBe(false);
    expect(referenceBoard.props.maxFontSizeMultiplier).toBe(1);
  } finally {await act(async()=>tree.unmount());}
});

test('Android reference token title weight selects the installed bold face, without changing default family',async()=>{
  const original=Object.getOwnPropertyDescriptor(Platform,'OS')!;
  Object.defineProperty(Platform,'OS',{configurable:true,value:'android'});
  let tree!:Renderer.ReactTestRenderer;
  try{
    await act(async()=>{tree=Renderer.create(<><ThemeProvider fontFamily="Arimo" referenceFontMetrics><Text variant="cardTitle">Reference title</Text></ThemeProvider><ThemeProvider fontFamily="Inter"><Text variant="cardTitle">Existing title</Text></ThemeProvider></>);});
    const [reference,ordinary]=tree.root.findAllByType(NativeText);
    expect(StyleSheet.flatten(reference.props.style)).toMatchObject({fontFamily:'Arimo',fontWeight:'700'});
    expect(StyleSheet.flatten(ordinary.props.style)).toMatchObject({fontFamily:'Inter',fontWeight:'600'});
  }finally{if(tree)await act(async()=>tree.unmount());Object.defineProperty(Platform,'OS',original);}
});

test('history Page alone supplies reference font metrics to its content', async()=>{
  let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<AppProviders><Page title="History" headerVariant="history"><Text>Historical content</Text></Page></AppProviders>);});
  try {
    const label=tree.root.findAllByType(NativeText).find(n=>n.props.children==='Historical content')!;
    expect(StyleSheet.flatten(label.props.style).fontFamily).toBe(Platform.OS==='android'?'Arimo':'Arial');
  } finally {await act(async()=>tree.unmount());}
});

test.each([undefined,'P08'] as const)('footer %s retains selection actions and disabled navigation', async referenceLayout=>{
  const select=jest.fn();let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<AppProviders><BottomNav activeKey="history" referenceLayout={referenceLayout} onSelect={select}/></AppProviders>);});
  try {
    const tab=tree.root.findAll(n=>n.props.accessibilityRole==='tab'&&n.props.accessibilityLabel==='documents');
    expect(tab).toHaveLength(0); // Labels remain user-facing Vietnamese.
    const button=tree.root.findAll(n=>n.props.accessibilityRole==='tab'&&n.props.accessibilityLabel==='Chứng từ'&&typeof n.props.onPress==='function')[0];
    await act(async()=>button.props.onPress());expect(select).toHaveBeenCalledTimes(1);expect(select).toHaveBeenCalledWith('documents');
    await act(async()=>tree.update(<AppProviders><BottomNav activeKey="history" disabled referenceLayout={referenceLayout} onSelect={select}/></AppProviders>));
    const disabled=tree.root.findAll(n=>n.props.accessibilityRole==='tab'&&n.props.accessibilityLabel==='Chứng từ'&&typeof n.props.onPress==='function')[0];
    await act(async()=>disabled.props.onPress());expect(select).toHaveBeenCalledTimes(1);
  } finally {await act(async()=>tree.unmount());}
});

test.each([undefined,'P08'] as const)('filter bar %s keeps source results and the owner input/callback',async referenceLayout=>{
  const change=jest.fn(),filter=jest.fn(),date=jest.fn();let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<ThemeProvider><HistoryFilterBar referenceLayout={referenceLayout} keyword="PX-real" placeholder="Search" onKeywordChange={change} onFilter={filter} onDates={date} dateLabel="Tất cả ngày" total={8171}/></ThemeProvider>);});
  try {
    const input=tree.root.findByType(Input);
    expect(input.props.value).toBe('PX-real');
    await act(async()=>input.props.onChangeText('PX-next'));expect(change).toHaveBeenCalledWith('PX-next');
    const button=tree.root.findAll(n=>n.props.accessibilityLabel==='Bộ lọc ngày và trạng thái'&&typeof n.props.onPress==='function')[0];
    await act(async()=>button.props.onPress());expect(filter).toHaveBeenCalledTimes(1);expect(date).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('8171');
  } finally {await act(async()=>tree.unmount());}
});

test('narrow history tabs retain all five labels and their actions without committing a filter on resize',async()=>{
  const select=jest.fn(),chips=[{key:'ALL',label:'Tất cả'},{key:'INBOUND',label:'Nhập kho'},{key:'OUTBOUND',label:'Xuất kho'},{key:'WARRANTY',label:'Bảo hành'},{key:'NFC',label:'NFC'}];
  let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<ThemeProvider><FilterChipRow variant="p08-reference" chips={chips} activeKey="ALL" onSelect={select}/></ThemeProvider>);});
  try {
    const row=tree.root.findAllByType(View).find(n=>typeof n.props.onLayout==='function')!;
    await act(async()=>row.props.onLayout({nativeEvent:{layout:{width:375,height:44}}}));
    expect(tree.root.findAllByType(NativeText).map(n=>n.props.children)).toEqual(chips.map(n=>n.label));
    expect(tree.root.findAllByType(NativeText).every(n=>StyleSheet.flatten(n.props.style).fontSize<16)).toBe(true);
    expect(select).not.toHaveBeenCalled();
    const button=tree.root.findAll(n=>n.props.accessibilityLabel==='Nhập kho'&&typeof n.props.onPress==='function')[0];
    expect(StyleSheet.flatten(button.props.style).minHeight).toBe(44);
    await act(async()=>button.props.onPress());expect(select).toHaveBeenCalledTimes(1);expect(select).toHaveBeenCalledWith('INBOUND');
    await act(async()=>row.props.onLayout({nativeEvent:{layout:{width:458,height:44}}}));
    expect(tree.root.findAllByType(NativeText).every(n=>StyleSheet.flatten(n.props.style).fontSize===16)).toBe(true);
  } finally {await act(async()=>tree.unmount());}
});
