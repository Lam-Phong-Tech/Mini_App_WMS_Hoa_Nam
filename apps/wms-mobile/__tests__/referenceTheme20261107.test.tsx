import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Platform, StyleSheet, Text as NativeText} from 'react-native';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {ScannerNativeText} from '../src/ui/ScannerNativeText';

test('web preserves the explicit board font instead of substituting Inter', async () => {
  const previous = Platform.OS;
  Object.defineProperty(Platform, 'OS', {configurable:true,value:'web'});
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree=Renderer.create(<ThemeProvider fontFamily="Public Sans"><Text>Public board</Text><Text style={{fontFamily:'Arial'}}>Arial board</Text><ScannerNativeText style={{fontFamily:'Public Sans'}}>Public native presenter</ScannerNativeText><ScannerNativeText>Inherited public board</ScannerNativeText></ThemeProvider>); });
    const leaves=tree!.root.findAllByType(NativeText);
    expect(leaves.map(x=>StyleSheet.flatten(x.props.style).fontFamily)).toEqual(['Public Sans','Arial','Public Sans','Public Sans']);
  } finally {
    if (tree!) await act(async()=>tree.unmount());
    Object.defineProperty(Platform, 'OS', {configurable:true,value:previous});
  }
});

// Independent fixtures from the selected primary Home CSS, not HN_UI itself:
// ScannerHNApp/docs/review/runtime/flows/home/style.css:2,10 and approved roles.
// Parent's R5/web/live-viewer-button-paints.json additionally verifies00597b on
// actual AppQR at411x914. Immutable Ocean/Light is still asserted separately.
const scannerReferenceRoles = {
  canvas: '#f1f7f9', selected: '#eef9fb', textPrimary: '#08354e',
  textSecondary: '#486791', textMuted: '#597586', textLink: '#005577',
  border: '#e2ebf0', primary: '#00597b', primaryHover: '#006b8c',
  secondaryForeground: '#00597b',
} as const;

test.each(['web', 'android'] as const)('the selected Scanner profile on %s preserves the immutable kit and non-overridden roles', platform => {
  const previous = Platform.OS;
  try {
    Object.defineProperty(Platform, 'OS', {configurable: true, value: platform});
    jest.isolateModules(() => {
      Object.defineProperty(require('react-native').Platform, 'OS', {configurable: true, value: platform});
      const {HN_UI, UI_KIT_COLORS, UI_KIT_ROLE_ALIASES} = require('../src/theme/uiKitV3');
      const {HN_HOME} = require('../src/ui/hnHomeTokens');
      const source = require('../assets/ui-kit-v3/tokens/source.json');
      expect(UI_KIT_COLORS).toEqual(source.themes['ocean-light']);
      expect(UI_KIT_COLORS['action.primary.bg']).toBe('#0C6286');
      expect(Object.keys(HN_UI).sort()).toEqual(Object.keys(UI_KIT_ROLE_ALIASES).sort());
      for (const [alias, role] of Object.entries(UI_KIT_ROLE_ALIASES)) {
        const expected = Object.prototype.hasOwnProperty.call(scannerReferenceRoles, alias)
          ? scannerReferenceRoles[alias as keyof typeof scannerReferenceRoles]
          : source.themes['ocean-light'][role as string];
        expect(HN_UI[alias]).toBe(expected);
      }
      expect(Object.isFrozen(HN_UI)).toBe(true);
      expect(Object.isFrozen(UI_KIT_COLORS)).toBe(true);
      expect(HN_HOME.ink).toBe('#08354e');
      expect(HN_HOME.blue).toBe('#00597b');
      expect(HN_HOME.navSelected).toBe('#eef9fb');
      expect(HN_HOME.scan).toBe('#007399');
      expect(HN_HOME.line).toBe('#e2ebf0');
    });
  } finally {
    Object.defineProperty(Platform, 'OS', {configurable: true, value: previous});
  }
});
