import { ReactNode, useEffect, useRef } from "react";

import { SafeSystemState, getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, PublicAvailability } from "@/types/public-api";

import { AVAILABILITY_PRESENTATION } from "@/catalogue/availability-presentation";
import { getHeroPreview } from "@/motion/nav";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";

import { PublicImage } from "./public-image";

const Wait = ({ className, label, children }: { className: string; label: string; children: ReactNode }) =>
  <div className={`wait ${className}`} role="status" aria-label={label} aria-busy="true">{children}</div>;
const waitRows = (count: number, render: (index: number) => ReactNode) => Array.from({ length: count }, (_, index) => render(index));

/** Một thẻ chờ: ảnh, hai dòng tên, mã, giá, số còn, cao đúng bằng thẻ thật. */
const waitCard = (index: number) => <div key={index}><b /><i /><i /><i /><i /><i /></div>;

/** Khung chờ lưới sản phẩm: cùng lưới, cùng cỡ với thẻ thật nên dữ liệu tới không làm trang nhảy. Không ghi số thẻ thì đủ hai hàng ở mọi cỡ máy. */
export const CatalogueSkeleton = ({ cards }: { cards?: number }) => (
  <Wait className={`wait--grid product-grid${cards ? "" : " wait--two-rows"}`} label="Đang tải sản phẩm">
    {waitRows(cards ?? 8, waitCard)}
  </Wait>
);

/** Khung chờ hàng sản phẩm ngang. */
export const RailSkeleton = () => (
  <Wait className="wait--rail" label="Đang tải sản phẩm">
    {waitRows(7, waitCard)}
  </Wait>
);

/** Khung chờ kết quả tìm kiếm. */
export const ResultSkeleton = ({ rows = 5 }: { rows?: number }) => (
  <Wait className="wait--rows" label="Đang tìm sản phẩm">
    {waitRows(rows, (index) => <div key={index}><b /><span><i /><i /><i /><i /></span></div>)}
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
    {/* Cùng khung ảnh với trang thật: ảnh thật thay vào thì đứng yên, không co lại. */}
    <div className="wait__stage pd-stage"><div className="pd-photo">{preview?.src ? <PublicImage media={{ media_id: "preview", type: "IMAGE", url: preview.src, alt: "", sort_order: 0 }} alt={preview.name} eager trimWhitespace /> : null}</div></div>
    <div className="stage-sheet"><i />{preview ? <strong>{preview.name}</strong> : <i />}<i /><i /><b /></div>
    <div className="wait__bar"><b /><b /></div>
  </Wait>;
};

export const CatalogueFailure = ({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => unknown;
}) => <SystemStatePanel state={getSystemStateForFailure(failure)} onRetry={onRetry} />;

/** Lọc theo tình trạng hàng mà không còn sản phẩm nào: nói rõ đang lọc gì, bỏ lọc ngay tại chỗ. */
export const StockEmpty = ({ stock, onClear }: { stock: PublicAvailability; onClear: () => void }) => {
  const { label, icon } = AVAILABILITY_PRESENTATION[stock];
  return <section className="hn-empty" role="status">
    <span className="hn-empty__icon"><UiIcon name={icon} size={28} /></span>
    <h2>Không có sản phẩm {label.toLocaleLowerCase("vi")}</h2>
    <p>Danh sách này vẫn còn sản phẩm khác để xem.</p>
    <button type="button" className="order-button order-button--secondary" onClick={onClear}>Xem tất cả</button>
  </section>;
};

export const InfiniteLoadTrigger = ({
  loading,
  hasMore,
  shown,
  onLoadMore,
  failure = null,
}: {
  loading: boolean;
  hasMore: boolean;
  /** Số món đang hiện: mỗi lần tăng thì xét lại, vì chân danh sách có thể vẫn nằm trong khung mà không báo thêm lần nào. */
  shown: number;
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
      // Danh sách nằm trong tấm chọn thì khung cuộn là thân tấm.
      root: trigger.closest<HTMLElement>(".hn-sheet__body, .hn-page"),
      rootMargin: "160px 0px",
    });
    observer.observe(trigger);
    return () => observer.disconnect();
  }, [failure, hasMore, loading, onLoadMore, shown]);

  if (!hasMore) return null;
  return (
    <div className="infinite-load" ref={triggerRef}>
      {failure ? <p className="infinite-load__error" role="status">Không thể tải thêm. Nội dung đã hiển thị vẫn được giữ lại.</p> : null}
      <button type="button" className="order-button order-button--secondary" onClick={() => void onLoadMore()} disabled={loading} aria-busy={loading}>
        {loading ? "Đang tải thêm…" : failure ? "Thử lại" : "Xem thêm sản phẩm"}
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
  onRetry?: () => unknown;
}) => {
  const state: SafeSystemState = { kind: "empty", title, message };
  return <SystemStatePanel state={state} onRetry={onRetry} />;
};
