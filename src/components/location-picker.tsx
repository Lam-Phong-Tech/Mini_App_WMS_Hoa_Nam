import { INPUT_LIMITS, keepNames, limitTyping, SEARCH_FIELD_PROPS } from "@/validation/text-input";
import { useEffect, useMemo, useRef, useState } from "react";

import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { UiIcon } from "@/components/ui-icon";
import { LocationDto } from "@/types/public-api";

/** Bỏ dấu tiếng Việt để tìm "ben thanh" ra "Phường Bến Thành". */
export const foldVietnamese = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLocaleLowerCase("vi").trim();

const shortName = (name: string) => name.replace(/^(Thành phố|Tỉnh|Phường|Xã|Đặc khu)\s+/i, "");
/** Loại đơn vị ("Thành phố", "Phường"…) để ghi nhỏ dưới tên, thay cho việc lặp lại cả tên đầy đủ. */
export const locationKind = (name: string) => name.match(/^(Thành phố|Tỉnh|Phường|Xã|Đặc khu)\s+/i)?.[1] ?? "";

/** "tp hue", "phuong ben thanh": phần loại đơn vị ở đầu không dùng để so tên. */
const KIND_WORDS = /^(thanh pho|tp\.?|tinh|phuong|p\.|xa|x\.|dac khu)(\s+|$)/;
const KIND_IN_FULL: Record<string, string> = { tp: "thanh pho", "tp.": "thanh pho", "p.": "phuong", "x.": "xa" };

/**
 * Tìm không dấu theo tên riêng: gõ "ha" không ra "Thành phố Hồ Chí Minh" chỉ vì chữ "Thành".
 * Tên bắt đầu bằng chữ đang gõ đứng trước, rồi tới tên có một tiếng bắt đầu như vậy.
 */
export const filterLocations = (items: LocationDto[], query: string) => {
  const typed = foldVietnamese(query);
  if (!typed) return items;
  const kind = typed.match(KIND_WORDS)?.[1] ?? "";
  const needle = typed.replace(KIND_WORDS, "");
  const rank = (item: LocationDto) => {
    const full = foldVietnamese(item.name);
    // Mới gõ "phường": lọc theo loại đơn vị.
    if (!needle) return full.startsWith(KIND_IN_FULL[kind] ?? kind) ? 0 : 4;
    const name = foldVietnamese(shortName(item.name));
    return name.startsWith(needle) ? 0 : name.includes(` ${needle}`) ? 1 : name.includes(needle) ? 2 : full.startsWith(typed) ? 3 : 4;
  };
  return items.map((item) => ({ item, order: rank(item) })).filter((entry) => entry.order < 4)
    .sort((first, second) => first.order - second.order).map((entry) => entry.item);
};

/** Tìm lại mục theo tên đã lưu từ lần trước: khớp nguyên văn, không thì khớp không dấu và bỏ chữ "Phường", "Xã". */
export const matchLocation = (items: LocationDto[], name: string): LocationDto | null => {
  const exact = items.find((item) => item.name === name);
  if (exact) return exact;
  const needle = foldVietnamese(shortName(name));
  const same = needle ? items.filter((item) => foldVietnamese(shortName(item.name)) === needle) : [];
  return same.length === 1 ? same[0] : null;
};

/**
 * Ô chọn địa giới hành chính: bấm mở tấm chọn từ dưới lên, có ô tìm không dấu.
 * Danh sách phường/xã mỗi tỉnh có thể hơn 100 dòng nên không dùng <select>.
 */
