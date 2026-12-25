import {AppState,DeviceEventEmitter,NativeModules} from 'react-native';
import {notificationPush} from '../src/native/notificationPush';
let stop:(()=>void)|undefined;
let listeners:Array<(state:string)=>void>;
const originalState=AppState.currentState;
const payload={contract:'notification-delivery-v1',delivery_id:'fixture-delivery',recipient_id:'fixture-recipient'};
beforeEach(()=>{
  listeners=[];AppState.currentState='active';
  jest.spyOn(AppState,'addEventListener').mockImplementation((_event,fn)=>{
    const cb=fn as (state:string)=>void;listeners.push(cb);
    return {remove:()=>{listeners=listeners.filter(f=>f!==cb);}};
  });
});
afterEach(()=>{stop?.();stop=undefined;delete NativeModules.HnNotificationPush;AppState.currentState=originalState;jest.restoreAllMocks();});
const tick=async()=>{await Promise.resolve();await Promise.resolve();};
function bridge(){
  let pending:unknown=null;
  const consumeClick=jest.fn(async()=>{const p=pending;pending=null;return p;});
  NativeModules.HnNotificationPush={addListener:jest.fn(),removeListeners:jest.fn(),consumeClick};
  return {consumeClick,persist:(p:unknown)=>{pending=p;}};
}
test('a real native click persisted before RESUMED is consumed when the existing app returns active',async()=>{
  const b=bridge(),received=jest.fn();stop=notificationPush.onClick(received);await tick();
  AppState.currentState='background';b.persist(payload);
  // Native acceptClick can persist while its foreground-only bridge event is unavailable.
  AppState.currentState='active';listeners.forEach(f=>f('active'));await tick();
  expect(received).toHaveBeenCalledTimes(1);expect(received).toHaveBeenCalledWith(payload);
});
test('resume plus native event cannot deliver the same atomic pending click twice',async()=>{
  const b=bridge(),received=jest.fn();stop=notificationPush.onClick(received);await tick();b.persist(payload);
  listeners.forEach(f=>f('active'));DeviceEventEmitter.emit('HnNotificationClick',{});await tick();
  expect(received).toHaveBeenCalledTimes(1);
});
test('a disposed listener neither consumes a later pending click on resume nor calls its old owner',async()=>{
  const b=bridge(),received=jest.fn();stop=notificationPush.onClick(received);await tick();stop();
  const before=b.consumeClick.mock.calls.length;b.persist(payload);listeners.forEach(f=>f('active'));await tick();
  expect(b.consumeClick).toHaveBeenCalledTimes(before);expect(received).not.toHaveBeenCalled();
});
test('a pending consume callback cannot navigate after its subscription is disposed',async()=>{
  let resolve!:(p:unknown)=>void;
  NativeModules.HnNotificationPush={addListener:jest.fn(),removeListeners:jest.fn(),consumeClick:jest.fn(()=>new Promise(r=>{resolve=r;}))};
  const received=jest.fn();stop=notificationPush.onClick(received);stop();resolve(payload);await tick();
  expect(received).not.toHaveBeenCalled();
});
