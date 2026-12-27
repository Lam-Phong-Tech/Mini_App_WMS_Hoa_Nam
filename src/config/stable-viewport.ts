/**
 * Chiều cao màn hình không tính bàn phím, ghi vào `--hn-vh` (1% chiều cao). Zalo Android thu trang lại khi bàn phím mở nên `vh`
 * nhỏ đi và ảnh máy co theo; các khối ảnh dùng số này thì đứng yên. Xoay máy hay đổi bề rộng thì đo lại.
 */
export const getStableHeight = (previous: { width: number; height: number } | null, width: number, height: number): number =>
  previous && previous.width === width ? Math.max(previous.height, height) : height;

const isTyping = (): boolean => {
  const focused = document.activeElement;
  return focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement;
};

export const watchStableViewport = (): void => {
  let known: { width: number; height: number } | null = null;
  const measure = () => {
    const width = Math.round(window.innerWidth);
    // Không đang gõ thì tin số vừa đo (cửa sổ thu nhỏ thật); đang gõ thì chỉ nhận số lớn hơn.
    const height = getStableHeight(isTyping() ? known : null, width, window.innerHeight);
    if (known?.width === width && known.height === height) return;
    known = { width, height };
    document.documentElement.style.setProperty("--hn-vh", `${height / 100}px`);
  };
  measure();
  window.addEventListener("resize", measure);
  // Bàn phím đóng sau khi ô nhập mất chọn: đo lại khi trang đã giãn ra.
  document.addEventListener("focusout", () => window.setTimeout(measure, 400));
};
