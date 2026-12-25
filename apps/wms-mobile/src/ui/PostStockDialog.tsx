import React, { useState } from 'react';
import { P04Action } from '../features/inbound/P04Frame';
import { Dialog } from './Dialog';
import { Input } from './Input';

/** Hỏi lại trước khi ghi nhận nhập hoặc xuất kho; thiếu hàng thì bắt nhập lý do. */
export function PostStockDialog({
  title,
  message,
  confirmLabel,
  reasonLabel,
  maxLength,
  writing,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  /** Có giá trị khi phiếu còn thiếu và bắt buộc nhập lý do. */
  reasonLabel?: string;
  maxLength: number;
  writing: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}): React.ReactElement {
  const [reason, setReason] = useState('');
  return (
    <Dialog
      visible
      title={title}
      message={message}
      dismissible={!writing}
      dismissOnBackdrop={false}
      onDismiss={onClose}
    >
      {!!reasonLabel && (
        <Input
          label={reasonLabel}
          value={reason}
          maxLength={maxLength}
          editable={!writing}
          onChangeText={setReason}
        />
      )}
      <P04Action
        label={confirmLabel}
        loading={writing}
        disabled={!!reasonLabel && !reason.trim()}
        onPress={() => onConfirm(reason)}
      />
      <P04Action label="Chưa" secondary disabled={writing} onPress={onClose} />
    </Dialog>
  );
}
