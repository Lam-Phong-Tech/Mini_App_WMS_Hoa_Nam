import '../../src/theme/lockFontScaling';
import {AppRegistry} from 'react-native';
import {name as appName} from '../../app.json';
import {IOSVisualRegression} from './visualRegression';
// HN_IOS_QA_ONLY: this entry is never used for the signed iPhone archive.
AppRegistry.registerComponent(appName, () => IOSVisualRegression);
