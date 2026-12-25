/** TC21 / TC_UAT_05 local scan presentation assertions; no camera or backend evidence. */
import React from 'react';
import { StyleSheet } from 'react-native';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {P04ScanPresentation} from '../src/features/inbound/P04ScanPresentation';
import {HN_UI} from '../src/theme/uiKitV3';
const noop=()=>undefined;
let tree:Renderer.ReactTestRenderer;
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());});
async function mount(operation:'inbound'|'outbound'='inbound',invalid=false){
  await act(async()=>{tree=Renderer.create(<AppProviders><P04ScanPresentation operation={operation} documentRef="PN-LOCAL-NOT-LIVE" supplierName="Local supplier" supplierCode="NCC-001" typeLabel="Nhập sản phẩm"
    attempts={invalid?[{raw:'RAW-local-error',at:1790000000000,kind:'invalid',reason:'Owner reason retained'}]:[]} codeCount={0} quantity={0} manual={false} filter="all" all={false}
    tools={null} footer={null} busy={false} onBack={noop} onFilter={noop} onAll={noop} onContext={noop}/></AppProviders>);});
}
test('TC_UAT_05: inbound step 2 matches P04.S02 copy/colors and hides supplierCode',async()=>{
  await mount();const out=JSON.stringify(tree.toJSON());
  expect(out).toContain('Quét hoặc nhập mã QR/Serial/SKU');
  expect(out).toContain('lượt quét · Tất cả');
  expect(out).toContain('Mã đã quét');
  expect(out).toContain('(0/0 lượt · Tất cả)');
  expect(out).toContain('PN-LOCAL-NOT-LIVE');
  expect(out).toContain('Local supplier');
  expect(out).not.toContain('NCC-001');
  expect(out).not.toContain('Mã trùng');
});
test('TC_UAT_05: inbound valid + duplicate attempts match P04.S02 summary, Trùng chip, Gần nhất and warning badge',async()=>{
  await act(async()=>{tree=Renderer.create(<AppProviders><P04ScanPresentation operation="inbound" documentRef="PN-20261111-0001" supplierName="Công ty TNHH Thương mại Thiết bị Việt" supplierCode="NCC-001" typeLabel="Nhập sản phẩm"
    attempts={[
      {raw:'HN1|SKU=S1|ITEM=I1',at:1790000000000,kind:'valid'},
      {raw:'HN1|SKU=S1|ITEM=I1',at:1790000001000,kind:'duplicate'},
    ]} codeCount={1} quantity={1} manual={false} filter="all" all={false}
    tools={null} footer={null} busy={false} onBack={noop} onFilter={noop} onAll={noop} onContext={noop}/></AppProviders>);});
  const out=JSON.stringify(tree.toJSON());
  expect(out).not.toContain('NCC-001');
  expect(out).not.toContain('Mã trùng');
  expect(out).toContain('1 sản phẩm hợp lệ · Sẵn sàng kiểm tra phiếu · 1 mã trùng không tính');
  expect(out).toContain('(2/2 lượt · Tất cả)');
  expect(out).toContain('Gần nhất');
  expect(out).toContain('Trùng mã');
  const texts=tree.root.findAll(n=>typeof n.props?.children==='string');
  const dupBadge=texts.find(n=>n.props.children==='Trùng mã')!;
  expect(StyleSheet.flatten(dupBadge.props.style).color).toBe(HN_UI.warning);
});
test('TC21 does not suppress real invalid evidence or manufacture successful rows to resemble Note',async()=>{
  await mount('inbound',true);const out=JSON.stringify(tree.toJSON());
  expect(out).toContain('RAW-local-error');expect(out).toContain('Owner reason retained');
  expect(out).toContain('Lỗi');expect(out).not.toContain('HN12346');
});
test('TC21 does not change the outbound context or copy',async()=>{
  await mount('outbound');const out=JSON.stringify(tree.toJSON());
  expect(out).toContain('PN-LOCAL-NOT-LIVE');expect(out).toContain('Local supplier');
  expect(out).toContain('Quét hàng xuất kho');
  expect(out).toContain('Hướng camera vào mã QR/Serial/SKU');
  expect(out).toContain('Mã trùng');
});
test('P04.S02 inbound camera frame matches outbound large scan box and shrinks in manual mode',async()=>{
  await mount('inbound');
  const inboundFrame=tree.root.findByProps({testID:'p04-camera-frame'});
  const inboundStyle=StyleSheet.flatten(inboundFrame.props.style);
  await act(async()=>tree.unmount());
  await mount('outbound');
  const outboundFrame=tree.root.findByProps({testID:'p04-camera-frame'});
  const outboundStyle=StyleSheet.flatten(outboundFrame.props.style);
  expect(inboundStyle.width).toBe('100%');
  expect(typeof inboundStyle.height).not.toBe('number');
  expect(inboundStyle.aspectRatio).toBeCloseTo(16/9,5);
  expect(inboundStyle.minHeight).toBe(200);
  expect(inboundStyle.aspectRatio).toBe(outboundStyle.aspectRatio);
  expect(inboundStyle.height).toBe(outboundStyle.height);
  expect(inboundStyle.width).toBe(outboundStyle.width);
  expect(inboundStyle.minHeight).toBe(outboundStyle.minHeight);
  await act(async()=>{
    tree.update(<AppProviders><P04ScanPresentation operation="inbound" documentRef="PN-LOCAL-NOT-LIVE" supplierName="Local supplier" supplierCode="NCC-001" typeLabel="Nhập sản phẩm"
      attempts={[]} codeCount={0} quantity={0} manual={true} filter="all" all={false}
      tools={null} footer={null} busy={false} onBack={noop} onFilter={noop} onAll={noop} onContext={noop}/></AppProviders>);
  });
  const manualFrame=tree.root.findByProps({testID:'p04-camera-frame'});
  const manualStyle=StyleSheet.flatten(manualFrame.props.style);
  expect(manualStyle.height).toBe(40);
  expect(manualStyle.minHeight??0).toBeLessThanOrEqual(40);
  expect(manualStyle.aspectRatio).toBeUndefined();
});
