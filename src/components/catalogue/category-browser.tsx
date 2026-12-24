import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getPublicProducts, serializeProductQuery, visibleText } from "@/catalogue/catalogue-utils";
import { getCategoryIcon } from "@/catalogue/category-icons";
import { getCategoryImage } from "@/catalogue/home-stage";
import { AutoCarousel } from "@/components/auto-carousel";
import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { PublicImage } from "@/components/catalogue/public-image";
import { UiIcon } from "@/components/ui-icon";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProductResults } from "@/hooks/use-product-results";
import { useNavigate } from "@/motion/nav";
import { useAppContext } from "@/state/app-context";
import { CategoryDto, DomainCode, MediaDto } from "@/types/public-api";

/** Hai hàng thẻ: 2 cột trên điện thoại, 3 cột trên máy bảng. */
const PICKS = typeof window !== "undefined" && window.innerWidth >= 700 ? 6 : 4;
/** Vuốt lướt qua nhiều danh mục thì chỉ tải sản phẩm của danh mục dừng lại. */
const SETTLE_MS = 240;
/** Danh mục đang xem của từng nhóm, để quay lại từ trang sản phẩm thì vẫn ở đúng chỗ. */
const lastCategory = new Map<DomainCode, string>();

const listPath = (category: CategoryDto) => `/products${serializeProductQuery({ domain: category.domain, category: category.code })}`;

/** Vài sản phẩm của danh mục đang chọn, hiện ngay dưới sân khấu máy. */
const CategoryPicks = ({ category, onCover }: { category: CategoryDto; onCover: (code: string, media: MediaDto) => void }) => {
  const navigate = useNavigate();
  const { api, phase, catalogueGeneration } = useAppContext();
  const results = useProductResults(api, { domain: category.domain, category: category.code, limit: PICKS }, phase === "ready", PICKS, PICKS, "category-picks", catalogueGeneration);
  const products = getPublicProducts(results.loadedProducts).slice(0, PICKS);
  const name = visibleText(category.display_name) ?? "danh mục này";
  const cover = products.find((product) => product.cover_media?.type === "IMAGE")?.cover_media;
  useEffect(() => { if (cover) onCover(category.code, cover); }, [category.code, cover, onCover]);
  const loading = !results.failure && (results.kind === "idle" || results.kind === "loading");
  return <section className="category-picks" aria-label={`Sản phẩm: ${name}`} aria-busy={loading}>
    {loading && !products.length ? <CatalogueSkeleton cards={2} /> : null}
    {products.length ? <ProductGrid products={products} returnPath={`/categories?domain=${category.domain}`} label={`Sản phẩm: ${name}`} loadedCount={products.length} /> : null}
    {!loading && !products.length ? <div className="category-picks__empty">
      <p>{results.failure ? "Chưa tải được sản phẩm của danh mục này." : `Chưa có ${name.toLocaleLowerCase("vi")} trên app.`}</p>
      {results.failure ? null : <button type="button" className="category-picks__all" onClick={() => navigate("/contact", { animate: false })}>Nhờ Hoa Nam tìm giúp <UiIcon name="arrowRight" size={18} /></button>}
    </div> : null}
    {products.length || results.failure ? <button type="button" className="category-picks__all" onClick={() => navigate(listPath(category), { animate: false })}>
      Xem tất cả {name.toLocaleLowerCase("vi")} <UiIcon name="arrowRight" size={18} />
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
  const current = categories[active] ?? categories[0];
  const settled = useDebouncedValue(current, SETTLE_MS).value;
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
    <AutoCarousel className="category-stage" label="Danh mục" interval={0} gap={10} showControls={false} initialIndex={initial} controller={goTo} onActiveChange={onActiveChange}
      slides={categories.map((category) => {
        const image = getCategoryImage(category.code);
        const name = visibleText(category.display_name) ?? category.code;
        return { key: category.code, label: name, render: ({ active: shown }) => <button type="button" className="category-slide" aria-label={`Xem tất cả ${name}`} tabIndex={shown ? undefined : -1} onClick={() => navigate(listPath(category), { animate: false })}>
          <span className="category-slide__copy">
            <strong>{name}</strong>
            {category.product_count ? <small>{category.product_count.toLocaleString("vi-VN")} sản phẩm</small> : null}
          </span>
          {image ? <img className="category-slide__machine" src={image} alt="" decoding="async" draggable={false} />
            : covers[category.code] ? <span className="category-slide__machine"><PublicImage media={covers[category.code]} alt="" eager /></span>
            : <UiIcon className="category-slide__icon" name={getCategoryIcon(category.code)} size={168} strokeWidth={0.9} />}
          <span className="category-slide__go"><UiIcon name="arrowRight" size={22} /></span>
        </button> };
      })} />
    {categories.length > 1 ? <div ref={railRef} className="category-thumbs" role="group" aria-label="Chọn nhanh danh mục">
      {categories.map((category, index) => {
        const image = getCategoryImage(category.code);
        return <button key={category.code} type="button" aria-pressed={index === active} onClick={() => goTo.current?.(index)}>
          <span className="category-thumbs__photo">{image ? <img src={image} alt="" decoding="async" draggable={false} /> : <UiIcon name={getCategoryIcon(category.code)} size={30} strokeWidth={1.5} />}</span>
          <span>{visibleText(category.display_name)}</span>
        </button>;
      })}
    </div> : null}
    {settled ? <CategoryPicks key={settled.code} category={settled} onCover={onCover} /> : null}
  </>;
};