export const LocationPicker = ({ id, label, placeholder, items, value, disabled, invalid, describedBy, popular, total, context, note, onSelect }: {
  id: string;
  label: string;
  placeholder: string;
  items: LocationDto[];
  value: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Tên các mục hay chọn, hiện thành chip trên đầu khi chưa tìm. */
  popular?: string[];
  /** Danh từ đếm cho dòng "Tất cả 34 …". */
  total?: string;
  /** Đang chọn bên trong đâu (tỉnh của phường, xã) và nút "Đổi". */
  context?: { name: string; onChange: () => void };
  note?: string;
  onSelect: (item: LocationDto) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [shown, closing] = useLingering(open || null);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => filterLocations(items, query), [items, query]);
  const shortcuts = (popular ?? []).flatMap((name) => items.find((item) => shortName(item.name) === name) ?? []);
  useEffect(() => { if (open) setQuery(""); }, [open]);
  const listRef = useRef<HTMLUListElement>(null);
  // Mở lại thì danh sách đứng đúng chỗ mục đang chọn.
  useEffect(() => {
    const chosen = open ? listRef.current?.querySelector<HTMLElement>(".is-selected") : null;
    const body = chosen?.closest<HTMLElement>(".hn-sheet__body");
    if (!chosen || !body) return;
    const frame = body.getBoundingClientRect();
    const box = chosen.getBoundingClientRect();
    if (box.bottom > frame.bottom) body.scrollTop += box.top - frame.top - (frame.height - box.height) / 2;
  }, [open]);

  const choose = (item: LocationDto) => { onSelect(item); setOpen(false); };

  return <>
    <button type="button" id={id} className={`order-location-field${value ? " has-value" : ""}`} disabled={disabled}
      aria-haspopup="dialog" aria-invalid={invalid || undefined} aria-describedby={describedBy} onClick={() => setOpen(true)}>
      <span>{value || placeholder}</span><UiIcon name="chevronDown" size={18} />
    </button>
    {shown ? <BottomSheet tall className="location-sheet" title={label} closing={closing} onClose={() => setOpen(false)} head={<>
        {context ? <p className="location-sheet__context"><span>Thuộc <b>{keepNames(context.name)}</b></span><button type="button" className="stage-link" onClick={() => { setOpen(false); window.setTimeout(context.onChange, 0); }}>Đổi tỉnh</button></p> : null}
        <label className="sheet-search">
          <UiIcon name="search" size={20} />
          <input ref={searchRef} type="search" enterKeyHint="search" value={query} placeholder={`Tìm ${total ?? "nhanh"}`} aria-label={`Tìm ${label.toLocaleLowerCase("vi")}`} maxLength={INPUT_LIMITS.search} {...SEARCH_FIELD_PROPS} onChange={(event) => setQuery(limitTyping(event.target.value, INPUT_LIMITS.search))} />
          {query ? <button type="button" aria-label="Xóa chữ đã gõ" onClick={() => { setQuery(""); searchRef.current?.focus(); }}><UiIcon name="x" size={18} /></button> : null}
        </label>
      </>}>
        {!query.trim() && shortcuts.length ? <div className="location-sheet__popular"><p>Hay chọn</p>
          {shortcuts.map((item) => <button key={item.code} type="button" className={item.name === value ? "is-selected" : ""} onClick={() => choose(item)}>{shortName(item.name) === "Hồ Chí Minh" ? "TP. Hồ Chí Minh" : shortName(item.name)}</button>)}
        </div> : null}
        {results.length ? <p className="location-sheet__count" role="status">{query.trim() ? `${results.length} kết quả` : total ? `Tất cả ${items.length} ${total}` : null}</p> : null}
        {results.length ? <ul className="location-sheet__list" ref={listRef}>
          {results.map((item) => <li key={item.code}>
            <button type="button" className={item.name === value ? "is-selected" : ""} aria-current={item.name === value || undefined} onClick={() => choose(item)}>
              <span>{item.name}</span>
              {item.name === value ? <UiIcon name="check" size={20} /> : null}
            </button>
          </li>)}
        </ul> : <p className="location-sheet__empty" role="status">Không tìm thấy “{query.trim()}”. Kiểm tra lại cách viết hoặc gõ ít chữ hơn.</p>}
        {note && !query.trim() ? <p className="location-sheet__note"><UiIcon name="info" size={18} />{note}</p> : null}
    </BottomSheet> : null}
  </>;
};
