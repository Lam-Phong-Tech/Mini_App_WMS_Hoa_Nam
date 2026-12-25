import { getProductDisplayName, isPreorderAvailability } from "@/catalogue/catalogue-utils";
import { getProductModelLabel } from "@/catalogue/product-identity";
import { UiIcon } from "@/components/ui-icon";
import { ProductCardDto } from "@/types/public-api";

import { PublicImage } from "./public-image";

/** Một dòng sản phẩm để chọn (So sánh, Yêu cầu nhiều sản phẩm): bấm cả dòng, dấu bên phải cho biết đã chọn chưa. */
export const ProductPick = ({ product, label, picked, disabled, onClick }: {
  product: ProductCardDto; label: string; picked?: boolean; disabled?: boolean; onClick: () => void;
}) => {
  const name = getProductDisplayName(product) ?? product.name;
  const code = getProductModelLabel(product);
  return <button type="button" className={`pick-row${picked ? " is-picked" : ""}`} aria-label={label} aria-pressed={picked} disabled={disabled} onClick={onClick}>
    <PublicImage media={product.cover_media} alt="" className="pick-row__image" />
    <span className="pick-row__copy"><strong>{name}</strong><small>{code === name ? "" : code}{isPreorderAvailability(product.availability) ? `${code === name ? "" : ", "}đặt trước` : ""}</small></span>
    <span className="pick-row__mark" aria-hidden="true"><UiIcon name={picked ? "check" : "plus"} size={18} strokeWidth={2.4} /></span>
  </button>;
};
