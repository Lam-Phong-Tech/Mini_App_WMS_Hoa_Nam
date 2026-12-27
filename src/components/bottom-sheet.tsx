import { FormEvent, KeyboardEvent, MouseEvent, ReactNode, Ref, RefObject, useEffect, useId, useRef, useState } from "react";
import { useSnackbar } from "zmp-ui";

import { SheetPortal } from "@/components/sheet-portal";
import { UiIcon } from "@/components/ui-icon";
import { getFocusedFieldScrollDelta } from "@/hooks/use-native-keyboard";
import { useBackLayer } from "@/motion/back-guard";
import { prefersReducedMotion } from "@/motion/reduced-motion";
import { useSheetDrag } from "@/motion/sheet-drag";
import { keepWords } from "@/validation/text-input";

/** Tấm trượt xuống trong 220ms rồi còn nằm lại (trong suốt) thêm một nhịp: chạm đúp vào nút đóng không rơi xuống trang bên dưới. */
const EXIT_MS = 300;
/** Chạm đúp để mở tấm: lần chạm thứ hai rơi vào tấm vừa hiện, không phải khách chọn thứ nằm dưới ngón tay. */
const TAP_GUARD_MS = 300;
/** Phần màn hình bị bàn phím che phải lớn hơn mức này mới tính là bàn phím (thanh địa chỉ co giãn thì không). */
const KEYBOARD_MIN_PX = 80;
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/**
 * Giữ tấm lại thêm một nhịp để nó trượt xuống rồi mới gỡ khỏi trang.
 * Trả về giá trị còn phải vẽ và cờ đang đóng: `const [shown, closing] = useLingering(open ? key : null)`.
 */
export const useLingering = <T,>(value: T | null): [T | null, boolean] => {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (value !== null) { setShown(value); return undefined; }
    const timer = window.setTimeout(() => setShown(null), prefersReducedMotion() ? 0 : EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return [value ?? shown, value === null];
};

/** Bàn phím ảo che bao nhiêu thì nhấc tấm lên bấy nhiêu, rồi đưa ô đang gõ vào chỗ nhìn thấy. */
const useKeyboardLift = (layerRef: RefObject<HTMLDivElement>, bodyRef: RefObject<HTMLDivElement>) => useEffect(() => {
  const layer = layerRef.current;
  const viewport = window.visualViewport;
  if (!layer) return undefined;
  let frame = 0;
  const reveal = () => {
    const body = bodyRef.current;
    const focused = document.activeElement;
    if (!body || !(focused instanceof HTMLElement) || !body.contains(focused) || !focused.matches("input, textarea, select")) return;
    const field = (focused.closest(".st-field") ?? focused).getBoundingClientRect();
    const box = body.getBoundingClientRect();
    body.scrollTop += getFocusedFieldScrollDelta(field.top, field.bottom, box.top, box.bottom, 16);
  };
  const update = () => {
    // iPhone không co trang lại mà đẩy cả khung nhìn xuống (offsetTop): phần che chia thành hai đầu, tấm phải nằm gọn ở giữa.
    const covered = viewport && Math.abs(viewport.scale - 1) < 0.05 ? window.innerHeight - viewport.height : 0;
    const above = viewport && covered > KEYBOARD_MIN_PX ? Math.max(0, Math.round(viewport.offsetTop)) : 0;
    layer.style.setProperty("--sheet-top", `${above}px`);
    layer.style.setProperty("--sheet-keyboard", covered > KEYBOARD_MIN_PX ? `${Math.max(0, Math.round(covered - above))}px` : "0px");
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(reveal); });
  };
  viewport?.addEventListener("resize", update);
  viewport?.addEventListener("scroll", update);
  layer.addEventListener("focusin", update);
  return () => {
    window.cancelAnimationFrame(frame);
    viewport?.removeEventListener("resize", update);
    viewport?.removeEventListener("scroll", update);
    layer.removeEventListener("focusin", update);
  };
}, [bodyRef, layerRef]);

