import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getProductDisplayName, getProductMedia, isPublicMediaUrl, visibleText } from "@/catalogue/catalogue-utils";
import { SheetPortal } from "@/components/sheet-portal";
import { UiIcon } from "@/components/ui-icon";
import { useImageZoom } from "@/hooks/use-image-zoom";
import { useBackLayer } from "@/motion/back-guard";
import { loadNativeZaloSdk, setNativeHeaderTone } from "@/services/zalo-runtime";
import { MediaDto, ProductDetailDto, VariantDto } from "@/types/public-api";

import { PublicImage } from "./public-image";

interface ProductGalleryProps {
  product: ProductDetailDto;
  galleryMode?: boolean;
  variant?: VariantDto | null;
  /** Khung ảnh mở đè lên trang đang xem (không phải một trang riêng). */
  asLayer?: boolean;
  onClose?: () => void;
  /** Chạm vào ảnh trên trang chi tiết: mở ảnh lớn. */
  onOpen?: () => void;
  /** Tấm đang xem: trang và khung ảnh lớn dùng chung nên mở ra đúng tấm đó, đóng lại vẫn ở tấm vừa xem. */
  index?: number;
  onIndexChange?: (index: number) => void;
}

const ZOOM_STEP = 0.5;

/** Vuốt ngang rõ ràng mới sang ảnh khác; cuộn trang hơi chéo thì không. */
export const getPhotoStep = (dx: number, dy: number): 1 | -1 | 0 =>
  Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5 ? (dx < 0 ? 1 : -1) : 0;

const openMedia = (media: MediaDto): void => {
  if (!isPublicMediaUrl(media.url)) return;
  void loadNativeZaloSdk().then((sdk) => sdk?.openWebview({ url: media.url, config: { style: "normal" } })).catch(() => {
    // Use the existing safe detail state rather than surfacing platform diagnostics.
  });
};

const MediaDocument = ({ media }: { media: MediaDto | null }) => <button type="button" className="media-document" onClick={() => media && openMedia(media)}>
  <UiIcon name={media?.type === "VIDEO" ? "play" : "fileText"} size={34} />
  <strong>{media?.type === "VIDEO" ? "Mở video" : "Mở tài liệu"}</strong>
  <span>{visibleText(media?.alt) ?? "Nội dung công khai"}</span>
</button>;

/**
 * Ảnh lớn: phủ kín màn hình trên nền sáng (máy màu đen vẫn rõ, ảnh nền trắng liền một mảng), chỉ còn nút
 * đóng, tên máy và hàng nút phóng to.
 */
