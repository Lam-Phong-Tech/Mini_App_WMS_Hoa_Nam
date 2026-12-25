import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {StyleSheet} from 'react-native';
import {AppProviders} from '../src/app/App';
import {HistoryFrame} from '../src/features/history/HistoryFrame';
import {BoardGradient} from '../src/ui/BoardGradient';

test.each(['detail','list','other'] as const)('%s keeps its own header boundary and Back action',async mode=>{
 const back=jest.fn();let tree!:Renderer.ReactTestRenderer;
 await act(async()=>{tree=Renderer.create(<AppProviders><HistoryFrame title="Source title" onBack={back}
  appearance="locked-history" compactHeader gradientHeader={mode==='detail'} sessionListReference={mode==='list'}>
  <></></HistoryFrame></AppProviders>);});
 try{
  const gradients=tree.root.findAllByType(BoardGradient);
  expect(gradients.map(g=>g.props.id)).toEqual(mode==='detail'?['p23-history-detail-header']:mode==='list'?['p23-history-list-header']:[]);
  if(mode==='detail'){
   let parent=gradients[0].parent;
   while(parent&&StyleSheet.flatten(parent.props.style)?.height===undefined)parent=parent.parent;
   expect(StyleSheet.flatten(parent?.props.style).height).toBe(64);
   expect(gradients[0].props).toMatchObject({start:'#04334C',end:'#00577C',angle:115});
  }
  const control=tree.root.findAll(n=>n.props.accessibilityLabel==='Quay lại'&&typeof n.props.onPress==='function')[0];
  await act(async()=>control.props.onPress());expect(back).toHaveBeenCalledTimes(1);
 }finally{await act(async()=>tree.unmount());}
});
