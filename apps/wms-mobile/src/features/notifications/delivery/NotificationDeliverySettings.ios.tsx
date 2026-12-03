import React,{useState} from 'react';
import {Pressable} from 'react-native';
import {Text} from '../../../ui/Text';
import {Dialog} from '../../../ui/Dialog';
import {Button} from '../../../ui/Button';
import {HN_UI} from '../../../theme/uiKitV3';
import type {NotificationDeliveryModel} from './useNotificationDelivery';
export function NotificationDeliverySettings({model}:{model:NotificationDeliveryModel}) {
  const [visible,setVisible]=useState(false);
  return <><Pressable accessibilityRole="button" accessibilityLabel="Thông báo thiết bị" onPress={()=>setVisible(true)}
    style={{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'}}>
    <Text style={{color:HN_UI.onBrand,fontSize:14}}>Thiết bị</Text></Pressable>
    <Dialog visible={visible} title="Thông báo trên iPhone" message={model.state.message} onDismiss={()=>setVisible(false)}
      footer={<Button label="Đóng" variant="secondary" onPress={()=>setVisible(false)}/>}/></>;
}
