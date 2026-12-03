import {SCANNER_REFERENCE_COLORS} from './reference/scannerReference';
/** Exact UI Kit v3.0.1 source; Ocean/Light selected by the Scanner rollout. */
import {hnTheme,hnProfiles,type HnColorRole} from './kitV3/hn-tokens';
import {Platform} from 'react-native';
export const UI_KIT_PROFILE='ocean-light-v3.0.1' as const;
export const UI_KIT_COLORS=Object.freeze(hnTheme('ocean','light'));
export const UI_KIT_ROLE_ALIASES={
  "canvas": "bg.canvas",
  "scrim":"overlay.scrim",
  "photoOverlay":"overlay.photo",
  "scanScrim":"scan.scrim",
  "scanFrame":"scan.frame",
  "scanText":"scan.text",
  "surface": "surface.default",
  "surfaceRaised": "surface.raised",
  "surfaceSunken": "surface.sunken",
  "surfaceHover": "surface.hover",
  "selected": "surface.selected",
  "textPrimary": "text.primary",
  "textSecondary": "text.secondary",
  "textMuted": "text.muted",
  "textLink": "text.link",
  "onBrand": "text.inverse",
  "border": "border.default",
  "borderControl": "border.control",
  "borderSelected": "border.selected",
  "primary": "action.primary.bg",
  "primaryHover": "action.primary.hover",
  "primaryPressed": "action.primary.pressed",
  "secondary": "action.secondary.bg",
  "secondaryForeground": "action.secondary.fg",
  "disabled": "action.disabled.bg",
  "disabledForeground": "action.disabled.fg",
  "input": "input.bg",
  "inputBorder": "input.border",
  "inputInvalid": "input.invalidBorder",
  "focus": "focus.ring",
  "shell": "nav.bg",
  "success": "status.success.fg",
  "successSoft": "status.success.bg",
  "successBorder": "status.success.border",
  "warning": "status.warning.fg",
  "warningSoft": "status.warning.bg",
  "warningBorder": "status.warning.border",
  "danger": "status.danger.fg",
  "dangerSoft": "status.danger.bg",
  "dangerBorder": "status.danger.border",
  "info": "status.info.fg",
  "infoSoft": "status.info.bg",
  "infoBorder": "status.info.border"
} as const satisfies Record<string,HnColorRole>;
const kitColors={
  scrim:UI_KIT_COLORS['overlay.scrim'] as string,
  photoOverlay:UI_KIT_COLORS['overlay.photo'] as string,
  scanScrim:UI_KIT_COLORS['scan.scrim'] as string,
  scanFrame:UI_KIT_COLORS['scan.frame'] as string,
  scanText:UI_KIT_COLORS['scan.text'] as string,
  canvas:UI_KIT_COLORS['bg.canvas'] as string,
  surface:UI_KIT_COLORS['surface.default'] as string,
  surfaceRaised:UI_KIT_COLORS['surface.raised'] as string,
  surfaceSunken:UI_KIT_COLORS['surface.sunken'] as string,
  surfaceHover:UI_KIT_COLORS['surface.hover'] as string,
  selected:UI_KIT_COLORS['surface.selected'] as string,
  textPrimary:UI_KIT_COLORS['text.primary'] as string,
  textSecondary:UI_KIT_COLORS['text.secondary'] as string,
  textMuted:UI_KIT_COLORS['text.muted'] as string,
  textLink:UI_KIT_COLORS['text.link'] as string,
  onBrand:UI_KIT_COLORS['text.inverse'] as string,
  border:UI_KIT_COLORS['border.default'] as string,
  borderControl:UI_KIT_COLORS['border.control'] as string,
  borderSelected:UI_KIT_COLORS['border.selected'] as string,
  primary:UI_KIT_COLORS['action.primary.bg'] as string,
  primaryHover:UI_KIT_COLORS['action.primary.hover'] as string,
  primaryPressed:UI_KIT_COLORS['action.primary.pressed'] as string,
  secondary:UI_KIT_COLORS['action.secondary.bg'] as string,
  secondaryForeground:UI_KIT_COLORS['action.secondary.fg'] as string,
  disabled:UI_KIT_COLORS['action.disabled.bg'] as string,
  disabledForeground:UI_KIT_COLORS['action.disabled.fg'] as string,
  input:UI_KIT_COLORS['input.bg'] as string,
  inputBorder:UI_KIT_COLORS['input.border'] as string,
  inputInvalid:UI_KIT_COLORS['input.invalidBorder'] as string,
  focus:UI_KIT_COLORS['focus.ring'] as string,
  shell:UI_KIT_COLORS['nav.bg'] as string,
  success:UI_KIT_COLORS['status.success.fg'] as string,
  successSoft:UI_KIT_COLORS['status.success.bg'] as string,
  successBorder:UI_KIT_COLORS['status.success.border'] as string,
  warning:UI_KIT_COLORS['status.warning.fg'] as string,
  warningSoft:UI_KIT_COLORS['status.warning.bg'] as string,
  warningBorder:UI_KIT_COLORS['status.warning.border'] as string,
  danger:UI_KIT_COLORS['status.danger.fg'] as string,
  dangerSoft:UI_KIT_COLORS['status.danger.bg'] as string,
  dangerBorder:UI_KIT_COLORS['status.danger.border'] as string,
  info:UI_KIT_COLORS['status.info.fg'] as string,
  infoSoft:UI_KIT_COLORS['status.info.bg'] as string,
  infoBorder:UI_KIT_COLORS['status.info.border'] as string,
};
// Keep identical appearance across Web and native Android matching the 91 reference Scanner panels.
export const HN_UI=Object.freeze({
  ...kitColors,
  ...SCANNER_REFERENCE_COLORS.webRoles,
});
export type UiKitColorRole=keyof typeof HN_UI;
/** Preserve approved photographic gradient opacity while taking RGB only from
 * an official semantic role. Do not use opacity for disabled controls. */
export function uiColorAlpha(role:HnColorRole,opacity:number):string{
  const hex=UI_KIT_COLORS[role].slice(1),alpha=Math.max(0,Math.min(1,opacity));
  const rgb=[0,2,4].map(index=>parseInt(hex.slice(index,index+2),16));
  return `rgba(${rgb.join(',')},${alpha})`;
}
export const UI_KIT_METRICS=Object.freeze({icon:24,metadataIcon:20,iconStroke:2,touch:hnProfiles.appScanner.touchTargetMin,primaryCta:hnProfiles.appScanner.controlLarge,controlRadius:8,cardRadius:12,dialogRadius:16,sheetRadius:20});
