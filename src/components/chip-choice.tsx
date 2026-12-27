import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/motion/reduced-motion";

interface ChipChoiceProps<T extends string> {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string }[];
  /** Xuống dòng khi không đủ chỗ (danh sách ngắn, khách cần thấy hết). Mặc định là vuốt ngang. */
  wrap?: boolean;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (value: T) => void;
}

/** Hàng nút chọn một: ngày nhận, khung giờ, bộ lọc. Khách thấy ngay mọi lựa chọn, không phải mở danh sách. */
export const ChipChoice = <T extends string>({ name, legend, value, options, wrap = false, id, disabled = false, invalid = false, describedBy, onChange }: ChipChoiceProps<T>) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  // Mở lại tấm hoặc vừa chọn mục nằm ở mép: mục đang chọn phải nằm trọn trong khung nhìn, không bắt khách vuốt đi tìm.
  useEffect(() => {
    const glide = opened.current && !prefersReducedMotion();
    opened.current = true;
    const row = rowRef.current;
    const chosen = row?.querySelector("input:checked")?.closest("label");
    if (!row || !chosen || row.scrollWidth <= row.clientWidth) return;
    const frame = row.getBoundingClientRect();
    const box = chosen.getBoundingClientRect();
    row.scrollTo({ left: row.scrollLeft + box.left - frame.left - (frame.width - box.width) / 2, behavior: glide ? "smooth" : "auto" });
  }, [value]);
  return <fieldset className={`chip-choice${wrap ? " chip-choice--wrap" : ""}`} id={id} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
    <legend>{legend}</legend>
    <div ref={rowRef}>{options.map((option) => <label key={option.value}>
      <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} /><span>{option.label}</span>
    </label>)}</div>
  </fieldset>;
};
