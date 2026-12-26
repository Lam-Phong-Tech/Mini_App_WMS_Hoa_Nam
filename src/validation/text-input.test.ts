import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { cleanLine, cleanParagraph, formatLocalPhone, getAddressError, getNameError, getNoteError, INPUT_LIMITS, isOrderCode, keepNames, limitTyping, normalizeOrderCode, SEARCH_FIELD_PROPS, toAllowedName, toSearchTerm, typeName, typeOrderCode, typePhone, typeQuantity, typeVoucher, isSafePathSegment } from "@/validation/text-input";

describe("làm sạch", () => {
  it("bỏ ký tự ẩn, ký tự đảo chiều và gộp khoảng trắng", () => {
    expect(cleanLine("  An\u200B \u202EBình\u0000\t Lê ")).toBe("An Bình Lê");
    expect(cleanParagraph("a\r\n\r\n\r\n\r\nb \u2066c")).toBe("a\n\nb c");
  });
  it("giữ nguyên tiếng Việt gõ kiểu tổ hợp nhưng cắt dấu chồng", () => {
    expect(cleanLine("Nguyễn Thị Ánh".normalize("NFD"))).toBe("Nguyễn Thị Ánh");
    expect(cleanLine(`x${"\u0336".repeat(40)}`)).toHaveLength(3);
  });
  it("lúc gõ: giới hạn độ dài, không cắt đôi emoji, không đụng giá trị bình thường", () => {
    expect(limitTyping("Lê Văn ", 60)).toBe("Lê Văn ");
    expect(limitTyping("a".repeat(500), 60)).toHaveLength(60);
    expect(limitTyping("ab😀", 3)).toBe("ab");
  });
});

describe("họ tên", () => {
  it.each(["Nguyễn Thị Ánh Tuyết", "Cửa hàng Số 1", "Y Lan", "李小龙"])("nhận %s", (name) => expect(getNameError(name)).toBeNull());
  it.each(["", "A", "1234", "O'Brien", "Trần-Lê", "An.", "An & Bình", "An_1", "<script>alert(1)</script>", "An<img src=x>", "=HYPERLINK(1)", "@cmd", "An 🔧", "'; DROP TABLE x;--", "a".repeat(INPUT_LIMITS.fullName + 1)])("chặn %s", (name) => expect(getNameError(name)).not.toBeNull());
  it("bỏ ký tự đặc biệt ngay khi gõ, không dính chữ và không nuốt dấu cách đang gõ", () => {
    expect(typeName("Lê Văn ")).toBe("Lê Văn ");
    expect(typeName("Nguyễn Văn An 2")).toBe("Nguyễn Văn An 2");
    expect(typeName("Nguyễn Văn An".normalize("NFD"))).toBe("Nguyễn Văn An".normalize("NFD"));
    expect(typeName("An@#$%")).toBe("An");
    expect(typeName("Trần-Lê O'Brien")).toBe("Trần Lê OBrien");
    expect(typeName("  <b>An</b>")).toBe("b An b");
    expect(typeName("-".repeat(5000))).toBe("");
    expect(getNameError(typeName("An <img src=x onerror=1>"))).toBeNull();
  });
  it("tên Zalo có emoji thì bỏ emoji, toàn emoji thì để trống", () => {
    expect(toAllowedName("🌸 An Shop 🌸")).toBe("An Shop");
    expect(toAllowedName("🌸🌸")).toBeNull();
    expect(toAllowedName("ơ".repeat(200))).toHaveLength(INPUT_LIMITS.fullName);
  });
});

describe("địa chỉ, ghi chú", () => {
  it.each(["12 Lê Lợi", "Số 5/2 ngõ 10, P.3 (cạnh chợ)", "Lô A-12, KCN Tân Bình; cổng #3", "K1+200 QL1A"])("nhận %s", (text) => expect(getAddressError(text, 5, 200)).toBeNull());
  it.each(["12", "<b>12 Lê Lợi</b>", "=1+1 Lê Lợi", "12 Lê Lợi {{x}}", "1".repeat(201)])("chặn %s", (text) => expect(getAddressError(text, 5, 200)).not.toBeNull());
  it("ghi chú nhận emoji và xuống dòng, chặn thẻ HTML và quá dài", () => {
    expect(getNoteError("- Gọi trước 😀\n\"cổng sau\" & bảo vệ")).toBeNull();
    expect(getNoteError("<img src=x onerror=alert(1)>")).not.toBeNull();
    expect(getNoteError("a".repeat(501))).not.toBeNull();
  });
});

