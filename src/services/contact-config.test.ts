import { describe, expect, it } from "vitest";

import { formatSupportDays, getSupportDays } from "@/services/contact-config";

describe("public contact presentation", () => {
  it("maps weekdays and groups consecutive days into Vietnamese ranges", () => {
    expect(formatSupportDays(["MON", "TUE", "WED", "THU", "FRI"])).toBe("Thứ Hai – Thứ Sáu");
    expect(formatSupportDays(["SAT"])).toBe("Thứ Bảy");
    expect(formatSupportDays(["MON", "WED", "THU", "SUN"])).toBe("Thứ Hai, Thứ Tư – Thứ Năm, Chủ Nhật");
  });

  it("plans the next seven days in Vietnam time, with dates, shifts and days off", () => {
    const intervals = [{ days: ["MON", "TUE", "WED", "THU", "FRI"] as const, opens_at: "08:00", closes_at: "17:30" }, { days: ["SAT"] as const, opens_at: "13:00", closes_at: "15:00" }, { days: ["SAT"] as const, opens_at: "08:00", closes_at: "12:00" }]
      .map((interval) => ({ ...interval, days: [...interval.days] }));
    // 18:00 UTC thứ Tư 30/12 đã là 01:00 thứ Năm 31/12 ở Việt Nam; tuần này bước sang năm mới.
    const days = getSupportDays(intervals, new Date("2026-12-30T18:00:00Z"));
    expect(days.map((day) => `${day.short} ${day.dayOfMonth}/${day.month}`).join(" ")).toBe("T5 31/12 T6 1/1 T7 2/1 CN 3/1 T2 4/1 T3 5/1 T4 6/1");
    expect(days.filter((day) => day.today).map((day) => day.date)).toEqual(["2026-12-31"]);
    expect(days.filter((day) => !day.shifts.length).map((day) => day.short)).toEqual(["CN"]);
    expect(days[2].shifts.map((shift) => shift.opens_at)).toEqual(["08:00", "13:00"]);
  });
});
