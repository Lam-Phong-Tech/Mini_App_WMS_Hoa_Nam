import React from 'react';
import {View, type TextProps, type ViewProps} from 'react-native';
import {P04Text as Text} from './P04Text';
import {P04Icon} from './P04Icon';
import {p04} from './P04Frame';
import {HN_UI} from '../../theme/uiKitV3';

/** Shared read-only field. The value has intrinsic height inside its column;
 * Android-only textAlignVertical must not be relied on for iPhone centering. */
export function P04LockedField({label,value,icon,testID,onLayout,valueTextProps,valueContainerOnLayout}: {
  label:string;value:string;icon:'home'|'document'|'box';testID?:string;
  onLayout?:ViewProps['onLayout'];
  valueTextProps?:Pick<TextProps,'onLayout'|'onTextLayout'>;
  valueContainerOnLayout?:ViewProps['onLayout'];
}) {
  return <View testID={testID} style={[p04.field,{gap:0}]}>
    <Text style={p04.label}>{label} <Text style={p04.required}>*</Text></Text>
    <View testID={testID?testID+'.control':undefined} onLayout={onLayout} style={[p04.control,p04.locked,{height:48,alignItems:'center'}]}>
      <P04Icon name={icon} color={HN_UI.textLink} size={20}/>
      <View onLayout={valueContainerOnLayout} style={{flex:1,minWidth:0,justifyContent:'center'}}>
        <Text {...valueTextProps} selectable style={[p04.value,{flex:0,flexShrink:1,textAlignVertical:'center',includeFontPadding:false,paddingVertical:0}]}>{value}</Text>
      </View>
      <P04Icon name="lock" color={HN_UI.textSecondary} size={16}/>
    </View>
  </View>;
}
