import { loadNativeZaloSdk } from "@/services/zalo-runtime";

export interface StoreMap {
  /** Mở Google Maps: link do cửa hàng đặt sẵn, hoặc tìm đúng địa chỉ. */
  openUrl: string;
  /** Bản đồ nhỏ nhúng trong app (không cần khóa API). */
  embedUrl: string;
}

/** Địa chỉ để tìm trên bản đồ: ưu tiên phần `query`/`q` trong link đặt sẵn, không có thì dùng địa chỉ chữ. */
const getPlace = (address: string, mapsUrl: string | null): string => {
  if (mapsUrl) {
    try {
      const params = new URL(mapsUrl).searchParams;
      const place = (params.get("query") ?? params.get("q"))?.trim();
      if (place) return place;
    } catch { /* Link hỏng thì dùng địa chỉ chữ. */ }
  }
  return address.trim();
};

/** Không có địa chỉ lẫn link thì trả null: không vẽ bản đồ của một nơi không biết. */
export const getStoreMap = (point: { address: string; maps_url: string | null }): StoreMap | null => {
  const mapsUrl = point.maps_url?.startsWith("https://") ? point.maps_url : null;
  const place = getPlace(point.address, mapsUrl);
  if (!place) return null;
  const query = encodeURIComponent(place);
  return {
    openUrl: mapsUrl ?? `https://www.google.com/maps/search/?api=1&query=${query}`,
    embedUrl: `https://www.google.com/maps?q=${query}&z=16&hl=vi&output=embed`,
  };
};

/**
 * Mở link bằng ứng dụng khác trên máy (Google Maps). Trong Zalo dùng `openOutApp`; app chưa được cấp quyền
 * này, hoặc Zalo bản cũ, thì mở trong trình duyệt của Zalo để khách vẫn xem được đường đi.
 */
export const openInMapsApp = async (url: string): Promise<void> => {
  const sdk = await loadNativeZaloSdk();
  if (!sdk) { window.open(url, "_blank", "noopener,noreferrer"); return; }
  try { await sdk.openOutApp({ url }); }
  catch { await sdk.openWebview({ url }); }
};