const ImageViewer = ({ product, media, asLayer, index, setIndex, onClose }: {
  product: ProductDetailDto; media: MediaDto[]; asLayer: boolean; index: number; setIndex: (index: number) => void; onClose?: () => void;
}) => {
  /** Tấm không tải được (đếm theo lần thử) để hiện lời báo thay cho màn trắng. */
  const [failedAt, setFailedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const active = media[Math.min(index, media.length - 1)] ?? null;
  const step = useCallback((by: 1 | -1) => setIndex((index + by + media.length) % media.length), [index, media.length, setIndex]);
  const broken = active?.type === "IMAGE" && failedAt === active.media_id;
  const { percent, atMax, reset, zoomBy, handlers } = useImageZoom(frameRef, `${product.product_id}:${index}`, { onSwipe: media.length > 1 ? step : () => undefined, onClose });

  // Nút Back của máy và phím Esc đóng khung ảnh lớn, không rời trang sản phẩm.
  useBackLayer(asLayer && Boolean(onClose), () => onClose?.());
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    // Trang chi tiết đang để thanh trạng thái chữ trắng trên nền navy; khung ảnh nền sáng thì chữ phải đen.
    setNativeHeaderTone("light");
    return () => {
      setNativeHeaderTone(document.querySelector('.hn-shell[data-tone="dark"]') ? "dark" : "light");
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const name = getProductDisplayName(product) ?? product.name;
  const code = visibleText(product.primary_code) ?? visibleText(product.model);
  return <SheetPortal>
    <div className="product-gallery-modal" role="dialog" aria-modal="true" aria-label="Ảnh sản phẩm">
      <section className="viewer">
        <header className="viewer__head">
          <button type="button" ref={closeRef} aria-label="Đóng ảnh sản phẩm" onClick={onClose}><UiIcon name="x" size={24} /></button>
          <p><b>{name}</b>{code && code !== name ? <small>{code}</small> : null}</p>
        </header>
        <div className="viewer__frame" ref={frameRef} {...(active?.type === "IMAGE" ? handlers : {})}>
          {broken ? <div className="viewer__broken" role="alert"><UiIcon name="imageOff" size={48} strokeWidth={1.4} /><p>Chưa tải được ảnh này</p>
            <button type="button" className="order-button order-button--secondary" onClick={() => { setAttempt((count) => count + 1); setFailedAt(null); }}>Thử lại</button></div>
            : active?.type === "IMAGE" ? <PublicImage key={`${active.media_id}:${attempt}`} media={active} alt={product.name} eager onFail={() => setFailedAt(active.media_id)} /> : <MediaDocument media={active} />}
        </div>
        <footer className="viewer__foot">
          {media.length > 1 ? <div className="viewer__thumbs" role="group" aria-label="Chọn ảnh">
            {media.map((item, position) => <button key={item.media_id} type="button" aria-pressed={position === index} aria-label={`Ảnh ${position + 1} trên ${media.length}`} onClick={() => setIndex(position)}>
              {item.type === "IMAGE" ? <PublicImage media={item} alt="" /> : <UiIcon name={item.type === "VIDEO" ? "play" : "fileText"} size={22} />}
            </button>)}
          </div> : null}
          {active?.type === "IMAGE" && !broken ? <div className="viewer__zoom" role="group" aria-label="Thu phóng ảnh">
            <button type="button" aria-label="Thu nhỏ" onClick={() => zoomBy(-ZOOM_STEP)} disabled={percent <= 100}><UiIcon name="zoomOut" size={22} /></button>
            <output aria-live="polite">{percent}%</output>
            <button type="button" aria-label="Phóng to" onClick={() => zoomBy(ZOOM_STEP)} disabled={atMax}><UiIcon name="zoomIn" size={22} /></button>
            <button type="button" className="viewer__fit" onClick={reset} disabled={percent <= 100}>Vừa màn hình</button>
          </div> : null}
        </footer>
      </section>
    </div>
  </SheetPortal>;
};

export const ProductGallery = ({ product, galleryMode = false, variant = null, asLayer = false, onClose, onOpen, index, onIndexChange }: ProductGalleryProps) => {
  const media = useMemo(() => getProductMedia(product, variant), [product, variant]);
  const [ownIndex, setOwnIndex] = useState(0);
  const setActiveIndex = onIndexChange ?? setOwnIndex;
  const activeIndex = Math.min(index ?? ownIndex, Math.max(media.length - 1, 0));
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [failedAt, setFailedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const activeMedia = media[activeIndex] ?? null;

  useEffect(() => setOwnIndex(0), [variant?.variant_id, product.product_id]);

  // Sản phẩm chưa có ảnh: giữ khung ảnh với biểu tượng, không để dải navy trống hay nửa trang trắng trên máy bảng.
  if (!media.length) return galleryMode ? null : <div className="pd-photo pd-photo--none"><UiIcon name="imageOff" size={48} strokeWidth={1.4} /><p>Sản phẩm này chưa có ảnh</p></div>;
  if (galleryMode) return <ImageViewer product={product} media={media} asLayer={asLayer} index={activeIndex} setIndex={setActiveIndex} onClose={onClose} />;

  const step = (by: 1 | -1) => setActiveIndex((activeIndex + by + media.length) % media.length);
  const isImage = activeMedia?.type === "IMAGE";
  const broken = isImage && failedAt === activeMedia.media_id;
  const retry = () => { setAttempt((count) => count + 1); setFailedAt(null); };

  return <>
    <div
      className={`pd-photo${broken ? " pd-photo--broken" : ""}`}
      // Khách hay chạm thẳng vào ảnh; bàn phím và trình đọc màn hình dùng nút "Xem ảnh lớn" bên cạnh.
      onClick={isImage && !broken ? onOpen : undefined}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        swipeStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { swipeStart.current = null; }}
      onTouchEnd={(event) => {
        const from = swipeStart.current;
        const to = event.changedTouches[0];
        swipeStart.current = null;
        const by = from && to && !event.touches.length && media.length >= 2 ? getPhotoStep(to.clientX - from.x, to.clientY - from.y) : 0;
        if (by) step(by);
      }}
    >
      {broken ? <button type="button" onClick={retry}><UiIcon name="imageOff" size={48} strokeWidth={1.4} />Chưa tải được ảnh<b>Chạm để thử lại</b></button>
        : isImage ? <PublicImage key={`${activeMedia.media_id}:${attempt}`} media={activeMedia} alt={product.name} eager trimWhitespace onFail={() => setFailedAt(activeMedia.media_id)} />
          : <MediaDocument media={activeMedia} />}
    </div>
    {media.length > 1 ? (
      <div className="pd-photo-nav" role="group" aria-label="Chuyển ảnh">
        <button type="button" onClick={() => step(-1)} aria-label="Ảnh trước"><UiIcon name="chevronLeft" size={22} /></button>
        <span aria-live="polite">{activeIndex + 1}/{media.length}</span>
        <button type="button" onClick={() => step(1)} aria-label="Ảnh tiếp theo"><UiIcon name="chevronRight" size={22} /></button>
      </div>
    ) : null}
  </>;
};
