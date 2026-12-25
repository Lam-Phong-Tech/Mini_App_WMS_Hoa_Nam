import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {P08HistoryScreen} from '../src/features/history/P08HistoryScreen';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Button} from '../src/ui/Button';
import {Page} from '../src/ui/Page';
import {context,harness} from './fixtures/p08Mock';

// Native screen/module initialization can exceed Jest's 5s default on the UAT
// build host. Keep all clipboard and ownership assertions; bound the UI test.
jest.setTimeout(30000);

const fullCode='PN-20261120161541';
let tree:Renderer.ReactTestRenderer;
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());});
// Assert rendered text, not component props which can contain React elements
// and circular context Providers on Android.
const rendered=()=>{
 const text=(node:any):string=>typeof node==='string'?node:Array.isArray(node)?node.map(text).join(' '):node?text(node.children):'';
 return text(tree.toJSON());
};
async function press(label:string){
 const n=tree.root.findAllByType(Button).find(x=>x.props.label===label)??tree.root.findAll(x=>x.props.accessibilityLabel===label&&typeof x.props.onPress==='function')[0];
 expect(n).toBeDefined();await act(async()=>{n.props.onPress();});
}
async function detail(copyText:(value:string)=>Promise<void>,sourceLabel=fullCode){
 const h=harness((body,url)=>{if(url.pathname.includes('/records/')){body.data.selectedActivity.label=sourceLabel;body.data.selectedActivity.time='2026-11-20T09:18:09Z';}});
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P08HistoryScreen context={context()} service={h.api} copyText={copyText} onBack={()=>{}} onOpenDocument={()=>{}}/></ThemeProvider>);});
 await press('Xem chi tiết');
 return h;
}
test('copies the full source document number, independently of compact date and history clock badges',async()=>{
 const copy=jest.fn(async()=>{});await detail(copy);
 const button=tree.root.findAll(x=>x.props.accessibilityLabel==='Sao chép mã chứng từ'&&typeof x.props.onPress==='function')[0];
 expect(button.props.disabled).toBe(false);
 await press('Sao chép mã chứng từ');
 expect(copy).toHaveBeenCalledTimes(1);expect(copy).toHaveBeenCalledWith(fullCode);
 expect(copy).not.toHaveBeenCalledWith('PN-20261120');expect(copy).not.toHaveBeenCalledWith('LS-20261120161809');
 expect(rendered()).toContain('Đã sao chép mã chứng từ.');
});

test('long actual source value reaches Clipboard without clipping, slicing or formatting',async()=>{
 const longCode='PX-LEGACY-'+ '9'.repeat(39),copy=jest.fn<Promise<void>,[string]>(async()=>{});await detail(copy,longCode);
 await press('Sao chép mã chứng từ');expect(copy).toHaveBeenCalledWith(longCode);expect(copy.mock.calls[0][0]).toHaveLength(49);
});

test('missing source code disables copying rather than copying a dash or the last document',async()=>{
 const copy=jest.fn(async()=>{});await detail(copy,'   ');
 const button=tree.root.findAll(x=>x.props.accessibilityLabel==='Sao chép mã chứng từ'&&typeof x.props.onPress==='function')[0];
 expect(button.props.disabled).toBe(true);await act(async()=>button.props.onPress());expect(copy).not.toHaveBeenCalled();expect(rendered()).not.toContain('Đã sao chép mã chứng từ.');
});
test('does not report success on a native Clipboard failure and permits an explicit retry',async()=>{
 const copy=jest.fn().mockRejectedValueOnce(new Error('Clipboard unavailable')).mockResolvedValue(undefined);await detail(copy);
 await press('Sao chép mã chứng từ');expect(rendered()).toContain('Chưa sao chép được mã chứng từ.');expect(rendered()).not.toContain('Đã sao chép mã chứng từ.');
 await press('Đóng');await press('Sao chép mã chứng từ');expect(copy).toHaveBeenCalledTimes(2);expect(rendered()).toContain('Đã sao chép mã chứng từ.');
});
test('one pending copy cannot double-submit or show stale feedback after leaving the selected activity',async()=>{
 let resolve!:()=>void;const copy=jest.fn(()=>new Promise<void>(r=>{resolve=r;}));await detail(copy);
 const button=tree.root.findAll(x=>x.props.accessibilityLabel==='Sao chép mã chứng từ'&&typeof x.props.onPress==='function')[0];
 await act(async()=>{button.props.onPress();button.props.onPress();});expect(copy).toHaveBeenCalledTimes(1);
 expect(rendered()).not.toContain('Đã sao chép mã chứng từ.');
 await act(async()=>tree.root.findByType(Page).props.onBack());
 await act(async()=>resolve());expect(rendered()).not.toContain('Đã sao chép mã chứng từ.');
});
