import {Platform} from 'react-native';

/** Web follows the supplied Scanner boards. Native retains its current kit. */
export const SCANNER_ARIAL_FAMILY: string | undefined =
  Platform.OS === 'web' ? 'Arial' : Platform.OS === 'android' ? 'Inter' : undefined;
