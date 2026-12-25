import { ReactNode, useEffect, useRef } from "react";

import { SafeSystemState, getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, PublicAvailability } from "@/types/public-api";

import { AVAILABILITY_PRESENTATION } from "@/catalogue/availability-presentation";
import { getHeroPreview } from "@/motion/nav";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";

const Wait = ({ className, label, children }: { className: string; label: string; children: ReactNode }) =>
  <div className={`wait ${className}`} role="status" aria-label={label} aria-busy="true">{children}</div>;
const waitRows = (count: number, render: (index: number) => ReactNode) => Array.from({ length: count }, (_, index) => render(index));

/** Khung chờ lưới sản phẩm: cùng lưới, cùng cỡ ảnh với thẻ thật nên dữ liệu tới không làm trang nhảy. */
export const CatalogueSkeleton = ({ cards = 4 }: { cards?: number }) => (
  <Wait className="wait--grid product-grid" label="Đang tải sản phẩm">
    {waitRows(cards, (index) => <div key={index}><b /><i /><i /><i /></div>)}
  </Wait>
);

/** Khung chờ hàng sản phẩm ngang. */
export const RailSkeleton = () => (
  <Wait className="wait--rail" label="Đang tải sản phẩm">
    {waitRows(3, (index) => <div key={index}><b /><i /><i /><i /></div>)}
  </Wait>
);

/** Khung chờ kết quả tìm kiếm. */
export const ResultSkeleton = ({ rows = 5 }: { rows?: number }) => (
  <Wait className="wait--rows" label="Đang tìm sản phẩm">
    {waitRows(rows, (index) => <div key={index}><b /><span><i /><i /><i /></span></div>)}
  </Wait>
);

/** Khung chờ dạng dòng (đơn hàng, cách nhận hàng). */
export const RowSkeleton = ({ rows = 3, label = "Đang tải" }: { rows?: number; label?: string }) => (
  <Wait className="wait--rows wait--compact" label={label}>
    {waitRows(rows, (index) => <div key={index}><b /><span><i /><i /></span></div>)}
  </Wait>
);

/** Khung chờ trang chi tiết: đúng bố cục, hiện sẵn ảnh và tên của thẻ vừa bấm. */
export const DetailSkeleton = ({ slug }: { slug?: string }) => {
  const preview = getHeroPreview(slug);
  return <Wait className="wait--detail" label="Đang tải sản phẩm">
    <div className="wait__stage">{preview?.src ? <img src={preview.src} alt="" /> : null}</div>
    <div className="stage-sheet"><i />{preview ? <strong>{preview.name}</strong> : <i />}<i /><i /><b /></div>
  </Wait>;
};

export const CatalogueFailure = ({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}) => <SystemStatePanel state={getSystemStateForFailure(failure)} onRetry={onRetry} />;

/** Lọc theo tình trạng hàng mà không còn sản phẩm nào: nói rõ đang lọc gì, bỏ lọc ngay tại chỗ. */
export const StockEmpty = ({ stock, onClear }: { stock: PublicAvailability; onClear: () => void }) => {
  const { label, icon } = AVAILABILITY_PRESENTATION[stock];
  return <section className="hn-empty" role="status">
    <span className="hn-empty__icon"><UiIcon name={icon} size={28} /></span>
    <h2>Không có sản phẩm {label.toLocaleLowerCase("vi")}</h2>
    <p>Bỏ lọc tình trạng hàng để xem các sản phẩm khác.</p>
    <button type="button" className="order-button order-button--secondary" onClick={onClear}>Bỏ lọc</button>
  </section>;
};

export const InfiniteLoadTrigger = ({
  loading,
  hasMore,
  onLoadMore,
  failure = null,
}: {
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => Promise<void>;
  failure?: ApiFailure | null;
}) => {
  const triggerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trigger = triggerRef.current;
    // A failed append must wait for the explicit retry control below. Leaving
    // the observer active here turns an in-viewport sentinel into a retry
    // loop, which can hide the error state and repeatedly call the API.
    if (!trigger || !hasMore || loading || failure || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void onLoadMore();
    }, {
      // The G2 measurement establishes ZaUI Page as the scroll root. Using it
      // avoids a window observer that never reaches the sentinel in Mini App.
      root: trigger.closest<HTMLElement>(".hn-page"),
      rootMargin: "160px 0px",
    });
    observer.observe(trigger);
    return () => observer.disconnect();
  }, [failure, hasMore, loading, onLoadMore]);

  if (!hasMore) return null;
  return (
    <div className="infinite-load" ref={triggerRef}>
      {failure ? <p className="infinite-load__error" role="status">Không thể tải thêm. Nội dung đã hiển thị vẫn được giữ lại.</p> : null}
      <button type="button" className="order-button order-button--secondary" onClick={() => void onLoadMore()} disabled={loading} aria-busy={loading}>
        {loading ? "Đang tải thêm…" : failure ? "Thử tải lại" : "Xem thêm sản phẩm"}
      </button>
    </div>
  );
};

export const EmptyCatalogue = ({
  title = "Hiện chưa có sản phẩm phù hợp",
  message = "Dữ liệu sản phẩm đang được cập nhật.",
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) => {
  const state: SafeSystemState = { kind: "empty", title, message };
  return <SystemStatePanel state={state} onRetry={onRetry} />;
};
