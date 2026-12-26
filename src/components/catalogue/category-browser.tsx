import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getPublicProducts, keepUnits, serializeProductQuery, visibleText } from "@/catalogue/catalogue-utils";
import { getCategoryIcon } from "@/catalogue/category-icons";
import { getCategoryImage } from "@/catalogue/home-stage";
import { AutoCarousel } from "@/components/auto-carousel";
import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { PublicImage } from "@/components/catalogue/public-image";
import { UiIcon } from "@/components/ui-icon";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProductResults } from "@/hooks/use-product-results";
import { useNavigate } from "@/motion/nav";
import { useAppContext } from "@/state/app-context";
import { CategoryDto, DomainCode, MediaDto } from "@/types/public-api";

/** Hai hàng thẻ đầy: 2 cột trên điện thoại, 3 cột trên máy bảng dọc, 4 cột khi nằm ngang (cùng mốc với lưới sản phẩm). */
const usePicks = (): number => {
  const tablet = useMediaQuery("(min-width: 600px)");
  const wide = useMediaQuery("(min-width: 1000px)");
  return wide ? MAX_PICKS : tablet ? 6 : 4;
};
/** Luôn hỏi máy chủ đủ cho màn rộng nhất: xoay máy chỉ hiện thêm bớt, không gọi lại. */
const MAX_PICKS = 8;
/** Vuốt lướt qua nhiều danh mục thì chỉ tải sản phẩm của danh mục dừng lại. */
const SETTLE_MS = 240;
/** Danh mục đang xem của từng nhóm, để quay lại từ trang sản phẩm thì vẫn ở đúng chỗ. */
const lastCategory = new Map<DomainCode, string>();

const listPath = (category: CategoryDto) => `/products${serializeProductQuery({ domain: category.domain, category: category.code })}`;

