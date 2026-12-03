import {useMemo} from 'react';
import {StyleSheet, useWindowDimensions} from 'react-native';

/** P07.S01 only. The 475px Web reference is the density baseline; workflow
 * panels and the full-frame BottomNav retain their existing layout. */
export function createNfcCatalogLayout(width: number) {
  const scale=Math.min(1,Math.max(0.7,width/475));
  const narrow=width<360;
  const styles=StyleSheet.create({
    header:{minHeight:72*scale,paddingHorizontal:16*scale,paddingTop:12*scale,paddingBottom:12*scale,gap:12*scale},
    title:{fontSize:22*scale,lineHeight:28*scale},
    body:{marginTop:0},
    content:{padding:16*scale,paddingTop:16*scale,paddingBottom:24*scale,gap:14*scale},
    row:{gap:14*scale},
    callout:{padding:8*scale,minHeight:76*scale},
    calloutTile:{width:58*scale,height:58*scale,borderRadius:12*scale},
    calloutTitle:{fontSize:Math.max(14,18*scale),lineHeight:Math.max(18,24*scale)},
    calloutHint:{fontSize:Math.max(12,14*scale),lineHeight:Math.max(16,20*scale)},
    input:{minHeight:Math.max(40,48*scale),fontSize:Math.max(12,14*scale),paddingVertical:8*scale},
    filter:{minWidth:Math.max(40,48*scale),minHeight:Math.max(40,48*scale)},
    tab:{minHeight:Math.max(36,43*scale),padding:5*scale},
    tabText:{fontSize:Math.max(12,14*scale),lineHeight:Math.max(16,20*scale)},
    card:{padding:10*scale,minHeight:104*scale,marginBottom:8*scale,borderRadius:14*scale},
    tile:{width:46*scale,height:46*scale,borderRadius:12*scale},
    tagHeader:{flexDirection:narrow?'column':'row',gap:6*scale},
    code:{flex:narrow?0:1,fontSize:Math.max(12,16*scale),lineHeight:Math.max(17,22*scale),...(narrow?{alignSelf:'stretch' as const}:{})},
    badge:{fontSize:Math.max(11,12*scale),lineHeight:Math.max(14,16*scale),paddingHorizontal:8*scale,paddingVertical:2*scale,...(narrow?{maxWidth:'100%' as const}: {})},
    name:{fontSize:Math.max(12,14*scale),lineHeight:Math.max(16,20*scale),marginTop:2*scale},
    meta:{fontSize:Math.max(11,12*scale),lineHeight:Math.max(15,18*scale),marginTop:2*scale},
    updated:{fontSize:Math.max(10,11*scale),lineHeight:Math.max(14,16*scale),marginTop:2*scale},
  });
  return {styles,calloutGlyph:28*scale,tagGlyph:24*scale,chevronGlyph:20*scale,searchGlyph:20*scale};
}

export function useNfcCatalogLayout(){
  const {width}=useWindowDimensions();
  return useMemo(()=>createNfcCatalogLayout(width),[width]);
}
