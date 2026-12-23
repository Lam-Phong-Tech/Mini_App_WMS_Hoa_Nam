import { useSheetDrag } from "@/motion/sheet-drag";
import { useEffect, useMemo, useRef, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { LocationDto } from "@/types/public-api";

/** Bỏ dấu tiếng Việt để tìm "ben thanh" ra "Phường Bến Thành". */
export const foldVietnamese = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLocaleLowerCase("vi").trim();

const shortName = (name: string) => name.replace(/^(Thành phố|Tỉnh|Phường|Xã|Đặc khu)\s+/i, "");
/** Loại đơn vị ("Thành phố", "Phường"…) để ghi nhỏ dưới tên, thay cho việc lặp lại cả tên đầy đủ. */
export const locationKind = (name: string) => name.match(/^(Thành phố|Tỉnh|Phường|Xã|Đặc khu)\s+/i)?.[1] ?? "";

export const filterLocations = (items: LocationDto[], query: string) => {
  const needle = foldVietnamese(query);
  if (!needle) return items;
  return items.filter((item) => foldVietnamese(item.name).includes(needle));
};

/**
 * Ô chọn địa giới hành chính: bấm mở tấm chọn từ dưới lên, có ô tìm không dấu.
 * Danh sách phường/xã mỗi tỉnh có thể hơn 100 dòng nên không dùng <select>.
 */
export const LocationPicker = ({ id, label, placeholder, items, value, disabled, invalid, describedBy, onSelect }: {
  id: string;
  label: string;
  placeholder: string;
  items: LocationDto[];
  value: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onSelect: (item: LocationDto) => void;
}) => {
  const [open, setOpen] = useState(false);
  const drag = useSheetDrag(() => setOpen(false));
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => filterLocations(items, query), [items, query]);
  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 220);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, [open]);

  return <>
    <button type="button" id={id} className={`order-location-field${value ? " has-value" : ""}`} disabled={disabled}
      aria-haspopup="dialog" aria-invalid={invalid || undefined} aria-describedby={describedBy} onClick={() => setOpen(true)}>
      <span>{value || placeholder}</span><UiIcon name="chevronDown" size={18} />
    </button>
    {open ? <div className="order-sheet order-location-sheet" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="order-sheet__panel" role="dialog" aria-modal="true" aria-label={label}>
        <header className="order-location-sheet__head order-sheet__grab" {...drag}>
          <h2>{label}</h2>
          <button type="button" aria-label="Đóng" onClick={() => setOpen(false)}><UiIcon name="x" size={20} /></button>
        </header>
        <label className="order-location-sheet__search">
          <UiIcon name="search" size={18} />
          <input ref={searchRef} type="search" value={query} placeholder="Tìm nhanh, gõ không dấu cũng được" aria-label={`Tìm ${label.toLocaleLowerCase("vi")}`} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {query.trim() && results.length ? <p className="order-location-sheet__count" role="status">{results.length} kết quả</p> : null}
        <ul className="order-location-sheet__list">
          {results.map((item) => <li key={item.code}>
            <button type="button" className={item.name === value ? "is-selected" : ""} onClick={() => { onSelect(item); setOpen(false); }}>
              <span><b>{shortName(item.name)}</b>{locationKind(item.name) ? <small>{locationKind(item.name)}</small> : null}</span>
              {item.name === value ? <UiIcon name="check" size={18} /> : null}
            </button>
          </li>)}
          {!results.length ? <li className="order-location-sheet__empty">Không tìm thấy “{query}”.</li> : null}
        </ul>
      </div>
    </div> : null}
  </>;
};
