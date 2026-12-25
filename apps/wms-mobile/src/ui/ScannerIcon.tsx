import React from 'react';
import {Platform} from 'react-native';
import {SvgXml} from 'react-native-svg';
import {KIT_ICON_XML,type KitIconName} from './kitIconXml';
import {KIT_ICON_EXTENSIONS} from './kitIconExtensions';
import {HN_UI} from '../theme/uiKitV3';
import {REFERENCE_SCANNER_ICONS} from './referenceScannerIcons';
export type ScannerIconName=KitIconName|keyof typeof KIT_ICON_EXTENSIONS;
export function ScannerIcon({name,color=HN_UI.primary,size=24}:{name:ScannerIconName;color?:string;size?:number}):React.ReactElement{
  const reference = REFERENCE_SCANNER_ICONS[name as keyof typeof REFERENCE_SCANNER_ICONS];
  const xml=reference ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${reference}</svg>` : name in KIT_ICON_XML ? KIT_ICON_XML[name as KitIconName] : KIT_ICON_EXTENSIONS[name as keyof typeof KIT_ICON_EXTENSIONS];
  return <SvgXml accessible={false} pointerEvents="none" xml={xml.replaceAll('currentColor',color)} width={size} height={size}/>;
}
