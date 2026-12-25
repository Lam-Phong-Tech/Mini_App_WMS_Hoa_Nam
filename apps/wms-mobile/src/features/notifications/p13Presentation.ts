import type { NotificationItem } from '../../services/wms/notifications';
import type { HnHomeIconName } from '../../ui/HnHomeIcon';
import { vietnamTimeParts } from '../../time/vietnamTime';

export function notificationTime(value: string | null): string {
  const p = vietnamTimeParts(value);
  if (!p) return 'Chưa ghi nhận';
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
export function notificationShortTime(
  value: string | null,
  now: number,
): string {
  const p = vietnamTimeParts(value),
    today = vietnamTimeParts(now);
  if (!p) return '—';
  return today &&
    p.day === today.day &&
    p.month === today.month &&
    p.year === today.year
    ? `${p.hour}:${p.minute}`
    : `${p.day}/${p.month}`;
}
export function notificationKind(item: NotificationItem): {
  label: string;
  icon: HnHomeIconName;
} {
  const s = item.subject;
  const bt = String(s?.business_type ?? item.type ?? '').toUpperCase();
  const textContent = `${item.title ?? ''} ${item.message ?? ''}`.toLowerCase();

  if (
    bt === 'INBOUND' ||
    bt.includes('INBOUND') ||
    textContent.includes('nhập kho') ||
    textContent.includes('phiếu nhập')
  ) {
    return { label: 'Phiếu nhập kho', icon: 'document' };
  }
  if (
    bt === 'OUTBOUND' ||
    bt.includes('OUTBOUND') ||
    textContent.includes('xuất kho') ||
    textContent.includes('phiếu xuất')
  ) {
    return { label: 'Phiếu xuất kho', icon: 'document' };
  }
  if (
    bt === 'WARRANTY' ||
    bt.includes('WARRANTY') ||
    textContent.includes('bảo hành')
  ) {
    return { label: 'Hồ sơ bảo hành', icon: 'tool' };
  }
  if (bt.includes('INVENTORY') || textContent.includes('kiểm kê')) {
    return { label: 'Phiếu kiểm kê', icon: 'document' };
  }
  if (
    bt.includes('AUTH') ||
    bt.includes('USER') ||
    textContent.includes('tài khoản') ||
    textContent.includes('phân quyền') ||
    textContent.includes('người dùng') ||
    textContent.includes('vai trò') ||
    textContent.includes('mật khẩu')
  ) {
    return { label: 'Tài khoản & Phân quyền', icon: 'bell' };
  }
  if (
    textContent.includes('cảnh báo') ||
    item.severity === 'WARNING' ||
    item.severity === 'ERROR'
  ) {
    return { label: 'Cảnh báo hệ thống', icon: 'bell' };
  }
  if (item.title?.trim()) {
    return { label: 'Thông báo nghiệp vụ', icon: 'bell' };
  }
  return { label: 'Hệ thống', icon: 'bell' };
}
