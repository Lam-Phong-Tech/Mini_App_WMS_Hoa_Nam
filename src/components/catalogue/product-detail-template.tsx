import { useEffect, useMemo, useRef, useState } from "react";
import { OrderDetailPurchase, OrderPrice, OrderStickyBuy } from "@/components/order-controls";
import { canOrderSellable, getMaxQuantity, getSellable, validCartQuantity } from "@/order/cart-model";
import { getVariantLabels, pickVariant } from "@/catalogue/variant-choice";
import { getProductTraits, splitHighlights } from "@/catalogue/product-highlights";
import { useOrderCart } from "@/state/order-context";

import { getAvailabilityLabel, getProductDisplayName, getProductMedia, getVisibleVariants, isPreorderAvailability, visibleText } from "@/catalogue/catalogue-utils";
import { getKeySpecs } from "@/catalogue/key-specs";
import { formatSpecText, SpecValue } from "@/components/catalogue/spec-value";
import { ChipChoice } from "@/components/chip-choice";
import { ContactActions } from "@/components/catalogue/contact-actions";
import { DetailTabs } from "@/components/catalogue/detail-tabs";
import { ProductGallery } from "@/components/catalogue/product-gallery";
import { ProductRail } from "@/components/catalogue/product-rail";
import { UiIcon } from "@/components/ui-icon";
import {
  ProductCardDto,
  ProductDetailDto,
  PublicConfigDto,
} from "@/types/public-api";

const DOMAIN_LABELS = {
  POWER_TOOLS: "Máy công cụ",
  HAND_TOOLS: "Dụng cụ cầm tay",
  ACCESSORIES: "Phụ kiện",
} as const;

interface ProductDetailTemplateProps {
  product: ProductDetailDto;
  config: PublicConfigDto | null;
  relatedProducts: ProductCardDto[];
  /** Phiên bản đang chọn nằm trên địa chỉ trang, nên quay lại từ giỏ hay từ form vẫn còn nguyên. */
  variantId?: string | null;
  /** Số lượng mang theo khi khách vừa đổi sang mã khác cùng dòng. */
  startQuantity?: number;
  onSelectVariant?: (variantId: string, quantity: number) => void;
  /** Tấm ảnh đang xem, dùng chung với khung ảnh lớn. */
  photo?: number;
  onPhoto?: (index: number) => void;
  onOpenGallery: (variantId?: string) => void;
  onOpenProduct: (slug: string) => void;
  /** `preorder` marks a request left for an out-of-stock product or SKU. */
  onRequestConsultation: (variantId?: string, preorder?: boolean) => void;
  onRequestSpecification: () => void;
  isSaved: boolean;
  onToggleSaved: () => void;
  isCompared: boolean;
  onToggleCompare: () => void;
}

interface ProductFact {
  label: string;
  value: string;
  state?: "is-preorder" | "is-success";
}

/**
 * The canonical public Product Detail layout.
 *
 * Every product is projected from the public DTO into this same template:
 * gallery → identity → information/specification tabs → related → contacts.
 * Prices/quantities are a separate, explicitly gated DEV order prototype;
 * the public DTO still contains no commercial or internal/source metadata.
 */
