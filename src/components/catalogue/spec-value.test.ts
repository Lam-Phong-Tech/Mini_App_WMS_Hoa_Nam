import { describe, expect, it } from "vitest";

import { formatSpecText, splitSpecValue } from "@/components/catalogue/spec-value";

describe("giá trị thông số", () => {
  it("đơn vị viết một kiểu dù dữ liệu lúc dính lúc rời", () => {
    expect(formatSpecText("20V")).toBe("20 V");
    expect(formatSpecText("20 V")).toBe("20 V");
    expect(formatSpecText("Lục giác 6,35mm")).toBe("Lục giác 6,35 mm");
    expect(formatSpecText("Ø125mm")).toBe("Ø125 mm");
    expect(formatSpecText("2.0Ah × 2")).toBe("2.0 Ah × 2");
  });

  it("không đụng tới chữ không phải đơn vị", () => {
    expect(formatSpecText("26 chi tiết")).toBe("26 chi tiết");
    expect(formatSpecText("DCPL2045")).toBe("DCPL2045");
    expect(formatSpecText("Pin DCB120-2")).toBe("Pin DCB120-2");
  });

  it("khoảng số dùng gạch ngang dài, mã máy giữ nguyên gạch nối", () => {
    expect(formatSpecText("0-4.200/phút")).toBe("0–4.200/phút");
    expect(formatSpecText("6-15mm")).toBe("6–15 mm");
    expect(splitSpecValue(formatSpecText("35-800 mm"))).toEqual(["35–800", "mm"]);
  });

  it("tách số lớn và đơn vị nhỏ, giá trị bằng chữ giữ nguyên", () => {
    expect(splitSpecValue("45 N.m")).toEqual(["45", "N.m"]);
    expect(splitSpecValue("Ø125 mm")).toEqual(["Ø125", "mm"]);
    expect(splitSpecValue("Pin sạc")).toEqual(["Pin sạc", ""]);
  });
});
