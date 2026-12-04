import React, {forwardRef, Suspense} from 'react';
import {ActivityIndicator, Platform, StyleSheet, View} from 'react-native';
import {Camera as CameraKitCamera, type CameraApi} from 'react-native-camera-kit';

type Props = React.ComponentPropsWithoutRef<typeof CameraKitCamera>;

/** One preview policy for all warehouse scanners. Permission, lifecycle and
 * code ownership remain in the caller; this component never fabricates reads. */
export const ScannerCamera = forwardRef<CameraApi, Props>(function ScannerCamera(props, ref) {
  const ios = Platform.OS === 'ios';
  return (
    <Suspense fallback={<View style={props.style} testID="scanner.camera.loading"><ActivityIndicator /></View>}>
      <CameraKitCamera
        {...props}
        ref={ref}
        resizeMode={props.resizeMode ?? (ios ? 'cover' : undefined)}
        // Metadata output is essential at scanner startup, not deferred work.
        // Camera Kit 18 otherwise defers it by default on iOS 26 and newer.
        {...(ios ? {iOsDeferredStart: false} : {})}
        style={ios ? [StyleSheet.absoluteFill, props.style] : props.style}
      />
    </Suspense>
  );
});

export {CameraType} from 'react-native-camera-kit';
