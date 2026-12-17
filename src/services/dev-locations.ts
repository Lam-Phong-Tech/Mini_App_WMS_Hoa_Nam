import { LocationDto } from "@/types/public-api";

/**
 * DEV mock for P6: the 34 provincial-level units in force since 01/07/2025
 * (2-level administration, no district). Codes follow the national
 * administrative-unit codes as understood when this mock was written; the
 * backend must supply the authoritative list and codes.
 */
export const DEV_PROVINCES: LocationDto[] = [
  { code: "01", name: "Thành phố Hà Nội" },
  { code: "79", name: "Thành phố Hồ Chí Minh" },
  { code: "31", name: "Thành phố Hải Phòng" },
  { code: "48", name: "Thành phố Đà Nẵng" },
  { code: "92", name: "Thành phố Cần Thơ" },
  { code: "46", name: "Thành phố Huế" },
  { code: "91", name: "Tỉnh An Giang" },
  { code: "24", name: "Tỉnh Bắc Ninh" },
  { code: "96", name: "Tỉnh Cà Mau" },
  { code: "04", name: "Tỉnh Cao Bằng" },
  { code: "66", name: "Tỉnh Đắk Lắk" },
  { code: "11", name: "Tỉnh Điện Biên" },
  { code: "75", name: "Tỉnh Đồng Nai" },
  { code: "82", name: "Tỉnh Đồng Tháp" },
  { code: "52", name: "Tỉnh Gia Lai" },
  { code: "42", name: "Tỉnh Hà Tĩnh" },
  { code: "33", name: "Tỉnh Hưng Yên" },
  { code: "56", name: "Tỉnh Khánh Hòa" },
  { code: "12", name: "Tỉnh Lai Châu" },
  { code: "68", name: "Tỉnh Lâm Đồng" },
  { code: "20", name: "Tỉnh Lạng Sơn" },
  { code: "15", name: "Tỉnh Lào Cai" },
  { code: "40", name: "Tỉnh Nghệ An" },
  { code: "37", name: "Tỉnh Ninh Bình" },
  { code: "25", name: "Tỉnh Phú Thọ" },
  { code: "51", name: "Tỉnh Quảng Ngãi" },
  { code: "22", name: "Tỉnh Quảng Ninh" },
  { code: "44", name: "Tỉnh Quảng Trị" },
  { code: "14", name: "Tỉnh Sơn La" },
  { code: "80", name: "Tỉnh Tây Ninh" },
  { code: "19", name: "Tỉnh Thái Nguyên" },
  { code: "38", name: "Tỉnh Thanh Hóa" },
  { code: "08", name: "Tỉnh Tuyên Quang" },
  { code: "86", name: "Tỉnh Vĩnh Long" },
];

const wards = (provinceCode: string, names: string[]): LocationDto[] =>
  names.map((name, index) => ({ code: `${provinceCode}-DEV-${String(index + 1).padStart(3, "0")}`, name }));

/**
 * DEV mock for P7: a short sample per major city so the ward picker can be
 * tried. Not exhaustive; the app also accepts a typed ward name.
 */
export const DEV_WARDS: Record<string, LocationDto[]> = {
  "01": wards("01", ["Phường Hoàn Kiếm", "Phường Cửa Nam", "Phường Ba Đình", "Phường Ngọc Hà", "Phường Giảng Võ", "Phường Hai Bà Trưng", "Phường Đống Đa", "Phường Cầu Giấy", "Phường Tây Hồ"]),
  "79": wards("79", ["Phường Sài Gòn", "Phường Bến Thành", "Phường Tân Định", "Phường Cầu Ông Lãnh", "Phường Bàn Cờ", "Phường Xuân Hòa", "Phường Nhiêu Lộc", "Phường Gia Định", "Phường Bình Thạnh", "Phường Gò Vấp", "Phường Thủ Đức"]),
  "48": wards("48", ["Phường Hải Châu", "Phường Thanh Khê", "Phường Sơn Trà", "Phường Ngũ Hành Sơn", "Phường Cẩm Lệ", "Phường Liên Chiểu"]),
};
