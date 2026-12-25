/**
 * Cỡ chữ của máy. WebView Android phóng mọi chữ theo cỡ chữ hệ thống (máy của chủ dự án: 115%) nhưng giữ
 * nguyên khung px và CẢ đơn vị `em`: đo trên máy thật, khung `2.1em` của chữ 34px vẫn cao 73px dù chữ vẽ ra 40px.
 * Vì vậy khung nào phải nở theo chữ thì viết bằng hàm `em()` ở đầu order-preview.scss, tức `em × --em-fit`
 * với hệ số đo ở đây. Đo bằng chữ thật nên đúng cả ở trình duyệt có phóng `em` (hệ số là 1).
 */
const PROBE_PX = 100;
/** Bề ngang màn tính theo cỡ chữ đang vẽ (bội số của chữ 16px). Dưới mức này thì các hàng phải lược bớt. */
const TIGHT_ROOM = 14;

const keep = (value: number): number =>
  Number.isFinite(value) && value > 0 ? Math.round(Math.min(3, Math.max(.5, value)) * 1000) / 1000 : 1;

export const readTextScale = (width: number, height: number): { text: number; em: number } =>
  ({ text: keep(height / PROBE_PX), em: keep(height / width) });

export const isTightRoom = (screenWidth: number, text: number): boolean => screenWidth / (16 * text) < TIGHT_ROOM;

/** Gọi một lần, trước khi vẽ màn đầu tiên. Khách đổi cỡ chữ khi app đang mở thì đo lại ngay. */
export const watchTextScale = (): void => {
  const root = document.documentElement;
  const probe = document.createElement("div");
  probe.textContent = "0";
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = `position:fixed;top:0;left:0;z-index:-1;width:1em;overflow:hidden;font:400 ${PROBE_PX}px/1 sans-serif;visibility:hidden;pointer-events:none`;
  document.body.append(probe);
  const measure = () => {
    const box = probe.getBoundingClientRect();
    const scale = readTextScale(box.width, box.height);
    root.style.setProperty("--text-fit", String(scale.text));
    root.style.setProperty("--em-fit", String(scale.em));
    root.toggleAttribute("data-tight-text", isTightRoom(window.innerWidth, scale.text));
  };
  measure();
  window.addEventListener("resize", measure);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(measure).observe(probe);
};
