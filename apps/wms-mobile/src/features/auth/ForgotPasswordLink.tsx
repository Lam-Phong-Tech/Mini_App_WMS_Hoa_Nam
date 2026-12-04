import React from 'react';
import {View,type ViewProps} from 'react-native';
import {Text} from '../../ui/Text';
import {HN_UI} from '../../theme/uiKitV3';

/** The row owns spacing; only the intrinsic text bounds own navigation. */
export function ForgotPasswordLink({onPress,disabled=false,scale=1,onLabelLayout,onRowLayout}:{
  onPress?:()=>void;disabled?:boolean;scale?:number;
  onLabelLayout?:ViewProps['onLayout'];onRowLayout?:ViewProps['onLayout'];
}) {
  return <View testID="P01.forgot.row" pointerEvents="box-none" onLayout={onRowLayout}
    style={{alignItems:'flex-end',marginTop:2*scale}}>
    <Text testID="P01.forgot.label" variant="caption" accessibilityRole="link"
      accessibilityLabel="Quên mật khẩu" accessibilityState={{disabled}}
      onPress={disabled?undefined:onPress} onLayout={onLabelLayout}
      style={{alignSelf:'flex-end',fontWeight:'700',color:HN_UI.textLink,fontSize:14*scale,lineHeight:20*scale}}>
      Quên mật khẩu?
    </Text>
  </View>;
}
