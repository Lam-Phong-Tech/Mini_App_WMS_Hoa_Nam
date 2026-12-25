import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {TextInput as NativeInput,Text as NativeText,StyleSheet,View} from 'react-native';
import {ScannerTextInput} from '../src/ui/ScannerTextInput';
import {Input} from '../src/ui/Input';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {searchHintCandidates,firstFittingSearchHint} from '../src/ui/searchHintPolicy';
const full='Tìm theo mã phiếu, serial, người thao tác';
let tree:Renderer.ReactTestRenderer;
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());});
const layout=(width:number)=>({nativeEvent:{layout:{x:12,y:0,width,height:48}}});
const lines=(fits:boolean,width=100)=>({nativeEvent:{lines:fits?[{width}]:[{width},{width}]}});
test('copy variants apply only to known search hints, preserve scopes and never abbreviate entered data',()=>{
 expect(searchHintCandidates('Nhập email',17)).toBeUndefined();expect(searchHintCandidates('Nhập mật khẩu',17)).toBeUndefined();
 const candidates=searchHintCandidates(full,17)!;expect(candidates[0]).toEqual({text:full,fontSize:17});expect(candidates.at(-1)?.fontSize).toBe(14);
 expect(firstFittingSearchHint(candidates,{0:false,1:true})).toBe(1);expect(firstFittingSearchHint(candidates,{})).toBe(candidates.length-1);
 expect(searchHintCandidates(full,11)?.[0].fontSize).toBe(14);
 const defect=searchHintCandidates('Tìm lỗi: nguồn, giấy, kết nối...',16)!;
 expect(defect.slice(1).every(candidate=>candidate.text==='Tên lỗi tiếp nhận')).toBe(true);
});
test('actual native text layout chooses the longest fitting hint and forwards input/selection/submit unchanged',async()=>{
 const change=jest.fn(),selection=jest.fn(),submit=jest.fn(),onLayout=jest.fn();
 const make=(value:string)=><ThemeProvider fontFamily="Arimo" referenceFontMetrics><View><ScannerTextInput placeholder={full} style={{fontSize:17}} value={value} onChangeText={change} onSelectionChange={selection} onSubmitEditing={submit} onLayout={onLayout}/></View></ThemeProvider>;
 await act(async()=>{tree=Renderer.create(make(''));});let input=tree.root.findByType(NativeInput);const original=input;
 expect(StyleSheet.flatten(input.props.style).fontSize).toBe(14);expect(input.props.accessibilityHint).toBe(full);
 await act(async()=>input.props.onLayout(layout(160)));expect(onLayout).toHaveBeenCalledTimes(1);
 let measures=tree.root.findAllByType(NativeText);expect(measures.length).toBeGreaterThan(1);
 await act(async()=>{measures[0].props.onTextLayout(lines(false));measures[1].props.onTextLayout(lines(true,150));});
 input=tree.root.findByType(NativeInput);expect(input).toBe(original);expect(input.props.placeholder).toBe('Phiếu, serial, người');expect(StyleSheet.flatten(input.props.style).fontSize).toBe(17);
 const event={nativeEvent:{selection:{start:2,end:4}}};await act(async()=>{input.props.onChangeText('PX-20261202123456');input.props.onSelectionChange(event);input.props.onSubmitEditing({nativeEvent:{text:'PX-20261202123456'}});});
 expect(change).toHaveBeenCalledTimes(1);expect(change).toHaveBeenCalledWith('PX-20261202123456');expect(selection).toHaveBeenCalledWith(event);expect(submit).toHaveBeenCalledTimes(1);
 await act(async()=>tree.update(make('PX-20261202123456')));expect(StyleSheet.flatten(tree.root.findByType(NativeInput).props.style).fontSize).toBe(17);
 expect(tree.root.findByType(NativeInput).props.allowFontScaling).toBe(false);expect(tree.root.findByType(NativeInput).props.maxFontSizeMultiplier).toBe(1);
});
test('late measurements for a different input width cannot overwrite the current hint',async()=>{
 await act(async()=>{tree=Renderer.create(<ThemeProvider><View><ScannerTextInput placeholder={full} style={{fontSize:17}} value=""/></View></ThemeProvider>);});
 await act(async()=>tree.root.findByType(NativeInput).props.onLayout(layout(150)));const stale=tree.root.findAllByType(NativeText)[0].props.onTextLayout;
 await act(async()=>tree.root.findByType(NativeInput).props.onLayout(layout(300)));await act(async()=>stale(lines(true,100)));
 expect(tree.root.findByType(NativeInput).props.placeholder).not.toBe(full);
 await act(async()=>tree.root.findAllByType(NativeText)[0].props.onTextLayout(lines(true,290)));expect(tree.root.findByType(NativeInput).props.placeholder).toBe(full);
});
test('ordinary inputs keep typography and have no hidden measurement subtree',async()=>{
 await act(async()=>{tree=Renderer.create(<ThemeProvider><ScannerTextInput placeholder="Nhập email" style={{fontSize:19,paddingHorizontal:12}} value=""/></ThemeProvider>);});
 const input=tree.root.findByType(NativeInput);expect(input.props.placeholder).toBe('Nhập email');expect(StyleSheet.flatten(input.props.style)).toMatchObject({fontSize:19,paddingHorizontal:12});expect(tree.root.findAllByType(NativeText)).toHaveLength(0);
});
test('a caller-provided field gap does not add another icon margin',async()=>{
 await act(async()=>{tree=Renderer.create(<ThemeProvider><Input placeholder="ordinary" fieldStyle={{gap:10}} leftAdornment={<View testID="icon"/>}/></ThemeProvider>);});
 const margin=tree.root.findAllByType(View).map(n=>StyleSheet.flatten(n.props.style)).filter(s=>s&&s.marginRight!==undefined);expect(margin.some(s=>s.marginRight===0)).toBe(true);
});
