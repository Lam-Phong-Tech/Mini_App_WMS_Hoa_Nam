import { describe, expect, it } from "vitest";

import { formatSupportDays, getSupportWeek } from "@/services/contact-config";

describe("public contact presentation", () => {
  it("maps weekdays and groups consecutive days into Vietnamese ranges", () => {
    expect(formatSupportDays(["MON", "TUE", "WED", "THU", "FRI"])).toBe("Thứ Hai – Thứ Sáu");
    expect(formatSupportDays(["SAT"])).toBe("Thứ Bảy");
    expect(formatSupportDays(["MON", "WED", "THU", "SUN"])).toBe("Thứ Hai, Thứ Tư – Thứ Năm, Chủ Nhật");
  });

  it("builds the week strip in Vietnam time, with today and the days off", () => {
    const intervals = [{ days: ["MON", "TUE", "WED", "THU", "FRI"] as const, opens_at: "08:00", closes_at: "17:30" }, { days: ["SAT"] as const, opens_at: "08:00", closes_at: "12:00" }]
      .map((interval) => ({ ...interval, days: [...interval.days] }));
    // 18:00 UTC Chủ Nhật 27/12 đã là 01:00 thứ Hai ở Việt Nam.
    const week = getSupportWeek(intervals, new Date("2026-12-27T18:00:00Z"));
    expect(week.map((day) => day.short).join(" ")).toBe("T2 T3 T4 T5 T6 T7 CN");
    expect(week.filter((day) => day.today).map((day) => day.short)).toEqual(["T2"]);
    expect(week.filter((day) => !day.open).map((day) => day.short)).toEqual(["CN"]);
  });
});
