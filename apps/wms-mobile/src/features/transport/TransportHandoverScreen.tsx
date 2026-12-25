import React from 'react';
import { P04Action, P04Frame, P04Info } from '../inbound/P04Frame';

/** Máy chủ chưa có API bàn giao: màn này chỉ nói rõ điều đó, không gửi hay lưu gì.
 * Khi có API, nối `ShippingDetailsForm` vào đây. */
export function TransportHandoverScreen({ onBack }: { onBack: () => void }) {
  return (
    <P04Frame
      assetPack
      appearance="warehouse"
      title="Bàn giao vận chuyển"
      onBack={onBack}
      footer={<P04Action label="Về Trang chủ" secondary onPress={onBack} />}
    >
      <P04Info title="Chưa ghi nhận được bàn giao">
        Máy chủ kho chưa có chức năng bàn giao cho đơn vị vận chuyển. Hiện chưa
        có thông tin nào được gửi hoặc lưu từ màn này.
      </P04Info>
    </P04Frame>
  );
}
