import { UiIcon } from "@/components/ui-icon";

/** Nút vuông mở tấm "Lọc và sắp xếp", kèm số bộ lọc đang bật. */
export const FilterButton = ({ count, onClick }: { count: number; onClick: () => void }) => (
  <button type="button" className={`filter-button${count ? " is-active" : ""}`} aria-label={`Bộ lọc & sắp xếp${count ? ` (${count})` : ""}`} onClick={onClick}>
    <UiIcon name="sliders" size={20} />{count ? <b aria-hidden="true">{count}</b> : null}
  </button>
);
