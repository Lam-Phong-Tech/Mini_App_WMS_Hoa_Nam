import { Component, ComponentType, ReactNode, createElement, lazy } from "react";

/** Gói mã chưa tải được thì chờ chừng này rồi tự tải lại một lần, trước khi báo khách. */
const RETRY_AFTER_MS = 800;
/** Đang mất mạng thì chờ có mạng lại, tối đa chừng này. */
const WAIT_ONLINE_MS = 2000;
/** Nạp sẵn chưa xong mà trình duyệt không báo "có mạng lại" thì tự nạp lại sau chừng này. */
const PRELOAD_AGAIN_MS = 20_000;
const PRELOAD_TRIES = 4;

type Load<T> = () => Promise<T>;

export const isDeviceOnline = (): boolean => typeof navigator === "undefined" || navigator.onLine !== false;

/** Chờ có mạng lại hoặc hết `timeout`, việc nào tới trước. */
const waitOnline = (timeout: number): Promise<void> => new Promise((resolve) => {
  const done = () => { window.clearTimeout(timer); window.removeEventListener("online", done); resolve(); };
  const timer = window.setTimeout(done, timeout);
  window.addEventListener("online", done);
});

/** Tải một gói mã, hỏng thì tự thử thêm một lần: mạng rớt một nhịp không thành màn báo lỗi. */
export const loadPatiently = <T,>(load: Load<T>): Promise<T> =>
  load().catch(() => (isDeviceOnline() ? new Promise<void>((resolve) => { window.setTimeout(resolve, RETRY_AFTER_MS); }) : waitOnline(WAIT_ONLINE_MS)).then(load));

/** Nạp sẵn các gói lúc app rảnh; gói nào hỏng thì nạp lại khi có mạng, để mất mạng giữa chừng vẫn mở được mọi màn. */
export const preloadParts = (loads: Load<unknown>[], tries = PRELOAD_TRIES): void => {
  void Promise.all(loads.map((load) => load().then(() => null, () => load))).then((results) => {
    const missing = results.filter((load): load is Load<unknown> => load !== null);
    if (missing.length && tries > 1) void waitOnline(PRELOAD_AGAIN_MS).then(() => preloadParts(missing, tries - 1));
  });
};

let epoch = 0;
/** Khách bấm "Thử lại" hoặc có mạng lại: gói nào đang hỏng thì lần vẽ tới tải lại. */
export const retryParts = (): void => { epoch += 1; };

/**
 * `lazy` của React nhớ mãi lần tải hỏng: thử lại bao nhiêu lần cũng ra đúng lỗi cũ, dù mạng đã ổn. Ở đây mỗi lần
 * `retryParts()` là một `lazy` mới cho gói đang hỏng, gói đã tải xong thì giữ nguyên.
 */
export const lazyPart = <P extends object>(load: Load<ComponentType<P>>): ComponentType<P> => {
  let failedIn: number | null = null;
  const create = () => lazy(() => loadPatiently(load).then((part) => ({ default: part }), (error) => { failedIn = epoch; throw error; }));
  let current = create();
  return (props: P) => {
    if (failedIn !== null && failedIn !== epoch) { failedIn = null; current = create(); }
    return createElement(current as unknown as ComponentType<P>, props);
  };
};

interface PartBoundaryProps {
  children: ReactNode;
  /** Đổi giá trị (sang trang khác) thì vẽ lại từ đầu. */
  resetKey?: string;
  /** `tries`: số lần đã hỏng liên tiếp. */
  fallback: (retry: () => void, tries: number) => ReactNode;
}

/**
 * Một phần của app hỏng (gói mã không tải được, lỗi lúc vẽ) thì chỉ phần đó thành lời báo có nút thử lại. Không có
 * khung này thì React gỡ cả cây: màn hình trắng, có mạng lại vẫn trắng, phải đóng app mở lại.
 */
export class PartBoundary extends Component<PartBoundaryProps, { failed: boolean; tries: number }> {
  state = { failed: false, tries: 0 };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidMount() { window.addEventListener("online", this.retry); }

  componentDidCatch() { this.setState(({ tries }) => ({ tries: tries + 1 })); }

  componentDidUpdate(previous: PartBoundaryProps) {
    if (previous.resetKey === this.props.resetKey) return;
    if (this.state.failed) this.retry();
    this.setState({ tries: 0 });
  }

  componentWillUnmount() { window.removeEventListener("online", this.retry); }

  retry = () => {
    if (!this.state.failed) return;
    retryParts();
    this.setState({ failed: false });
  };

  render() { return this.state.failed ? this.props.fallback(this.retry, this.state.tries) : this.props.children; }
}
