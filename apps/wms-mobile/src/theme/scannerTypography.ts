import {Platform} from 'react-native';

/** Both native platforms use the bundled Inter family. Leaving iOS undefined
 * falls back to San Francisco and changes line wrapping versus the same kit. */
export const SCANNER_ARIAL_FAMILY: string | undefined =
  Platform.OS === 'web' ? 'Arial' : 'Inter';
