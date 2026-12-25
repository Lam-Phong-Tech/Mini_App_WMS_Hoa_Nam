/** One Lucide SVG source for Web and Android; kit stroke2. */
import React from 'react';
import {Platform} from 'react-native';
import {SvgXml} from 'react-native-svg';
import {REFERENCE_HOME_ICONS} from './referenceHomeIcons';
import {ScannerIcon} from './ScannerIcon';
import {HN_UI} from '../theme/uiKitV3';
const aliases={
  "scan": "scan-line",
  "bell": "bell",
  "house": "house",
  "up": "arrow-up-from-line",
  "down": "arrow-down-to-line",
  "document": "file-text",
  "box": "package",
  "tool": "wrench",
  "clock": "clock",
  "truck": "truck",
  "calendar": "calendar-days",
  "nfc": "nfc",
  "history": "rotate-ccw-clock",
  "arrow": "arrow-right",
  "user": "user",
  "chevron": "chevron-right"
} as const;
export type HnHomeIconName=keyof typeof aliases;
export function HnHomeIcon({name,size=24,color=HN_UI.primary,strokeWidth:_strokeWidth=2}:{name:HnHomeIconName;size?:number;color?:string;strokeWidth?:number}):React.ReactElement{
  const reference=REFERENCE_HOME_ICONS[name as keyof typeof REFERENCE_HOME_ICONS];
  if(reference)return <SvgXml accessible={false} pointerEvents="none" width={size} height={size} xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${reference}</svg>`}/>;
  return <ScannerIcon name={aliases[name]} size={size} color={color}/>;
}
