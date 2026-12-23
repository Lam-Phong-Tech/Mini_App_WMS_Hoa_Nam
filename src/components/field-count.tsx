/** Bộ đếm ký tự: chỉ hiện khi đã dùng từ 80% giới hạn, để khách biết vì sao không gõ thêm được. */
export const FieldCount = ({ value, max }: { value: string; max: number }) => value.length < max * 0.8 ? null
  : <small className={`field-count${value.length >= max ? " is-full" : ""}`} role="status">{value.length >= max ? "Đã đủ " : ""}{value.length.toLocaleString("vi-VN")}/{max.toLocaleString("vi-VN")} ký tự</small>;
