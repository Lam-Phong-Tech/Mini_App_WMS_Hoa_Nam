import { useNavigate } from "zmp-ui";

import {
  createProductDetailPath,
  getAvailabilityLabel,
  getProductDisplayName,
  isPreorderAvailability,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { UiIcon } from "@/components/ui-icon";
import { OrderPreviewPrice } from "@/components/order-preview-controls";
import { ProductCardDto } from "@/types/public-api";

import { PublicImage } from "./public-image";

interface SearchResultListProps {
  products: ProductCardDto[];
  returnPath: string;
}

/** Search has a distinct compact result treatment in the approved Preview.
 * Catalogue results remain cards; search results use one readable row per
 * product so names, codes and availability never compete for card height. */
export const SearchResultList = ({ products, returnPath }: SearchResultListProps) => {
  const navigate = useNavigate();

  return (
    <section className="search-suggestion-results" aria-label="Kết quả tìm kiếm">
      <div className="search-suggestion-results__list">
        {products.map((product) => {
          const displayName = getProductDisplayName(product) ?? product.name;
          // The approved search row identifies a result by its public SKU/code.
          // Category labels are already expressed by filters and overflow the
          // compact row, so they must not replace the model code here.
          const model = visibleText(product.primary_code) ?? visibleText(product.model);
          const isPreorder = isPreorderAvailability(product.availability);

          return (
            <button
              key={product.product_id}
              type="button"
              onClick={() => navigate(createProductDetailPath(product.slug, returnPath), { animate: false })}
              aria-label={`Xem ${product.name}`}
            >
              <PublicImage media={product.cover_media} alt={product.name} className="search-suggestion-results__image" />
              <span className="search-suggestion-results__copy">
                <strong>{displayName}</strong>
                {model ? <small>{model}</small> : null}
                <OrderPreviewPrice product={product} />
              </span>
              <span className={`availability-chip ${isPreorder ? "availability-chip--preorder" : ""}`}>
                <UiIcon name={isPreorder ? "clock" : "checkCircle"} size={14} strokeWidth={2} />
                {getAvailabilityLabel(product.availability)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
