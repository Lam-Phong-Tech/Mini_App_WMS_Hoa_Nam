import { useState } from "react";

import { formatTimeRange } from "@/order/order-history";
import { getSupportDays, getSupportStatus, type SupportDayPlan } from "@/services/contact-config";
import { SupportHoursDto } from "@/types/public-api";

type Intervals = NonNullable<SupportHoursDto["intervals"]>;

const minutesOf = (clock: string) => { const [hours, minutes] = clock.split(":").map(Number); return hours * 60 + (minutes || 0); };
const pad = (value: number) => String(value).padStart(2, "0");

/** "3 giờ", "hơn 3 giờ", "45 phút". */
export const formatTimeLeft = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes} phút`;
  return `${minutes % 60 ? "hơn " : ""}${hours} giờ`;
};

const describeToday = (intervals: Intervals, now: Date, minutes: number): { open: boolean; text: string } | null => {
  const status = getSupportStatus(intervals, now);
  if (!status) return null;
  if (status.open) return { open: true, text: `Đang làm việc, còn ${formatTimeLeft(minutesOf(status.until) - minutes)}` };
  return { open: false, text: status.day ? `Mở lại ${status.reopensAt} ${status.day}` : `Mở cửa lúc ${status.reopensAt}` };
};

/**
 * Giờ hỗ trợ: tờ lịch của ngày đang xem, thanh giờ trong ngày kèm vạch "bây giờ", và bảy ngày tới để chạm xem.
 * Mọi ngày giờ tính theo giờ Việt Nam.
 */
export const SupportHours = ({ intervals, now, note }: { intervals: Intervals; now: Date; note?: string | null }) => {
  const days = getSupportDays(intervals, now);
  const [picked, setPicked] = useState(days[0].date);
  // Qua nửa đêm thì ngày đã chọn có thể không còn trong danh sách.
  const day: SupportDayPlan = days.find((item) => item.date === picked) ?? days[0];
  const local = new Date(now.getTime() + 7 * 3_600_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const index = days.indexOf(day);
  // Lịch lặp lại theo tuần: ngày nghỉ thì tìm ngày làm việc kế tiếp, hết tuần thì vòng lại đầu tuần.
  const reopens = day.shifts.length ? null : [...days.slice(index + 1), ...days.slice(0, index)].find((item) => item.shifts.length) ?? null;
  const state = reopens ? { open: false, text: `Mở lại ${reopens.shifts[0].opens_at} ${reopens.label}` } : day.today ? describeToday(intervals, now, minutes) : null;
  // Thang giờ chung cho cả tuần, để đổi ngày thì thanh dài ngắn so sánh được với nhau.
  const from = Math.min(...intervals.map((item) => minutesOf(item.opens_at))) - 60;
  const to = Math.max(...intervals.map((item) => minutesOf(item.closes_at))) + 60;
  const place = (value: number) => `${(Math.max(0, Math.min(1, (value - from) / (to - from))) * 100).toFixed(2)}%`;
  // Mốc trên thang là đúng giờ mở và giờ đóng của ngày đang xem; hai mốc quá sát thì bỏ mốc sau.
  const ticks = day.shifts.flatMap((shift) => [minutesOf(shift.opens_at), minutesOf(shift.closes_at)])
    .filter((mark, index, marks) => !index || mark - marks[index - 1] >= (to - from) / 6);
  const hours = day.shifts.map((shift) => formatTimeRange(`${shift.opens_at}-${shift.closes_at}`)).join(", ");
  return <section className="support-hours" aria-labelledby="support-hours-title">
    <h2 id="support-hours-title">Giờ hỗ trợ</h2>
    <div className="support-hours__day" aria-live="polite">
      <span className="support-hours__leaf" aria-hidden="true"><small>Tháng {day.month}</small><b>{pad(day.dayOfMonth)}</b></span>
      <div>
        <p className="support-hours__name">{day.label}{day.today ? ", hôm nay" : ""}<span className="sr-only">, ngày {day.dayOfMonth} tháng {day.month}</span></p>
        <p className="support-hours__time">{hours || "Nghỉ"}</p>
        {state ? <p className={`support-hours__state${state.open ? " is-open" : ""}`}><i aria-hidden="true" />{state.text}</p> : null}
      </div>
    </div>
    <div className={`support-hours__bar${day.shifts.length ? "" : " is-off"}`} aria-hidden="true">
      <div>
        {day.shifts.map((shift) => <span key={shift.opens_at} style={{ left: place(minutesOf(shift.opens_at)), right: `calc(100% - ${place(minutesOf(shift.closes_at))})` }} />)}
        {day.today && minutes >= from && minutes <= to ? <i style={{ left: place(minutes) }} /> : null}
      </div>
      <p>{ticks.map((mark) => <small key={mark} style={{ left: place(mark) }}>{pad(Math.floor(mark / 60))}:{pad(mark % 60)}</small>)}</p>
    </div>
    <ol className="support-hours__week">{days.map((item) => <li key={item.date}>
      <button type="button" className={item.shifts.length ? undefined : "is-off"} aria-pressed={item.date === day.date} onClick={() => setPicked(item.date)}
        aria-label={`${item.label} ${item.dayOfMonth}/${item.month}${item.today ? " (hôm nay)" : ""}: ${item.shifts.length ? item.shifts.map((shift) => `${shift.opens_at} đến ${shift.closes_at}`).join(", ") : "nghỉ"}`}>
        <small>{item.short}</small><b>{item.dayOfMonth}</b><i />
      </button>
    </li>)}</ol>
    {note ? <p className="support-hours__note">{note}</p> : null}
  </section>;
};
