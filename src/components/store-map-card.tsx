import { useEffect, useState } from "react";

import { UiIcon } from "@/components/ui-icon";
import { getStoreMap, openInMapsApp } from "@/services/store-map";
import { keepNames } from "@/validation/text-input";

/** Nền bản đồ vẽ sẵn: hiện ngay lúc chờ, và ở lại khi máy không tải được bản đồ thật. */
const MapSketch = () => <svg className="store-map__sketch" viewBox="0 0 360 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="360" height="160" fill="#e9eef0" />
  <path d="M-10 118 C70 96 120 150 210 128 S330 96 380 112 V180 H-10Z" fill="#cfe4ec" />
  <path d="M22 14h70v44H22zM250 8h84v40h-84z" fill="#d8e8da" />
  <g fill="none" stroke="#fff" strokeLinecap="round">
    <path strokeWidth="13" d="M-10 84 L370 58" /><path strokeWidth="10" d="M128 -10 L160 170" />
    <path strokeWidth="6" d="M-10 30 L370 6M40 -10 L64 170M232 -10 L262 170M318 -10 L344 170M-10 128 L370 100" />
  </g>
</svg>;

/**
 * Bản đồ nhỏ của cửa hàng. Chạm vào bất kỳ đâu thì mở Google Maps với địa chỉ đã đặt sẵn.
 * Bản đồ thật chỉ gắn vào khi máy tới được Google Maps, nếu không khách sẽ thấy trang báo lỗi trong khung.
 */
export const StoreMapCard = ({ name, address, mapsUrl }: { name: string; address: string; mapsUrl: string | null }) => {
  const map = getStoreMap({ address, maps_url: mapsUrl });
  const embedUrl = map?.embedUrl;
  const [reachable, setReachable] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!embedUrl) return undefined;
    let active = true;
    setReachable(false);
    setLoaded(false);
    fetch(embedUrl, { mode: "no-cors", credentials: "omit" }).then(() => { if (active) setReachable(true); }, () => undefined);
    return () => { active = false; };
  }, [embedUrl]);
  if (!map) return null;
  return <div className="store-map">
    <div className="store-map__view" aria-hidden="true">
      <MapSketch />
      {reachable ? <iframe className={loaded ? "is-loaded" : undefined} src={map.embedUrl} title="" tabIndex={-1} referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} /> : null}
      {loaded ? null : <span className="store-map__pin" />}
    </div>
    <span className="store-map__foot" aria-hidden="true"><span><b>Chỉ đường tới cửa hàng</b><small>Mở bằng Google Maps</small></span><UiIcon name="arrowUpRight" size={20} /></span>
    <button type="button" className="store-map__open" aria-label={`Chỉ đường tới ${name} bằng Google Maps`} onClick={() => { setFailed(false); openInMapsApp(map.openUrl).catch(() => setFailed(true)); }} />
    {failed ? <p className="order-field-error" role="alert">Không mở được bản đồ. Bạn có thể tìm địa chỉ: {keepNames(address)}</p> : null}
  </div>;
};
