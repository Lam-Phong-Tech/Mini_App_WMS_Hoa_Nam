import { useLayoutEffect, useRef } from "react";

/** Hàng chọn một trong vài nhóm; nền của nhóm đang chọn trượt theo (kiểu "animated tabs"). */
export const SegmentedTabs = <T extends string>({ label, items, value, onChange }: {
  label: string;
  items: ReadonlyArray<{ value: T; label: string }>;
  value: T | undefined;
  onChange: (value: T) => void;
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return undefined;
    const place = () => {
      const active = row.querySelector<HTMLElement>("[aria-pressed='true']");
      if (!active) return;
      row.style.setProperty("--pill-x", `${active.offsetLeft}px`);
      row.style.setProperty("--pill-w", `${active.offsetWidth}px`);
      row.scrollTo({ left: active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2, behavior: "smooth" });
    };
    place();
    // Chỉ bật trượt sau lần đặt đầu tiên, để lúc mở trang nền không chạy từ mép vào.
    const frame = window.requestAnimationFrame(() => { row.dataset.ready = ""; });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(row);
    return () => { window.cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [value, items.length]);
  return <div ref={ref} className="segmented-tabs" role="group" aria-label={label}>
    <span className="segmented-tabs__pill" aria-hidden="true" />
    {items.map((item) => <button key={item.value} type="button" aria-pressed={item.value === value} onClick={() => { if (item.value !== value) onChange(item.value); }}>{item.label}</button>)}
  </div>;
};