describe("số điện thoại, mã, từ khóa", () => {
  it("chỉ giữ ký tự hợp lệ", () => {
    expect(typePhone("０９０１ 234 567abc<")).toBe("0901 234 567");
    expect(typeVoucher(" hoanam5'; --")).toBe("HOANAM5--");
    expect(typeVoucher("đồng")).toBe("DONG");
    expect(typeQuantity("-1e3")).toBe("13");
    expect(typeQuantity("999999999")).toBe("99999");
    expect(["may-khoan_2.0", "..", ".", "a/b", "a\\b", "", "x".repeat(201)].map(isSafePathSegment)).toEqual([true, false, false, false, false, false, false]);
    expect(typeOrderCode("pv-000123<x>")).toBe("PV-000123X");
    expect(isOrderCode("PV-000123")).toBe(true);
    expect(isOrderCode("../../etc")).toBe(false);
    expect(toSearchTerm(`máy\u200B  khoan ${"x".repeat(200)}`)).toHaveLength(INPUT_LIMITS.search);
  });
  it("chuỗi rất dài vẫn chạy nhanh (không ReDoS)", () => {
    const evil = `${"a ".repeat(50_000)}<`;
    const start = performance.now();
    getNameError(evil); getAddressError(evil, 5, 200); getNoteError(evil); toAllowedName(evil); toSearchTerm(evil);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("chữ hiện cho khách", () => {
  it("số di động viết theo cách người Việt đọc và không gãy giữa hai dòng", () => {
    expect(formatLocalPhone("+84901234567")).toBe("0901\u00a0234\u00a0567");
    expect(formatLocalPhone("0901234567")).toBe("0901\u00a0234\u00a0567");
    expect(formatLocalPhone("1900 1234")).toBe("1900 1234");
    expect(formatLocalPhone("0901***567")).toBe("0901***567");
  });

  it("tên cửa hàng và địa chỉ trong dữ liệu không bị bẻ đôi giữa hai dòng", () => {
    expect(keepNames("Cửa hàng Hoa Nam Quận 1")).toBe("Cửa hàng Hoa\u00a0Nam Quận 1");
    expect(keepNames("12 Lê Lợi, Phường Tân Định, Thành phố Hồ Chí Minh")).toBe("12 Lê Lợi, Phường Tân Định, Thành\u00a0phố Hồ\u00a0Chí\u00a0Minh");
  });
});

describe("mã đơn khách chép lại", () => {
  it("thiếu gạch, thiếu PV hay gạch kiểu khác đều hiểu", () => {
    ["PV-000123", "pv000123", " pv 000123 ", "000123", "PV–000123", "PV—000123", "PV--000123"].forEach((raw) => expect(normalizeOrderCode(raw)).toBe("PV-000123"));
    expect(normalizeOrderCode("")).toBe("");
    expect(isOrderCode(normalizeOrderCode("abc"))).toBe(false);
  });
});

describe("ô tìm trên iPhone", () => {
  it("không ô tìm nào để iOS tự đổi model thành từ khác", () => {
    const root = path.resolve(process.cwd(), "src");
    const fields = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => readFileSync(path.join(root, file), "utf8").split("<input").slice(1).filter((tag) => /type="search"/.test(tag.slice(0, 400))));
    expect(fields.length).toBeGreaterThanOrEqual(4);
    expect(fields.every((tag) => tag.slice(0, 900).includes("{...SEARCH_FIELD_PROPS}"))).toBe(true);
    expect(SEARCH_FIELD_PROPS).toEqual({ autoComplete: "off", autoCorrect: "off", autoCapitalize: "none", spellCheck: false });
  });
});
