import { ApiEnvelope, ApiSuccess, LocationDto } from "@/types/public-api";

/**
 * AddressKit (Casso) — danh mục hành chính Việt Nam theo thời điểm, dữ liệu từ
 * Cục Thống kê. Không cần khóa API: GET /{ngày|latest}/provinces và
 * /{ngày|latest}/provinces/{mã tỉnh}/communes. Mã tỉnh/xã là mã hành chính
 * chính thức (2 cấp từ 01/07/2025).
 *
 * Lưu ý CORS: AddressKit chỉ trả `Access-Control-Allow-Origin` cho tên miền
 * của Casso (kiểm tra 18/12/2026: addresskit.cas.so và localhost:3000; tên
 * miền Zalo Mini App bị chặn). Vì vậy:
 * - chạy thử (vite dev): gọi qua proxy `/address-kit-proxy` của Vite;
 * - bản thật: đặt `VITE_ADDRESS_KIT_URL` trỏ tới proxy của backend Hoa Nam
 *   (cùng đường dẫn /latest/provinces…), hoặc backend trả P6/P7 từ AddressKit;
 * - gọi lỗi (CORS, mạng) thì tự dùng API P6/P7. `VITE_ADDRESS_KIT_URL=off` để tắt.
 */
const DEFAULT_BASE = "https://production.cas.so/address-kit";
const CACHE_PREFIX = "hn.addresskit.v1.";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 6000;

interface AddressKitUnit { code?: unknown; name?: unknown }

const baseUrl = (): string | null => {
  const configured = import.meta.env.VITE_ADDRESS_KIT_URL?.trim();
  if (configured === "off") return null;
  if (configured) return configured.replace(/\/+$/, "");
  // Máy chủ chạy thử (vite dev) có proxy cùng nguồn, không vướng CORS.
  if (import.meta.env.DEV) return "/address-kit-proxy";
  return DEFAULT_BASE;
};

const memory = new Map<string, LocationDto[]>();

const readCache = (key: string): LocationDto[] | null => {
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const raw = globalThis.localStorage?.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; items: LocationDto[] };
    if (!parsed || Date.now() - parsed.at > CACHE_TTL_MS || !Array.isArray(parsed.items) || !parsed.items.length) return null;
    memory.set(key, parsed.items);
    return parsed.items;
  } catch {
    return null;
  }
};

const writeCache = (key: string, items: LocationDto[]) => {
  memory.set(key, items);
  try { globalThis.localStorage?.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), items })); } catch { /* bộ nhớ đầy: chỉ giữ trong RAM */ }
};

export const mapAddressKitUnits = (units: unknown): LocationDto[] =>
  Array.isArray(units)
    ? units.flatMap((unit: AddressKitUnit) => typeof unit?.code === "string" && typeof unit?.name === "string" && unit.code && unit.name.trim()
      ? [{ code: unit.code, name: unit.name.trim() }]
      : [])
    : [];

const fetchUnits = async (path: string, field: "provinces" | "communes"): Promise<LocationDto[] | null> => {
  const base = baseUrl();
  if (!base || typeof fetch !== "function") return null;
  const cached = readCache(path);
  if (cached) return cached;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  try {
    const response = await fetch(`${base}${path}`, { signal: controller?.signal, headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const body = await response.json() as Record<string, unknown>;
    const items = mapAddressKitUnits(body?.[field]);
    if (!items.length) return null;
    writeCache(path, items);
    return items;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const fetchAddressKitProvinces = () => fetchUnits("/latest/provinces", "provinces");
export const fetchAddressKitWards = (provinceCode: string) =>
  /^\d{1,3}$/.test(provinceCode) ? fetchUnits(`/latest/provinces/${provinceCode}/communes`, "communes") : Promise.resolve(null);

const ok = (data: LocationDto[]): ApiSuccess<LocationDto[]> => ({ success: true, message: "AddressKit", data, meta: { data_version: "addresskit-latest" }, error_code: null, errors: null });

/** AddressKit trước; không gọi được (CORS, mạng, tắt) thì dùng API của Hoa Nam. */
export const loadProvinces = async (fallback: () => Promise<ApiEnvelope<LocationDto[]>>): Promise<ApiEnvelope<LocationDto[]>> => {
  const items = await fetchAddressKitProvinces();
  return items ? ok(items) : fallback();
};

export const loadWards = async (provinceCode: string, fallback: () => Promise<ApiEnvelope<LocationDto[]>>): Promise<ApiEnvelope<LocationDto[]>> => {
  const items = await fetchAddressKitWards(provinceCode);
  return items ? ok(items) : fallback();
};
