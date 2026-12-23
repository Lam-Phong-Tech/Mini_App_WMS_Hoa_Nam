import { describe, expect, it } from "vitest";

import { getSupportStatus } from "@/services/contact-config";

type Intervals = Parameters<typeof getSupportStatus>[0];
const hours: Intervals = [
  { days: ["MON", "TUE", "WED", "THU", "FRI"], opens_at: "08:00", closes_at: "17:30" },
  { days: ["SAT"], opens_at: "08:00", closes_at: "12:00" },
];
/** Giờ Việt Nam → thời điểm tuyệt đối. 23/12/2026 là thứ Tư. */
const at = (local: string) => new Date(`${local}:00+07:00`);

describe("getSupportStatus", () => {
  it.each([
    ["2026-12-23T08:00", { open: true, until: "17:30" }],
    ["2026-12-23T17:29", { open: true, until: "17:30" }],
    ["2026-12-23T17:30", { open: false, reopensAt: "08:00", day: "Thứ Năm" }],
    ["2026-12-23T06:10", { open: false, reopensAt: "08:00", day: null }],
    ["2026-12-26T11:59", { open: true, until: "12:00" }],
    ["2026-12-26T12:00", { open: false, reopensAt: "08:00", day: "Thứ Hai" }],
    ["2026-12-27T10:00", { open: false, reopensAt: "08:00", day: "Thứ Hai" }],
  ])("%s", (local, expected) => expect(getSupportStatus(hours, at(local))).toEqual(expected));

  it("handles a lunch break, a weekly single shift and no published hours", () => {
    const split: Intervals = [{ days: ["WED"], opens_at: "13:00", closes_at: "17:00" }, { days: ["WED"], opens_at: "08:00", closes_at: "11:30" }];
    expect(getSupportStatus(split, at("2026-12-23T12:00"))).toEqual({ open: false, reopensAt: "13:00", day: null });
    expect(getSupportStatus(split, at("2026-12-23T18:00"))).toEqual({ open: false, reopensAt: "08:00", day: "Thứ Tư" });
    expect(getSupportStatus([], at("2026-12-23T12:00"))).toBeNull();
  });
});
