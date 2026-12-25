import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import React from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {ScannerNativeText as Text} from '../../ui/ScannerNativeText';

/** shared/waiting-web.css: receipt success and subsequent Web processing differ. */
export function WaitingWebSteps({postedOnWeb = false}: {postedOnWeb?: boolean}) {
  return <View accessibilityLabel="Trạng thái phiếu" style={s.steps}>
    <View testID="waiting-web-step-sent" style={[s.step,s.sent]}>
      <Text style={[s.marker,s.sentText]}>✓</Text>
      <Text style={[s.label,s.sentText]}>Đã gửi phiếu</Text>
    </View>
    <View testID="waiting-web-step-current" style={[s.step,postedOnWeb?s.sent:s.current]}>
      <Text style={[s.marker,postedOnWeb?s.sentText:s.currentText]}>2</Text>
      <Text style={[s.label,postedOnWeb?s.sentText:s.currentText]}>{postedOnWeb?'Đã ghi sổ trên Web':'Chờ xử lý trên Web'}</Text>
    </View>
  </View>;
}
const web = Platform.OS === 'web';
const s = StyleSheet.create({
  steps:{width:'100%',flexDirection:'row',gap:web?8:12},
  step:{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:web?6:8,borderWidth:1,borderRadius:10,padding:web?8:10},
  sent:{backgroundColor:SCANNER_REFERENCE_COLORS.waiting.sentSurface,borderColor:SCANNER_REFERENCE_COLORS.waiting.sentLine},
  current:{backgroundColor:SCANNER_REFERENCE_COLORS.waiting.currentSurface,borderColor:SCANNER_REFERENCE_COLORS.waiting.currentLine},
  marker:{fontFamily:Platform.OS==='web'?'Public Sans':undefined,flexShrink:0,width:web?20:24,height:web?20:24,borderWidth:1,borderRadius:web?10:12,fontSize:web?11.5:13,lineHeight:web?18:22,textAlign:'center',fontWeight:'600'},
  label:{fontFamily:Platform.OS==='web'?'Public Sans':undefined,flex:1,minWidth:0,fontSize:web?12:13,lineHeight:web?16.5:19.5,fontWeight:'700'},
  sentText:{color:SCANNER_REFERENCE_COLORS.waiting.sentInk,borderColor:SCANNER_REFERENCE_COLORS.waiting.sentInk},
  currentText:{color:SCANNER_REFERENCE_COLORS.waiting.currentInk,borderColor:SCANNER_REFERENCE_COLORS.waiting.currentInk},
});
