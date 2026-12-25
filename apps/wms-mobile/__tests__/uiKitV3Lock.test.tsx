import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {Platform,Pressable,StyleSheet} from 'react-native';
import {SvgXml} from 'react-native-svg';
import {hnThemes,hnProfiles} from '../src/theme/kitV3/hn-tokens';
import {HN_UI,UI_KIT_COLORS,UI_KIT_ROLE_ALIASES,uiColorAlpha} from '../src/theme/uiKitV3';
import {KIT_ICON_XML} from '../src/ui/kitIconXml';
import {AppIcon} from '../src/ui/AppIcon';
import {ScannerIcon} from '../src/ui/ScannerIcon';
import {Button} from '../src/ui/Button';
import {Text} from '../src/ui/Text';
import {ThemeProvider} from '../src/theme/ThemeProvider';
jest.mock('react-native/Libraries/Components/Pressable/Pressable',()=>{
  const React=require('react');
  return {__esModule:true,default:(props:Record<string,unknown>)=>React.createElement('KitPressable',props,props.children)};
});

const kitRoot=path.resolve(__dirname,'../assets/ui-kit-v3');
const sourceBytes=fs.readFileSync(path.join(kitRoot,'tokens/source.json'));
const source=JSON.parse(sourceBytes.toString('utf8'));
let tree:Renderer.ReactTestRenderer|undefined;
afterEach(()=>{act(()=>tree?.unmount());tree=undefined;});

it('keeps all618 supplied token values and the approved source revision',()=>{
  expect(crypto.createHash('sha256').update(sourceBytes).digest('hex')).toBe('7ca18cee0ba04ee20f40f9bcbdf7c2142a16d4f327566ae009e67dde615448d2');
  expect(Object.keys(hnThemes)).toHaveLength(6);
  for(const [name,theme]of Object.entries(hnThemes)){expect(Object.keys(theme)).toHaveLength(103);expect(theme).toEqual(source.themes[name]);}
  expect(UI_KIT_COLORS).toEqual(source.themes['ocean-light']);
  expect(Object.isFrozen(UI_KIT_COLORS)).toBe(true);expect(Object.isFrozen(HN_UI)).toBe(true);
  // Active aliases are checked separately against the selected reference profile.
  expect(hnProfiles.appScanner.touchTargetMin).toBe(48);
  expect(hnProfiles.appScanner.controlLarge).toBe(56);
});

it('uses every supplied Lucide SVG verbatim on the shared native/Web port',()=>{
  expect(Object.keys(KIT_ICON_XML)).toHaveLength(99);
  for(const [name,xml]of Object.entries(KIT_ICON_XML)){
    expect(xml).toBe(fs.readFileSync(path.join(kitRoot,'icons',name+'.svg'),'utf8'));
    expect(xml).toContain('viewBox="0 0 24 24"');expect(xml).toContain('stroke-width="2"');
  }
});

it.each([['nfc','nfc'],['logout','log-out'],['outbound','arrow-up-from-line'],['inbound','package'],['document','file-text'],['zoom-in','zoom-in'],['fit-width','fit-width']] as const)('keeps the meaning of %s when rendered as SVG',(name,glyph)=>{
  act(()=>{tree=Renderer.create(<AppIcon name={name}/>);});
  expect(tree!.root.findByType(ScannerIcon).props.name).toBe(glyph);
});

it('uses explicit disabled colors and keeps label/size',()=>{
  act(()=>{tree=Renderer.create(<ThemeProvider><Button label="Gửi yêu cầu" disabled onPress={jest.fn()} leading={<AppIcon name="document"/>}/></ThemeProvider>);});
  const button=tree!.root.findByType(Pressable),style=StyleSheet.flatten(button.props.style({pressed:false}));
  expect(style.backgroundColor).toBe(UI_KIT_COLORS['action.disabled.bg']);expect(style.opacity).toBe(1);expect(style.minHeight).toBeGreaterThanOrEqual(56);
  expect(button.props.accessibilityState).toEqual({disabled:true,busy:false});
  const label=tree!.root.findAllByType(Text).find(n=>n.props.children==='Gửi yêu cầu')!;
  expect(StyleSheet.flatten(label.props.style).color).toBe(UI_KIT_COLORS['action.disabled.fg']);
});