export const ProductDetailTemplate = ({
  product,
  config,
  relatedProducts,
  variantId = null,
  startQuantity,
  onSelectVariant,
  photo,
  onPhoto,
  onOpenGallery,
  onOpenProduct,
  onRequestConsultation,
  onRequestSpecification,
  isSaved,
  onToggleSaved,
  isCompared,
  onToggleCompare,
}: ProductDetailTemplateProps) => {
  const orderCart = useOrderCart();
  const firstQuantity = startQuantity && validCartQuantity(startQuantity) ? startQuantity : 1;
  const [orderQuantity, setOrderQuantity] = useState(firstQuantity);
  const variants = useMemo(() => getVisibleVariants(product.variants), [product.variants]);
  const selectedVariant = pickVariant(variants, product.product_id, variantId).variant;
  const sellable = getSellable(product, selectedVariant);
  const canAddToCart = orderCart !== null && canOrderSellable(sellable);
  // Đổi phiên bản thì giữ số lượng khách vừa chọn; chỉ sang sản phẩm khác mới về 1.
  useEffect(() => setOrderQuantity(firstQuantity), [firstQuantity, product.product_id]);
  // Phiên bản này còn ít hơn số đang chọn thì hạ xuống bằng số còn; số còn ghi ngay trên trang.
  const maxQuantity = getMaxQuantity(sellable.stock);
  useEffect(() => setOrderQuantity((current) => Math.min(current, maxQuantity)), [maxQuantity]);
  const specGroups = product.spec_groups
    ?.map((group) => ({
      ...group,
      label: visibleText(group.label),
      items: group.items
        .map((item) => ({ ...item, label: visibleText(item.label), value: visibleText(item.value), unit: visibleText(item.unit) }))
        .filter((item): item is typeof item & { label: string; value: string } => Boolean(item.label && item.value)),
    }))
    .filter((group): group is typeof group & { label: string } => Boolean(group.label && group.items.length)) ?? [];
  const description = visibleText(product.description);
  const usage = visibleText(product.usage);
  const packageContents = visibleText(product.package_contents);
  const category = visibleText(product.category.display_name);
  const primaryCode = visibleText(product.primary_code);
  // Mã hiển thị dưới nhãn: mã chính, thiếu thì dùng model (khách tìm theo mã này).
  const codeLabel = primaryCode ?? visibleText(product.model);
  // Thanh mua ở đáy luôn hiện: nút chính của màn nằm một chỗ, không thu vào khi cuộn.
  const articleRef = useRef<HTMLElement>(null);
  const keySpecs = getKeySpecs(product.spec_groups);
  // The catalogue status is the public customer promise. A PREORDER product
  // must remain PREORDER on Detail even when a backend variant carries a
  // stale/default IN_STOCK value (see `getSellable`); otherwise entering from the
  // `Đặt trước` filter silently changes both the badge and CTA to `Sẵn hàng`.
  const isPreorder = isPreorderAvailability(sellable.availability);
  /** Máy chủ chưa nói còn hàng hay không: không ghi "Sẵn hàng" rồi lại mời hỏi tình trạng hàng. */
  const isUnconfirmed = !isPreorder && !sellable.confirmed;
  const availabilityLabel = isUnconfirmed ? "Hỏi tình trạng hàng" : getAvailabilityLabel(sellable.availability, sellable.stock, sellable.unit);
  const hasGalleryMedia = getProductMedia(product, selectedVariant).length > 0;
  const visibleBundleItems = product.bundle_items?.filter((item) => visibleText(item.label)) ?? [];
  const visibleCompatibility = product.compatibility?.filter((item) => visibleText(item.label)) ?? [];
  const relatedAreSameCategory = relatedProducts.length > 0 && relatedProducts.every((item) => item.category.code === product.category.code);
  const descriptionHighlights = splitHighlights(description);
  const benefitItems = descriptionHighlights.length > 1 ? descriptionHighlights : getProductTraits(product);
  // Một câu giới thiệu ngay dưới giá; mô tả nhiều dòng thì đã thành danh sách "Công dụng".
  const lead = descriptionHighlights.length > 1 ? visibleText(product.summary) : description;
  const productFacts: ProductFact[] = [];
  if (primaryCode) productFacts.push({ label: "Mã sản phẩm", value: primaryCode });
  productFacts.push({ label: "Nhóm sản phẩm", value: DOMAIN_LABELS[product.domain] });
  if (category) productFacts.push({ label: "Danh mục", value: category });
  productFacts.push({
    label: "Tình trạng",
    value: availabilityLabel,
    ...(isUnconfirmed ? {} : { state: isPreorder ? "is-preorder" as const : "is-success" as const }),
  });

  // Bước mua đứng ngay dưới giá; hàng đặt trước thì khách đọc về máy trước rồi mới tới cách đặt.
  const purchase = orderCart ? <OrderDetailPurchase product={product} variant={selectedVariant} quantity={orderQuantity} onQuantityChange={setOrderQuantity} /> : null;
  const linkedList = (title: string, items: typeof visibleBundleItems) => items.length ? <div className="pd-block">
    <h2>{title}</h2>
    <ul className="pd-list">
      {items.map((item, index) => <li key={`${item.product_slug ?? "label"}:${index}`}>
        {item.product_slug ? <button type="button" className="stage-link" onClick={() => onOpenProduct(item.product_slug!)}>{visibleText(item.label)}</button> : visibleText(item.label)}
      </li>)}
    </ul>
  </div> : null;

  return (
    <article className="pd" ref={articleRef}>
      <DetailTabs hostRef={articleRef} resetKey={`${product.product_id}:${relatedProducts.length}`} />
      <div className="detail-template__layout">
      <section className="pd-stage" aria-label="Hình ảnh sản phẩm">
        <ProductGallery product={product} variant={selectedVariant} index={photo} onIndexChange={onPhoto} onOpen={() => onOpenGallery(selectedVariant?.variant_id)} />
        {hasGalleryMedia ? <button className="pd-zoom" type="button" aria-label="Xem ảnh lớn" onClick={() => onOpenGallery(selectedVariant?.variant_id)}><UiIcon name="zoomIn" size={20} /></button> : null}
      </section>

      <div className="detail-template__summary">
      <section className="pd-buy">
        <div className="pd-top">
          <div className="pd-top__facts">
            {codeLabel ? <p>{codeLabel}</p> : null}
            <p className="pd-top__status"><UiIcon name={isPreorder ? "clock" : isUnconfirmed ? "message" : "checkCircle"} size={17} />{availabilityLabel}</p>
          </div>
          <div className="detail-template__identity-actions">
            <button type="button" className={`pd-tool${isSaved ? " is-on" : ""}`} aria-label={isSaved ? "Bỏ lưu sản phẩm" : "Lưu sản phẩm"} aria-pressed={isSaved} onClick={onToggleSaved}>
              <UiIcon name="heart" size={23} /><span className="order-visually-hidden">{isSaved ? "Đã lưu" : "Lưu"}</span>
            </button>
            <button type="button" className={`pd-tool${isCompared ? " is-on" : ""}`} aria-label={isCompared ? "Bỏ khỏi so sánh" : "So sánh sản phẩm"} aria-pressed={isCompared} onClick={onToggleCompare}>
              <UiIcon name="gitCompare" size={23} /><span className="order-visually-hidden">{isCompared ? "Đang so sánh" : "So sánh"}</span>
            </button>
          </div>
        </div>
        <h1>{getProductDisplayName(product)}</h1>
        {category ? <p className="detail-template__model">{category}</p> : null}
        <OrderPrice product={product} variant={selectedVariant} />
        {/* Hàng chưa về: giá trên app là giá tham khảo, nói rõ ngay dưới giá để không trái với bước "xác nhận giá". */}
        {isPreorder && sellable.unitPrice !== null ? <p className="pd-price-note">Giá dự kiến, Hoa&nbsp;Nam xác nhận khi có hàng</p> : null}
        {variants.length > 1 && selectedVariant ? <ChipChoice name="detail-variant" legend="Phiên bản" wrap value={selectedVariant.variant_id}
          options={getVariantLabels(variants).map((label, index) => ({ value: variants[index].variant_id, label }))} onChange={(id) => onSelectVariant?.(id, orderQuantity)} /> : null}
        {canAddToCart ? purchase : null}
        {keySpecs.length ? <dl className="pd-specs">
          {keySpecs.map((spec) => <div key={spec.code}><dt>{spec.label}</dt><dd><SpecValue value={spec.value} /></dd></div>)}
        </dl> : null}
        {lead ? <p className="pd-lead">{lead}</p> : null}
        {canAddToCart ? null : purchase}
      </section>

      <section className="pd-section">
        {benefitItems.length ? <div className="pd-block">
          <h2>Công dụng và đặc điểm</h2>
          <ul className="pd-list">{benefitItems.map((benefit, index) => <li key={`${benefit}:${index}`}>{benefit}</li>)}</ul>
        </div> : null}
        {usage ? <p className="pd-text">{usage}</p> : null}
        {packageContents ? <div className="pd-block"><h2>Phụ kiện và cấu hình</h2><p className="pd-text">{packageContents}</p></div> : null}
        {linkedList("Bao gồm", visibleBundleItems)}
        {linkedList("Tương thích", visibleCompatibility)}
        <div className="pd-consult">
          <UiIcon name="message" size={22} />
          <p>{orderCart ? "Cần tư vấn thêm? Gọi hoặc nhắn Hoa\u00a0Nam để được hỗ trợ." : "Quan tâm đến sản phẩm này? Gửi yêu cầu để được tư vấn về sản phẩm và đặt hàng."}</p>
          {orderCart ? <ContactActions config={config} /> : null}
        </div>
      </section>
      </div>
      </div>

      <div className="detail-template__information-grid">
      <section className="pd-section" aria-label="Thông tin sản phẩm">
        <h2>Thông tin sản phẩm</h2>
        <dl className="pd-facts">
          {productFacts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd className={fact.state}>
            {fact.state ? <span className="detail-template__availability"><UiIcon name={fact.state === "is-preorder" ? "clock" : "checkCircle"} size={16} />{fact.value}</span> : fact.value}
          </dd></div>)}
        </dl>
      </section>

      <section className="pd-section pd-section--specs" aria-label="Thông số kỹ thuật">
        <h2>Thông số kỹ thuật</h2>
        {specGroups.map((group) => <div key={group.code} className="pd-spec-group">
          {specGroups.length > 1 ? <h3>{group.label}</h3> : null}
          <dl className="pd-facts">{group.items.map((item) => <div key={item.code}><dt>{item.label}</dt><dd>{formatSpecText(`${item.value}${item.unit ? ` ${item.unit}` : ""}`)}</dd></div>)}</dl>
        </div>)}
        <p className="pd-text">Liên hệ để được tư vấn thông số phù hợp với công việc của bạn.</p>
        <button type="button" className="stage-link" onClick={onRequestSpecification}>Tư vấn thông số<UiIcon name="chevronRight" size={18} /></button>
      </section>
      </div>

      {relatedProducts.length ? (
        <section className="pd-section pd-section--related" aria-label="Sản phẩm liên quan">
          <h2>Sản phẩm liên quan</h2>
          <p className="pd-text">{relatedAreSameCategory ? "Khám phá thêm sản phẩm cùng danh mục." : "Khám phá thêm sản phẩm cùng nhóm."}</p>
          <ProductRail products={relatedProducts} label="Sản phẩm liên quan" onOpen={(related) => onOpenProduct(related.slug)} />
        </section>
      ) : null}

      <section className="detail-template__conversion" aria-label="Yêu cầu sản phẩm">
        <div className="detail-template__conversion-summary">
          <strong>{primaryCode ?? visibleText(product.model) ?? getProductDisplayName(product)}</strong>
          <span>{getProductDisplayName(product)}</span>
        </div>
        {canAddToCart ? <OrderStickyBuy product={product} variant={selectedVariant} quantity={orderQuantity} onQuantityChange={setOrderQuantity} /> : <button type="button" className="detail-template__request" onClick={() => onRequestConsultation(selectedVariant?.variant_id, isPreorder)}>{isPreorder ? <><UiIcon name="clock" size={20} />Đăng ký đặt trước</> : orderCart ? "Hỏi hàng và báo giá" : "Gửi yêu cầu đặt hàng"}</button>}
        {orderCart ? null : <ContactActions config={config} compact showUnavailable className="detail-template__contact-actions" />}
      </section>
    </article>
  );
};
