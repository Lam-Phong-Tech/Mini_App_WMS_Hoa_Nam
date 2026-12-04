import React,{forwardRef,useRef,useState} from 'react';
import {Platform,StyleSheet,TextInput as NativeTextInput,Text as NativeText,View,type TextInputProps} from 'react-native';
import {useTheme} from '../theme/ThemeProvider';
import {searchHintCandidates,firstFittingSearchHint} from './searchHintPolicy';

/** Native input/refs/events remain unchanged; one kit face for Web and Android. */
type NativeInputRef=React.ComponentRef<typeof NativeTextInput>;
export interface ScannerTextInputProps extends TextInputProps {
  /** Presentation metadata only; never forwarded to native input/HTTP. */
  invalid?: boolean;
  focusFrame?: 'inner' | 'self';
  quietFocus?: boolean;
}
const Input=forwardRef<NativeInputRef,ScannerTextInputProps>(function ScannerTextInput({style,invalid=false,focusFrame,quietFocus=false,...props},ref){
  const theme=useTheme();
  const disabled=props.editable===false||props.accessibilityState?.disabled===true;
  const readonly=!disabled&&props.readOnly===true;
  const flat=StyleSheet.flatten(style),
    ownsFrame=!!flat && ((flat.borderWidth??0)>0 ||
      [flat.borderTopWidth,flat.borderRightWidth,flat.borderBottomWidth,flat.borderLeftWidth].every(width=>(width??0)>0)),
    webProps=Platform.OS==='web'?{disabled,...(disabled?{tabIndex:-1}:{}),dataSet:{
      hnInput:focusFrame??(ownsFrame?'self':'inner'),
      hnEditable:String(props.editable!==false&&!props.readOnly&&!props.accessibilityState?.disabled),
      hnInvalid:String(invalid),
      hnDisabled:String(disabled),hnReadonly:String(readonly),
      ...(quietFocus?{hnQuiet:'true'}:{}),
    }}:{};
  const family=(Platform.OS==='web'?flat?.fontFamily:undefined)??theme.typography.fontFamily??'Inter';
  const preferred=typeof flat?.fontSize==='number'?flat.fontSize:theme.typography.body.fontSize;
  const candidates=searchHintCandidates(props.placeholder,preferred);
  const [layout,setLayout]=useState({x:0,y:0,width:0}),[uncontrolledHasText,setUncontrolledHasText]=useState(!!props.defaultValue);
  const numeric=(value:unknown)=>typeof value==='number'?value:0;
  // Search fields own their container padding. Explicit zero removes ROM-
  // dependent EditText padding; caller-specified padding remains authoritative.
  const left=numeric(flat?.paddingLeft??flat?.paddingStart??flat?.paddingHorizontal??flat?.padding);
  const right=numeric(flat?.paddingRight??flat?.paddingEnd??flat?.paddingHorizontal??flat?.padding);
  const borderLeft=numeric(flat?.borderLeftWidth??flat?.borderWidth),borderRight=numeric(flat?.borderRightWidth??flat?.borderWidth);
  const textWidth=Math.max(0,layout.width-left-right-borderLeft-borderRight);
  const metricKey=JSON.stringify([candidates,family,flat?.fontWeight??'400',flat?.fontStyle??'normal',flat?.letterSpacing??0,textWidth]);
  const liveMetricKey=useRef(metricKey);liveMetricKey.current=metricKey;
  const [measurements,setMeasurements]=useState<{key:string;fits:Record<number,boolean>}>({key:'',fits:{}});
  const fits=measurements.key===metricKey?measurements.fits:{};
  const choice=candidates?.[firstFittingSearchHint(candidates,fits)];
  const occupied=props.value!==undefined?props.value.length>0:uncontrolledHasText;
  return <>
    <NativeTextInput {...props} {...webProps} allowFontScaling={false} maxFontSizeMultiplier={1} ref={ref}
      placeholderTextColor={props.placeholderTextColor ?? (Platform.OS==='ios'?theme.field.placeholder:undefined)}
      placeholder={choice?.text??props.placeholder}
      accessibilityHint={props.accessibilityHint??(candidates?props.placeholder:undefined)}
      onLayout={candidates?event=>{const n=event.nativeEvent.layout;setLayout(previous=>previous.x===n.x&&previous.y===n.y&&previous.width===n.width?previous:{x:n.x,y:n.y,width:n.width});props.onLayout?.(event);}:props.onLayout}
      onChangeText={candidates?text=>{setUncontrolledHasText(text.length>0);props.onChangeText?.(text);}:props.onChangeText}
      style={[style,{fontFamily:family},candidates?{paddingLeft:left,paddingRight:right,fontSize:candidates[0].fontSize}:undefined,
        candidates&&!occupied&&choice?{fontSize:choice.fontSize}:undefined,
        ownsFrame?{borderRadius:theme.radius.control,backgroundColor:disabled?theme.field.disabledBackground:readonly?theme.field.readonlyBackground:flat?.backgroundColor??theme.field.background}:undefined,disabled?{color:theme.field.disabledText,borderColor:theme.field.disabledBorder}:undefined]}/>
    {candidates&&textWidth>0?<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      testID="SearchHint.measurements" style={{position:'absolute',left:layout.x+left+borderLeft,top:layout.y,width:textWidth,opacity:0}}>
      {candidates.map((candidate,index)=><NativeText key={metricKey+':'+index} allowFontScaling={false} maxFontSizeMultiplier={1}
        style={{fontFamily:family,fontSize:candidate.fontSize,fontWeight:flat?.fontWeight,fontStyle:flat?.fontStyle,letterSpacing:flat?.letterSpacing}}
        onTextLayout={event=>{
          if(liveMetricKey.current!==metricKey)return;
          const lines=event.nativeEvent.lines;const fitsNow=lines.length===1&&lines[0].width<=textWidth;
          setMeasurements(previous=>{const current=previous.key===metricKey?previous.fits:{};return previous.key===metricKey&&current[index]===fitsNow?previous:{key:metricKey,fits:{...current,[index]:fitsNow}};});
        }}>{candidate.text}</NativeText>)}
    </View>:null}
  </>;
});
export const ScannerTextInput=Object.assign(Input,{State:NativeTextInput.State});
export type ScannerTextInput=NativeInputRef;