export interface BottomSheetProps {
  title: ReactNode;
  /** Một câu giải thích ngắn dưới tiêu đề. */
  hint?: ReactNode;
  /** Phần đứng yên dưới tiêu đề: ô tìm, ô nhập mã. */
  head?: ReactNode;
  /** Hàng nút đứng yên ở đáy. */
  foot?: ReactNode;
  children?: ReactNode;
  id?: string;
  className?: string;
  /** Cao cố định, dùng cho danh sách có ô tìm để tấm không co giãn theo số kết quả. */
  tall?: boolean;
  /** Đang trượt xuống để đóng (xem `useLingering`). */
  closing?: boolean;
  /** Đang gửi dữ liệu: chạm nền, kéo tay nắm, nút Back và phím Esc đều chưa đóng. */
  locked?: boolean;
  onClose: () => void;
  /** Có thì phần thân và hàng nút nằm trong một biểu mẫu. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  formRef?: Ref<HTMLFormElement>;
}

/**
 * Khung duy nhất cho mọi tấm chọn, biểu mẫu nhỏ và hộp hỏi lại: một kiểu đầu tấm, một cách đóng (nút X, chạm
 * nền, kéo xuống, nút Back của máy, phím Esc), thân cuộn, hàng nút luôn nhìn thấy, bàn phím không che ô nhập.
 */
export const BottomSheet = ({ title, hint, head, foot, children, id, className, tall, closing = false, locked = false, onClose, onSubmit, formRef }: BottomSheetProps) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const openedAt = useRef(0);
  const { closeSnackbar } = useSnackbar();
  const ignoreEarlyTap = (event: MouseEvent) => {
    if (performance.now() - openedAt.current >= TAP_GUARD_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const close = () => {
    if (locked) return false;
    if (!closing) onClose();
    return true;
  };
  useBackLayer(!closing, close);
  const drag = useSheetDrag(close);
  useKeyboardLift(layerRef, bodyRef);

  // Mở thì đưa con trỏ vào tấm, đóng thì trả về đúng nút vừa bấm.
  useEffect(() => {
    const opener = document.activeElement;
    const panel = panelRef.current;
    openedAt.current = performance.now();
    // Thông báo của trang bên dưới không đè lên tấm vừa mở.
    closeSnackbar();
    panel?.focus({ preventScroll: true });
    return () => {
      const current = document.activeElement;
      if (opener instanceof HTMLElement && opener.isConnected && (!current || current === document.body || panel?.contains(current))) opener.focus({ preventScroll: true });
    };
  }, []);
  const keepFocusInside = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const stops = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((item) => item.offsetParent !== null);
    const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
    if (!edge || (document.activeElement !== edge && document.activeElement !== panelRef.current)) return;
    event.preventDefault();
    (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
  };

  const inner = <>
    {children ? <div className="hn-sheet__body" ref={bodyRef}>{children}</div> : null}
    {foot ? <footer className="hn-sheet__foot">{foot}</footer> : null}
  </>;
  return <SheetPortal><div className={`hn-sheet${className ? ` ${className}` : ""}${closing ? " is-closing" : ""}`} role="presentation" ref={layerRef} onClickCapture={ignoreEarlyTap} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div id={id} className={`hn-sheet__panel${tall ? " hn-sheet__panel--tall" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={panelRef} onKeyDown={keepFocusInside}>
      <header className="hn-sheet__head" {...drag}>
        <h2 id={titleId}>{typeof title === "string" ? keepWords(title) : title}</h2>
        <button type="button" className="hn-sheet__close" aria-label="Đóng" disabled={locked} onClick={close}><UiIcon name="x" size={20} strokeWidth={2.2} /></button>
        {hint ? <p>{hint}</p> : null}
      </header>
      {head ? <div className="hn-sheet__top">{head}</div> : null}
      {onSubmit ? <form ref={formRef} className="hn-sheet__form" onSubmit={onSubmit} noValidate aria-labelledby={titleId}>{inner}</form> : inner}
    </div>
  </div></SheetPortal>;
};