/** Vài sản phẩm của danh mục đang chọn, hiện ngay dưới sân khấu máy. */
const CategoryPicks = ({ category, swap, onCover }: { category: CategoryDto; swap: boolean; onCover: (code: string, media: MediaDto) => void }) => {
  const navigate = useNavigate();
  const { api, phase, catalogueGeneration } = useAppContext();
  const picks = usePicks();
  // Danh mục biết chắc chưa có hàng thì không cần hỏi máy chủ.
  const vacant = category.product_count === 0;
  const results = useProductResults(api, { domain: category.domain, category: category.code, limit: MAX_PICKS }, phase === "ready" && !vacant, MAX_PICKS, MAX_PICKS, "category-picks", catalogueGeneration);
  const products = getPublicProducts(results.loadedProducts).slice(0, picks);
  const name = visibleText(category.display_name) ?? "Danh mục này";
  const cover = products.find((product) => product.cover_media?.type === "IMAGE")?.cover_media;
  useEffect(() => { if (cover) onCover(category.code, cover); }, [category.code, cover, onCover]);
  const loading = !vacant && !results.failure && (results.kind === "idle" || results.kind === "loading");
  // Đã hiện hết thì không mời "Xem cả 3 sản phẩm" để rồi mở ra đúng 3 sản phẩm đó.
  const more = results.failure || !category.product_count || category.product_count > products.length;
  return <section className={`category-picks${swap ? " category-picks--swap" : ""}`} aria-label={`Sản phẩm: ${name}`} aria-busy={loading}>
    {loading && !products.length ? <CatalogueSkeleton cards={picks / 2} /> : null}
    {products.length ? <ProductGrid products={products} returnPath={`/categories?domain=${category.domain}`} label={`Sản phẩm: ${name}`} loadedCount={products.length} /> : null}
    {!loading && !products.length ? <div className="category-picks__empty">
      <p>{results.failure ? "Chưa tải được sản phẩm của danh mục này." : "Danh mục này chưa có hàng trên app. Cho Hoa\u00a0Nam biết bạn cần gì, nhân viên sẽ tìm giúp."}</p>
      {results.failure ? <button type="button" className="order-button order-button--secondary" onClick={() => void results.reload()}>Thử lại</button>
        : <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/contact", { animate: false })}>Nhờ Hoa Nam tìm giúp</button>}
    </div> : null}
    {products.length && more ? <button type="button" className="order-button order-button--secondary category-picks__all" aria-label={`Xem tất cả ${name}`} onClick={() => navigate(listPath(category), { animate: false })}>
      {category.product_count ? `Xem cả ${category.product_count.toLocaleString("vi-VN")} sản phẩm` : "Xem tất cả sản phẩm"}
    </button> : null}
  </section>;
};

/**
 * Trang Danh mục: một sân khấu lớn, mỗi trang là một danh mục với máy thật; vuốt hoặc chạm hàng ảnh nhỏ
 * để đổi, sản phẩm bên dưới đổi theo. Không tự chạy: tự chạy sẽ đổi danh sách sản phẩm khách đang xem.
 */
export const CategoryBrowser = ({ domain, categories: source }: { domain: DomainCode; categories: CategoryDto[] }) => {
  const navigate = useNavigate();
  // Danh mục chưa có hàng đứng cuối, để trang đầu tiên khách thấy luôn có máy.
  const categories = useMemo(() => [...source].sort((a, b) => Number(a.product_count === 0) - Number(b.product_count === 0)), [source]);
  // Danh mục không có ảnh đóng gói thì lấy ảnh sản phẩm đầu tiên của chính danh mục đó.
  const [covers, setCovers] = useState<Record<string, MediaDto>>({});
  const onCover = useCallback((code: string, media: MediaDto) => setCovers((current) => (current[code] ? current : { ...current, [code]: media })), []);
  const [initial] = useState(() => Math.max(0, categories.findIndex((category) => category.code === lastCategory.get(domain))));
  const [active, setActive] = useState(initial);
  const goTo = useRef<((index: number) => void) | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  // Khách đổi danh mục thì sản phẩm trượt nhẹ vào; mở tab thì hiện ngay, không diễn lại.
  const [first] = useState(categories[initial]?.code);
  const swapped = useRef(false);
  const current = categories[active] ?? categories[0];
  const settled = useDebouncedValue(current, SETTLE_MS).value;
  if (settled && settled.code !== first) swapped.current = true;
  const onActiveChange = useCallback((index: number) => {
    setActive(index);
    if (categories[index]) lastCategory.set(domain, categories[index].code);
  }, [categories, domain]);
  useEffect(() => {
    const rail = railRef.current;
    const thumb = rail?.children[active] as HTMLElement | undefined;
    if (rail && thumb) rail.scrollTo({ left: thumb.offsetLeft - (rail.clientWidth - thumb.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  return <>
    <AutoCarousel className="category-stage" label="Danh mục" interval={0} showControls={false} initialIndex={initial} controller={goTo} onActiveChange={onActiveChange}
      slides={categories.map((category) => {
        const image = getCategoryImage(category.code);
        const name = keepUnits(visibleText(category.display_name) ?? category.code);
        const vacant = category.product_count === 0;
        return { key: category.code, label: name, render: ({ active: shown }) => <button type="button" className="category-slide" aria-label={vacant ? `${name}: chưa có hàng, nhờ Hoa Nam tìm giúp` : `Xem tất cả ${name}`} tabIndex={shown ? undefined : -1} onClick={() => navigate(vacant ? "/contact" : listPath(category), { animate: false })}>
          <span className="category-slide__copy">
            <strong>{name}</strong>
            {vacant ? <small>Chưa có hàng</small> : category.product_count ? <small>{category.product_count.toLocaleString("vi-VN")} sản phẩm</small> : null}
          </span>
          {image ? <img className="category-slide__machine" src={image} alt="" decoding="async" draggable={false} />
            : covers[category.code] ? <span className="category-slide__machine"><PublicImage media={covers[category.code]} alt="" eager /></span>
            : <UiIcon className="category-slide__icon" name={getCategoryIcon(category.code)} size={168} strokeWidth={0.9} />}
          {vacant ? null : <span className="category-slide__go"><UiIcon name="arrowRight" size={22} /></span>}
        </button> };
      })} />
    {categories.length > 1 ? <div ref={railRef} className="category-thumbs" role="group" aria-label="Chọn nhanh danh mục">
      {categories.map((category, index) => {
        const image = getCategoryImage(category.code);
        return <button key={category.code} type="button" aria-pressed={index === active} onClick={() => goTo.current?.(index)}>
          <span className="category-thumbs__photo">{image ? <img src={image} alt="" decoding="async" draggable={false} /> : <UiIcon name={getCategoryIcon(category.code)} size={30} strokeWidth={1.5} />}</span>
          <span>{keepUnits(visibleText(category.display_name) ?? "")}</span>
        </button>;
      })}
    </div> : null}
    {settled ? <CategoryPicks key={settled.code} category={settled} swap={swapped.current} onCover={onCover} /> : null}
  </>;
};
