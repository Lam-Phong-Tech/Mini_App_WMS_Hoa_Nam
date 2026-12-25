import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {InboundCreateScreen} from '../src/features/inbound/InboundCreateScreen';
import {initialInboundDraft} from '../src/features/inbound/inboundDraft';
import {P04Action} from '../src/features/inbound/P04Frame';
import {ScannerTextInput} from '../src/ui/ScannerTextInput';

test.each([200,201])('inbound note %i characters stays intact and only the reference limit may continue',async length=>{
  const note='Đ'.repeat(length),onChange=jest.fn(),onContinue=jest.fn();
  let tree:Renderer.ReactTestRenderer|undefined;
  try {
    await act(async()=>{tree=Renderer.create(<AppProviders><InboundCreateScreen draft={{...initialInboundDraft,name:'PN-LOCAL',warehouseId:'local-warehouse',inboundCategory:'PRODUCT',supplierId:'local-supplier',note}} warehouses={{phase:'ready',warehouses:[],reload:()=>{}}} onChange={onChange} onContinue={onContinue}/></AppProviders>);});
    const field=tree!.root.findAllByType(ScannerTextInput).find(n=>n.props.accessibilityLabel==='Ghi chú')!;
    expect(field.props.value).toBe(note);
    expect(field.props.maxLength).toBe(length>200?undefined:200);
    const button=tree!.root.findAllByType(P04Action).find(n=>n.props.label==='Tiếp tục quét mã')!;
    expect(Boolean(button.props.disabled)).toBe(length>200);
    expect(onChange).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  } finally {if(tree)await act(async()=>tree!.unmount());}
});
