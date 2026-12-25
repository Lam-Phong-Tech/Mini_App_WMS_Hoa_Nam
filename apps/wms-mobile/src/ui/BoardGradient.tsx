import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';

/** CSS-angle gradient line for a real rectangular native component. */
export function boardGradientLine(width: number, height: number, angle: number) {
  const radians = angle * Math.PI / 180;
  const dx = Math.sin(radians), dy = -Math.cos(radians);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  return {x1: (width - dx * length) / 2, y1: (height - dy * length) / 2,
    x2: (width + dx * length) / 2, y2: (height + dy * length) / 2};
}

/** Decorative gradient, not an image or a substitute for content/layout. */
export function BoardGradient({id, start, end, angle}: {id: string; start: string; end: string; angle: number}) {
  const [size, setSize] = useState({width: 1, height: 1});
  const line = boardGradientLine(size.width, size.height, angle);
  return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}
    onLayout={event => {
      const {width, height} = event.nativeEvent.layout;
      if (width > 0 && height > 0 && (width !== size.width || height !== size.height)) setSize({width, height});
    }}>
    <Svg width="100%" height="100%" accessible={false}>
      <Defs><LinearGradient id={id} gradientUnits="userSpaceOnUse" {...line}>
        <Stop offset="0" stopColor={start}/><Stop offset="1" stopColor={end}/>
      </LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`}/>
    </Svg>
  </View>;
}
