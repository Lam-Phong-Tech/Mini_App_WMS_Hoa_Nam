import './src/theme/lockFontScaling';
import {AppRegistry, NativeModules} from 'react-native';
import App from './src/app/App';
import {name as appName} from './app.json';

// Developer readiness evidence only: names/presence, never tokens or user/business data.
const expected = {
  WmsSecureSession: ['getRefreshToken','setRefreshToken','clearRefreshToken'],
  P14RecoveryEntropy: ['createIdentity'],
  P12Documents: ['pickAttachment','cancelAttachmentPick','save','open','hashFile','cancel'],
  P18Preview: ['open','render','close'],
  WmsNfc: ['copyIdentifier','getStatus','readTag','writeNdefText','writeNdefTextToTag','cancel'],
  WmsMediaPermissions: ['cameraStatus','requestCamera'],
  HNImageQrScanner: ['decode'],
};
const modules = Object.fromEntries(Object.entries(expected).map(([name,methods]) =>
  [name, methods.every(method => typeof NativeModules[name]?.[method] === 'function')]));
console.info('HN_IOS_BRIDGES ' + JSON.stringify({modules,physicalNfcConfigured:false,pushConfigured:false}));
NativeModules.WmsBuildDiagnostics?.recordReadiness(modules);
AppRegistry.registerComponent(appName, () => App);
