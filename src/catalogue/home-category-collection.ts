import { ProductCardDto, ProductQuery } from "@/types/public-api";

/**
 * The approved Home shortcut is a curated entry point, not a second backend
 * taxonomy.  The public category continues to be PT_CONCRETE; only these
 * six models form the small "Bê tông và xây dựng" collection shown after the
 * customer selects the Home tile.
 */
export const HOME_CONCRETE_MODEL_CODES = [
  "DZG02-11",
  "DZG02-15",
  "DZG03-15",
  "DZG06-15",
  "DZG06-6S",
  "DZG07-6",
] as const;

export const isConcreteHomeCollection = (query: ProductQuery): boolean =>
  query.home_category === "CONCRETE";

export const getHomeCategoryTitle = (query: ProductQuery): string | null =>
  isConcreteHomeCollection(query) ? "Bê tông và xây dựng" : null;

export const getHomeCategoryCollection = (
  products: ProductCardDto[],
  query: ProductQuery,
): ProductCardDto[] => {
  if (!isConcreteHomeCollection(query)) return products;

  const productsByCode = new Map(
    products.map((product) => [product.primary_code?.trim().toUpperCase(), product]),
  );
  const collection = HOME_CONCRETE_MODEL_CODES.flatMap((code) => {
    const product = productsByCode.get(code);
    return product ? [product] : [];
  });
  // Danh mục không có mã nào trong bộ đã duyệt: hiện cả danh mục, khách không gặp màn "0 sản phẩm".
  return collection.length ? collection : products;
};
