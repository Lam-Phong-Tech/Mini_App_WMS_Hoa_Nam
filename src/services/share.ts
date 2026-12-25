import { ProductDetailDto, VariantDto } from "@/types/public-api";
import { loadNativeZaloSdk } from "@/services/zalo-runtime";

export interface ProductShareContext {
  slug: string;
  name: string;
  model?: string | null;
  variantId?: string | null;
  coverUrl?: string | null;
}

export const buildProductDeepLink = (
  slug: string,
  variantId?: string | null,
  origin = typeof window === "undefined" ? "" : window.location.origin,
): string => {
  const path = `/products/${encodeURIComponent(slug)}`;
  const search = variantId ? `?variant_id=${encodeURIComponent(variantId)}` : "";
  return `${origin}${path}${search}`;
};

export const getProductShareContext = (
  product: ProductDetailDto,
  variant: VariantDto | null,
): ProductShareContext => ({
  slug: product.slug,
  name: product.name,
  model: product.model,
  variantId: variant?.variant_id ?? null,
  coverUrl: product.cover_media?.url ?? null,
});

export type ShareResult = "shared" | "fallback-shared" | "copied" | "unavailable";

/** Chép chữ vào bộ nhớ tạm. Trả về `false` khi máy không cho chép, để nơi gọi báo đúng sự thật. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* trình duyệt trong Zalo có thể chặn: thử cách cũ bên dưới */ }
  if (typeof document === "undefined") return false;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
  document.body.append(field);
  field.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { copied = false; }
  field.remove();
  return copied;
};

const copyDeepLink = async (link: string): Promise<ShareResult> => {
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ url: link });
      return "fallback-shared";
    } catch {
      // User cancellation or unsupported browser is handled by the next fallback.
    }
  }

  return await copyText(link) ? "copied" : "unavailable";
};

export const shareProduct = async (
  context: ProductShareContext,
): Promise<ShareResult> => {
  const link = buildProductDeepLink(context.slug, context.variantId);

  try {
    const sdk = await loadNativeZaloSdk();
    if (sdk) {
      await sdk.openShareSheet({
        type: "link",
        data: { link, chatOnly: false },
      });
      return "shared";
    }
  } catch {
    // Browser fallback is handled below, as is a native bridge failure.
  }

  return copyDeepLink(link);
};

export const getShareDescription = (context: ProductShareContext): string => {
  const model = context.model?.trim();
  return model ? `${context.name} · ${model}` : context.name;
};
