import { useEffect, useRef } from "react";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { AVAILABILITY_PRESENTATION, AvailabilityFilterValue } from "@/catalogue/availability-presentation";

export type { AvailabilityFilterValue } from "@/catalogue/availability-presentation";

interface AvailabilityFilterProps {
  value: AvailabilityFilterValue;
  onChange: (value: AvailabilityFilterValue) => void;
}

const OPTIONS: Array<{ value: AvailabilityFilterValue; label: string; icon: UiIconName }> = [
  { value: "ALL", label: "Tất cả", icon: "checkCircle" },
  { value: "IN_STOCK", ...AVAILABILITY_PRESENTATION.IN_STOCK },
  { value: "PREORDER", ...AVAILABILITY_PRESENTATION.PREORDER },
];

/**
 * Availability is intentionally a client-side presentation filter. The public
 * product API does not advertise an availability query parameter, so keeping
 * this state outside ProductQuery avoids sending unsupported filters upstream.
 */
export const AvailabilityFilter = ({ value, onChange }: AvailabilityFilterProps) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  // Chữ hệ thống to thì ba ô không vừa một hàng: luôn đưa ô đang chọn vào chỗ nhìn thấy.
  useEffect(() => {
    const rail = railRef.current;
    const active = rail?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (!rail || !active || rail.scrollWidth <= rail.clientWidth) return;
    const left = active.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft;
    rail.scrollTo({ left: left - (rail.clientWidth - active.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);
  return (
  <section className="availability-filter" aria-label="Tình trạng hàng">
    <span className="availability-filter__label">Tình trạng hàng</span>
    <div className="availability-filter__options" ref={railRef}>
      {OPTIONS.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={active ? "is-active" : ""}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {active ? <span className="availability-filter__pill" aria-hidden="true" /> : null}
            <span className="availability-filter__text">
              {option.value === "ALL" ? null : <UiIcon name={option.icon} size={16} />}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  </section>
  );
};
