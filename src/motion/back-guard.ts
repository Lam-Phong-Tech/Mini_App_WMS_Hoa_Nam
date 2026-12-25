import { useEffect, useRef } from "react";

/**
 * Nút Back của máy (và vuốt cạnh màn hình) khi đang mở một tấm: đóng tấm, không rời trang.
 *
 * Trình duyệt trong Zalo chỉ biết lùi một bước trong lịch sử, không gọi hàm nào của app. Nên khi tấm đầu
 * tiên mở, app thêm một bước trùng với trang đang đứng: Back rơi vào bước đó và tấm trên cùng đóng lại.
 * Đóng tấm bằng nút thì bước thừa được gỡ đi, để lần Back sau vẫn về đúng trang trước.
 */

/** Trả `false` khi chưa cho đóng (đang gửi dữ liệu). */
export type CloseLayer = () => boolean | void;

interface HistoryState { idx?: number; hnLayer?: true }

/** Trình duyệt không báo lại sau chừng này thì coi như đã lùi xong. */
const SETTLE_FALLBACK_MS = 400;

const layers: CloseLayer[] = [];
/** Bước thừa đang nằm trên cùng lịch sử. */
let guarded = false;
/** App vừa tự lùi để gỡ bước thừa và đang chờ trình duyệt báo xong. */
let settling = false;
let releaseTimer = 0;
let settleTimer = 0;
let listening = false;
const waiting: (() => void)[] = [];

const readState = (): HistoryState => (window.history.state ?? {}) as HistoryState;
/** Bản xem thử chạy router trong bộ nhớ: không có lịch sử trình duyệt để chặn. */
const hasBrowserRouter = (): boolean => typeof readState().idx === "number";

const settle = (): void => {
  if (!settling) return;
  settling = false;
  window.clearTimeout(settleTimer);
  waiting.splice(0).forEach((run) => run());
};

const stepBack = (): void => {
  guarded = false;
  // Trang đã đổi thì bước thừa không còn trên cùng, lùi nữa là rời nhầm trang.
  if (!readState().hnLayer) return;
  settling = true;
  settleTimer = window.setTimeout(settle, SETTLE_FALLBACK_MS);
  window.history.back();
};

const addGuard = (): void => {
  if (guarded || !layers.length || !hasBrowserRouter()) return;
  if (settling) { waiting.push(addGuard); return; }
  const state = readState();
  window.history.pushState({ ...state, idx: (state.idx ?? 0) + 1, hnLayer: true }, "");
  guarded = true;
};

const onPopState = (): void => {
  if (settling) { settle(); return; }
  if (!guarded) return;
  guarded = false;
  const close = layers[layers.length - 1];
  if (!close) return;
  if (close() !== false) layers.splice(layers.lastIndexOf(close), 1);
  // Chưa cho đóng, hoặc bên dưới còn tấm khác: lần Back sau vẫn phải được chặn.
  addGuard();
};

const onKeyDown = (event: KeyboardEvent): void => {
  if (event.key === "Escape") layers[layers.length - 1]?.();
};

/** Thêm một tấm lên trên cùng; hàm trả về dùng để gỡ tấm đó. */
export const addLayer = (close: CloseLayer): (() => void) => {
  if (!listening) {
    listening = true;
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
  }
  layers.push(close);
  window.clearTimeout(releaseTimer);
  addGuard();
  return () => {
    const index = layers.indexOf(close);
    if (index >= 0) layers.splice(index, 1);
    if (layers.length || !guarded) return;
    window.clearTimeout(releaseTimer);
    // Chờ một nhịp: tấm này đóng để mở ngay tấm khác, hoặc để chuyển trang, thì khỏi lùi.
    releaseTimer = window.setTimeout(() => { if (guarded && !layers.length) stepBack(); }, 0);
  };
};

/**
 * Mọi lần chuyển trang đi qua đây. `overGuard` là `true` khi bước thừa còn nằm trên cùng: trang mới phải
 * thay chỗ nó. Thay trang hoặc quay lại thì gỡ bước thừa trước rồi mới chuyển.
 */
export const runNavigation = (kind: "push" | "replace" | "back", run: (overGuard: boolean) => void): void => {
  if (settling) { waiting.push(() => runNavigation(kind, run)); return; }
  if (!guarded) { run(false); return; }
  window.clearTimeout(releaseTimer);
  if (kind === "push") { guarded = false; run(true); return; }
  stepBack();
  if (settling) waiting.push(() => run(false));
  else run(false);
};

/** Khi `active`, nút Back của máy và phím Esc gọi `onBack` thay vì rời trang. */
export const useBackLayer = (active: boolean, onBack: CloseLayer): void => {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => (active ? addLayer(() => latest.current()) : undefined), [active]);
};
