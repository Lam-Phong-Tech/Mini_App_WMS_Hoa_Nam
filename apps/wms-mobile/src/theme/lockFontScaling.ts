import { Text as RNText, TextInput as RNTextInput } from 'react-native';

/**
 * Khóa font chữ cố định 100% trên toàn bộ ứng dụng (đồng bộ trên cả 24 bộ màn hình):
 * - Ngăn chặn hệ điều hành (Android / iOS / Mobile Browser) tự động scale / phóng to / thu nhỏ
 *   khi người dùng cài đặt cỡ chữ hệ thống to nhất hoặc nhỏ nhất.
 * - Giữ nguyên tuyệt đối kích thước font, line-height, padding, touch-target,
 *   tránh vỡ layout, tràn text hay xô lệch giao diện.
 */
export function lockFontScalingGlobally(): void {
  // 1. Monkey-patch render method nếu Text/TextInput là forwardRef (React Native Web & modern RN)
  if (RNText && typeof (RNText as any).render === 'function') {
    const origTextRender = (RNText as any).render;
    (RNText as any).render = function (props: any, ref: any) {
      const mergedProps = Object.assign(
        {
          allowFontScaling: false,
          maxFontSizeMultiplier: 1,
        },
        props,
        {
          allowFontScaling: false,
          maxFontSizeMultiplier: 1,
        },
      );
      return origTextRender(mergedProps, ref);
    };
  }

  if (RNTextInput && typeof (RNTextInput as any).render === 'function') {
    const origInputRender = (RNTextInput as any).render;
    (RNTextInput as any).render = function (props: any, ref: any) {
      const mergedProps = Object.assign(
        {
          allowFontScaling: false,
          maxFontSizeMultiplier: 1,
        },
        props,
        {
          allowFontScaling: false,
          maxFontSizeMultiplier: 1,
        },
      );
      return origInputRender(mergedProps, ref);
    };
  }

  // 2. Set defaultProps trên Text & TextInput cho các class component / native HostComponent
  try {
    const textProto = RNText as any;
    if (textProto) {
      textProto.defaultProps = textProto.defaultProps || {};
      textProto.defaultProps.allowFontScaling = false;
      textProto.defaultProps.maxFontSizeMultiplier = 1;
    }
  } catch {
    // Ignore sealed object
  }

  try {
    const inputProto = RNTextInput as any;
    if (inputProto) {
      inputProto.defaultProps = inputProto.defaultProps || {};
      inputProto.defaultProps.allowFontScaling = false;
      inputProto.defaultProps.maxFontSizeMultiplier = 1;
    }
  } catch {
    // Ignore sealed object
  }
}

// Chạy tự động ngay khi module được nạp
lockFontScalingGlobally();
