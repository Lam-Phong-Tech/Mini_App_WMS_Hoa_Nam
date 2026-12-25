import { defaultRangeExtractor, measureElement, useVirtualizer } from "@tanstack/react-virtual";
import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { estimateRowHeight, rememberRowHeight } from "@/catalogue/row-heights";

interface VirtualRowsProps {
  /** Loại danh sách và số cột; bề rộng màn được thêm vào ở đây. */
  scope: string;
  count: number;
  rowKey: (index: number) => string;
  /** Chiều cao một hàng khi chưa đo được hàng nào. */
  estimate: number;
  overscan?: number;
  rowClassName: string;
  renderRow: (index: number) => ReactNode;
}

interface Place { scroller: HTMLElement; margin: number }

const Rows = ({ scope, count, rowKey, estimate, overscan = 3, rowClassName, renderRow, scroller, margin }: VirtualRowsProps & Place) => {
  const [focusedRow, setFocusedRow] = useState<number | null>(null);
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scroller,
    // Danh sách mọc ra khi khách đang ở giữa trang: bắt đầu từ chỗ đang đứng, mặc định là kéo trang về đầu.
    initialOffset: () => scroller.scrollTop,
    initialRect: { width: scroller.clientWidth, height: scroller.clientHeight },
    estimateSize: (index) => estimateRowHeight(scope, rowKey(index), estimate),
    measureElement: (element, entry, instance) => {
      const height = measureElement(element, entry, instance);
      const index = instance.indexFromElement(element);
      if (index >= 0 && index < count) rememberRowHeight(scope, rowKey(index), height);
      return height;
    },
    overscan,
    scrollMargin: margin,
    getItemKey: rowKey,
    // Hàng đang giữ tiêu điểm bàn phím không bị gỡ khỏi trang khi cuộn đi xa.
    rangeExtractor: useCallback((range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const items = defaultRangeExtractor(range);
      return focusedRow === null || focusedRow >= range.count ? items : [...new Set([...items, focusedRow])].sort((first, second) => first - second);
    }, [focusedRow]),
  });
  const lastScope = useRef(scope);
  useEffect(() => {
    if (lastScope.current === scope) return;
    lastScope.current = scope;
    virtualizer.measure();
  }, [scope, virtualizer]);

  return <div className="virtual-rows" style={{ height: virtualizer.getTotalSize() }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedRow(null); }}>
    {virtualizer.getVirtualItems().map((row) => <div key={row.key} ref={virtualizer.measureElement} data-index={row.index} className={`virtual-rows__row ${rowClassName}`}
      style={{ transform: `translateY(${row.start - margin}px)` }} onFocusCapture={() => setFocusedRow(row.index)}>{renderRow(row.index)}</div>)}
  </div>;
};

/**
 * Danh sách dài: TanStack Virtual chỉ dựng những hàng đang thấy, vùng cuộn vẫn là trang ZaUI `.hn-page`.
 * Lượt vẽ đầu giữ sẵn chiều cao cả danh sách, nên trang không co lại một nhịp rồi mất chỗ đang xem.
 */
export const VirtualRows = (props: VirtualRowsProps) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const scope = `${props.scope}-${typeof window === "undefined" ? 0 : window.innerWidth}`;
  useLayoutEffect(() => {
    const root = rootRef.current;
    const scroller = root?.closest<HTMLElement>(".hn-page");
    if (!root || !scroller) return;
    const margin = Math.round(root.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop);
    setPlace((current) => (current?.scroller === scroller && current.margin === margin ? current : { scroller, margin }));
  }, [props.count, scope]);
  const waiting = () => Array.from({ length: props.count }, (_, index) => estimateRowHeight(scope, props.rowKey(index), props.estimate)).reduce((sum, height) => sum + height, 0);
  return <div ref={rootRef}>{place ? <Rows {...props} {...place} scope={scope} /> : <div style={{ height: waiting() }} />}</div>;
};
