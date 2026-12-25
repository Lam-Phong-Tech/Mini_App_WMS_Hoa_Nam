import { afterEach, describe, expect, it, vi } from "vitest";
import { filterLocations, foldVietnamese } from "@/components/location-picker";
import { fetchAddressKitWards, loadProvinces, mapAddressKitUnits } from "@/services/address-kit";

describe("AddressKit", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("maps provinces and communes to code/name", () => {
    expect(mapAddressKitUnits([
      { code: "79", name: "Thành phố Hồ Chí Minh", administrativeLevel: "Thành phố Trung ương" },
      { code: "", name: "x" },
      { name: "thiếu mã" },
    ])).toEqual([{ code: "79", name: "Thành phố Hồ Chí Minh" }]);
    expect(mapAddressKitUnits(null)).toEqual([]);
  });

  it("falls back to the Hoa Nam API when AddressKit cannot be reached (CORS, network)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const fallback = vi.fn().mockResolvedValue({ success: true, data: [{ code: "01", name: "Thành phố Hà Nội" }] });
    const response = await loadProvinces(fallback);
    expect(fallback).toHaveBeenCalledOnce();
    expect(response.success && response.data[0].code).toBe("01");
  });

  it("uses AddressKit communes when available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ communes: [{ code: "25747", name: "Phường Thủ Dầu Một", provinceCode: "79" }] }) }));
    expect(await fetchAddressKitWards("79")).toEqual([{ code: "25747", name: "Phường Thủ Dầu Một" }]);
    expect(await fetchAddressKitWards("79-DEV")).toBeNull();
  });

  it("searches without diacritics", () => {
    expect(foldVietnamese("Phường Bến Thành")).toBe("phuong ben thanh");
    expect(filterLocations([{ code: "1", name: "Phường Bến Thành" }, { code: "2", name: "Phường Đa Kao" }], "da kao").map((item) => item.code)).toEqual(["2"]);
  });
});

describe("tìm tỉnh, phường không dấu", () => {
  const places = ["Thành phố Hồ Chí Minh", "Thành phố Hà Nội", "Tỉnh Hà Tĩnh", "Tỉnh Khánh Hòa", "Thành phố Hải Phòng"].map((name, index) => ({ code: String(index), name }));
  const names = (query: string) => filterLocations(places, query).map((item) => item.name);

  it("tên riêng bắt đầu bằng chữ đang gõ đứng trước, chữ Thành phố không làm nhiễu", () => {
    // "Khánh Hòa" cũng có chữ "ha" ở giữa nhưng đứng cuối.
    expect(names("ha")).toEqual(["Thành phố Hà Nội", "Tỉnh Hà Tĩnh", "Thành phố Hải Phòng", "Tỉnh Khánh Hòa"]);
    expect(names("hoa")).toEqual(["Tỉnh Khánh Hòa"]);
    expect(names("chi minh")).toEqual(["Thành phố Hồ Chí Minh"]);
  });

  it("gõ loại đơn vị hoặc viết tắt vẫn ra", () => {
    expect(names("tỉnh")).toEqual(["Tỉnh Hà Tĩnh", "Tỉnh Khánh Hòa"]);
    expect(names("tp ha")).toEqual(names("ha"));
    expect(names("TP. Hồ Chí Minh")).toEqual(["Thành phố Hồ Chí Minh"]);
    expect(names("")).toHaveLength(places.length);
    expect(names("xyz")).toEqual([]);
  });
});