it('uses pressed token without making the whole control translucent',()=>{
  act(()=>{tree=Renderer.create(<ThemeProvider><Button label="Tiếp tục" onPress={jest.fn()}/></ThemeProvider>);});
  const style=StyleSheet.flatten(tree!.root.findByType(Pressable).props.style({pressed:true}));
  expect(style.backgroundColor).toBe(UI_KIT_COLORS['action.primary.pressed']);expect(style.opacity).toBe(1);
});

it('derives photographic opacity from semantic RGB without alpha-byte reversal',()=>{
  expect(uiColorAlpha('nav.bg',0.5)).toBe('rgba(6,49,69,0.5)');
  expect(uiColorAlpha('nav.bg',2)).toBe('rgba(6,49,69,1)');
});


// Independent approved reference-role fixture. The source618 values above must
// stay verbatim even though active presenters intentionally overlay these roles.
const approvedScannerRoles = {
  canvas: '#f1f7f9', selected: '#eef9fb', textPrimary: '#08354e',
  textSecondary: '#486791', textMuted: '#597586', textLink: '#005577',
  border: '#e2ebf0', primary: '#00597b', primaryHover: '#006b8c',
  secondaryForeground: '#00597b',
} as const;

it('binds active Scanner aliases without changing non-overridden kit roles', () => {
  expect(Object.keys(HN_UI).sort()).toEqual(Object.keys(UI_KIT_ROLE_ALIASES).sort());
  expect(Object.keys(approvedScannerRoles)).toHaveLength(10);
  for (const [alias, role] of Object.entries(UI_KIT_ROLE_ALIASES)) {
    const expected = Object.prototype.hasOwnProperty.call(approvedScannerRoles, alias)
      ? approvedScannerRoles[alias as keyof typeof approvedScannerRoles]
      : source.themes['ocean-light'][role];
    expect(HN_UI[alias as keyof typeof HN_UI]).toBe(expected);
  }
});

// Pinned geometry from the primary home/icons.mjs:6,15. These are intentionally
// separate from the99 supplied kit SVGs, which must remain verbatim above.
const referenceBodies = {
  nfc: '<path d="M5 5a10 10 0 0 0 0 14M8 8a6 6 0 0 0 0 8M19 5a10 10 0 0 1 0 14M16 8a6 6 0 0 1 0 8"/><circle cx="12" cy="12" r="1"/>',
  'scan-line': '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/>',
} as const;

it.each([
  ['web', 'nfc'], ['android', 'nfc'],
  ['web', 'scan-line'], ['android', 'scan-line'],
] as const)('renders the selected %s reference geometry for %s independently of the kit table', (platform, name) => {
  const previous = Platform.OS;
  try {
    Object.defineProperty(Platform, 'OS', {configurable: true, value: platform});
    act(() => { tree = Renderer.create(<ScannerIcon name={name} size={32}/>); });
    const svg = tree!.root.findByType(SvgXml);
    expect(svg.props.xml).toContain(referenceBodies[name]);
    expect(svg.props.xml).toContain('stroke="#00597b"');
    expect(svg.props.xml).toContain('viewBox="0 0 24 24"');
    expect(svg.props.xml).toContain('stroke-width="2"');
    expect(svg.props.width).toBe(32);
    expect(svg.props.height).toBe(32);
    act(() => tree!.update(<ScannerIcon name={name} size={28} color="#123456"/>));
    expect(tree!.root.findByType(SvgXml).props.xml).toContain(referenceBodies[name]);
    expect(tree!.root.findByType(SvgXml).props.xml).toContain('stroke="#123456"');
    expect(tree!.root.findByType(SvgXml).props.width).toBe(28);
    expect(tree!.root.findByType(SvgXml).props.height).toBe(28);
    expect(tree!.root.findByType(SvgXml).props.xml).not.toBe(KIT_ICON_XML[name].replaceAll('currentColor', '#123456'));
  } finally {
    Object.defineProperty(Platform, 'OS', {configurable: true, value: previous});
  }
});
