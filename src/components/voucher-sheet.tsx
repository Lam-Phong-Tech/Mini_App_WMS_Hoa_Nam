import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { INPUT_LIMITS, typeVoucher } from "@/validation/text-input";
import { SheetPortal } from "@/components/sheet-portal";
import { UiIcon } from "@/components/ui-icon";
import { useSheetDrag } from "@/motion/sheet-drag";
import { formatOrderMoney } from "@/order/cart-model";
import { buildVoucherOffers, getVoucherSaving, VoucherCheck, VoucherOffer } from "@/order/voucher-offers";
import { useAppContext } from "@/state/app-context";
import { FulfillmentMethodCode, isApiSuccess, PromotionDto, VoucherQuoteDto } from "@/types/public-api";

/* Voucher (P11) ------------------------------------------------------------ */

type VoucherItems = { product_id: string; quantity: number }[];

export type VoucherState =
  | { phase: "idle" }
  | { phase: "checking"; code: string }
  | { phase: "applied"; quote: VoucherQuoteDto }
  | { phase: "error"; code: string; message: string };

const VOUCHER_MESSAGES: Record<string, string> = {
  VOUCHER_INVALID: "Mã giảm giá không đúng hoặc đã hết hạn.",
  VOUCHER_NOT_APPLICABLE: "Mã chưa áp dụng được cho đơn này.",
  VALIDATION_FAILED: "Mã giảm giá không hợp lệ.",
};
const CHECK_FAILED = "Chưa kiểm tra được mã. Vui lòng thử lại.";

const useVoucherCheck = () => {
  const { api } = useAppContext();
  return useCallback(async (code: string, items: VoucherItems, method: FulfillmentMethodCode): Promise<VoucherCheck> => {
    try {
      const response = await api.quoteVoucher({ code, items, fulfillment_method: method });
      return isApiSuccess(response) ? { quote: response.data }
        : { reason: response.errors?.code?.[0] ?? VOUCHER_MESSAGES[response.error_code ?? ""] ?? CHECK_FAILED };
    } catch { return { reason: CHECK_FAILED }; }
  }, [api]);
};

/** Re-prices the voucher whenever the code, the items or the method change. */
export const useVoucher = (code: string, items: VoucherItems, method: FulfillmentMethodCode) => {
  const check = useVoucherCheck();
  const [state, setState] = useState<VoucherState>({ phase: "idle" });
  const [nonce, setNonce] = useState(0);
  const itemsKey = JSON.stringify(items);
  useEffect(() => {
    if (!code || itemsKey === "[]") { setState({ phase: "idle" }); return undefined; }
    let active = true;
    // Đổi số lượng: giữ số cũ tới khi có kết quả mới, tránh tổng tiền nhảy lên rồi nhảy xuống.
    setState((current) => current.phase === "applied" && current.quote.code === code ? current : { phase: "checking", code });
    void check(code, JSON.parse(itemsKey) as VoucherItems, method).then((result) => {
      if (active) setState("quote" in result ? { phase: "applied", quote: result.quote } : { phase: "error", code, message: result.reason });
    });
    return () => { active = false; };
  }, [check, code, itemsKey, method, nonce]);
  const recheck = useCallback(() => setNonce((value) => value + 1), []);
  return { state, recheck };
};

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).replace("-", "/");

const Ticket = ({ offer, best, selected, onToggle }: { offer: VoucherOffer; best: boolean; selected: boolean; onToggle?: () => void }) => {
  const saving = offer.quote ? getVoucherSaving(offer.quote) : 0;
  const note = offer.quote
    ? [best ? "Lợi nhất" : null, offer.code, offer.ends_at ? `hết ${formatDay(offer.ends_at)}` : null].filter(Boolean).join(", ")
    : offer.reason;
  const body = <>
    <span className="voucher-ticket__value" aria-hidden="true">{offer.badge}</span>
    <span className="voucher-ticket__copy"><b>{offer.quote ? offer.quote.discount ? `Giảm ${formatOrderMoney(saving)}` : `Miễn ${formatOrderMoney(saving)} phí giao` : offer.title}</b><small>{note}</small></span>
  </>;
  return <li>{onToggle
    ? <button type="button" role="radio" aria-checked={selected} className={`voucher-ticket${selected ? " is-selected" : ""}`} onClick={onToggle}>{body}<span className="voucher-ticket__radio" aria-hidden="true">{selected ? <UiIcon name="check" size={16} strokeWidth={3} /> : null}</span></button>
    : <div className="voucher-ticket is-blocked">{body}</div>}</li>;
};

/** Tấm "Mã giảm giá": mỗi mã được hỏi giá thật (P11) với đúng giỏ hàng, nên biết mã nào lợi nhất và vì sao mã kia chưa dùng được. */
const VoucherSheet = ({ code, items, method, onClose, onApply }: {
  code: string; items: VoucherItems; method: FulfillmentMethodCode; onClose: () => void; onApply: (code: string) => void;
}) => {
  const { api } = useAppContext();
  const check = useVoucherCheck();
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [checks, setChecks] = useState<Map<string, VoucherCheck> | null>(null);
  const [selected, setSelected] = useState(code);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState<{ pending: boolean; error: string | null }>({ pending: false, error: null });
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useSheetDrag(onClose);
  useEffect(() => {
    let active = true;
    void (async () => {
      const response = await api.getPromotions().catch(() => null);
      const running = response && isApiSuccess(response) ? response.data.filter((item) => item.voucher_code) : [];
      const codes = Array.from(new Set([...running.map((item) => item.voucher_code as string), ...(code ? [code] : [])]));
      const results = await Promise.all(codes.map(async (item) => [item, await check(item, items, method)] as const));
      if (!active) return;
      setPromotions(running);
      setChecks(new Map(results));
      setSelected((current) => results.some(([item, result]) => item === current && "quote" in result) ? current : "");
    })();
    return () => { active = false; };
    // Tấm mở đè lên màn hình: giỏ và mã không đổi trong lúc đang mở.
  }, [api, check]);
  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { usable, blocked } = buildVoucherOffers(promotions, checks ?? new Map());
  const chosen = usable.find((offer) => offer.code === selected)?.quote ?? null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim().toUpperCase();
    if (!value || typed.pending) return;
    setTyped({ pending: true, error: null });
    const result = await check(value, items, method);
    if ("quote" in result) {
      setChecks((current) => new Map([...(current ?? []), [value, result]]));
      setSelected(value);
      setText("");
      setTyped({ pending: false, error: null });
    } else setTyped({ pending: false, error: `${value}: ${result.reason}` });
  };
  return <SheetPortal><div className="order-sheet voucher-sheet" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="order-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="voucher-sheet-title" tabIndex={-1} ref={panelRef}>
      <header className="stage-sheet-head order-sheet__grab" {...drag}>
        <h2 id="voucher-sheet-title">Mã giảm giá</h2>
        <button type="button" aria-label="Đóng" onClick={onClose}><UiIcon name="x" size={22} /></button>
      </header>
      <form className="voucher-sheet__form" onSubmit={(event) => void submit(event)}>
        <input aria-label="Nhập mã giảm giá" placeholder="Nhập mã khác" maxLength={INPUT_LIMITS.voucher} autoCorrect="off" spellCheck={false} autoCapitalize="characters" autoComplete="off" value={text}
          aria-invalid={Boolean(typed.error)} aria-describedby={typed.error ? "voucher-sheet-error" : undefined}
          onChange={(event) => { setText(typeVoucher(event.target.value)); setTyped({ pending: false, error: null }); }} />
        <button type="submit" disabled={!text.trim() || typed.pending}>{typed.pending ? "Đang kiểm tra…" : "Áp dụng"}</button>
      </form>
      {typed.error ? <p id="voucher-sheet-error" className="order-field-error" role="alert">{typed.error}</p> : null}
      <div className="voucher-sheet__list" aria-busy={!checks}>
        {!checks ? <p className="order-muted-note" role="status"><span className="hn-spinner" aria-hidden="true" /> Đang xem mã nào dùng được…</p> : null}
        {checks && !usable.length && !blocked.length ? <p className="order-muted-note">Hiện chưa có mã giảm giá nào. Có mã riêng thì nhập ở ô trên.</p> : null}
        {usable.length ? <><h3 id="voucher-usable">Dùng được cho đơn này</h3>
          <ul role="radiogroup" aria-labelledby="voucher-usable">{usable.map((offer, index) => <Ticket key={offer.code} offer={offer} best={index === 0 && usable.length > 1} selected={selected === offer.code} onToggle={() => setSelected(selected === offer.code ? "" : offer.code)} />)}</ul></> : null}
        {blocked.length ? <><h3>Chưa dùng được</h3>
          <ul>{blocked.map((offer) => <Ticket key={offer.code} offer={offer} best={false} selected={false} />)}</ul></> : null}
      </div>
      <button type="button" className="order-button voucher-sheet__apply" disabled={!checks} onClick={() => { onApply(chosen?.code ?? ""); onClose(); }}>
        {chosen ? `Dùng mã, giảm ${formatOrderMoney(getVoucherSaving(chosen))}` : code ? "Không dùng mã" : "Đóng"}
      </button>
    </div>
  </div></SheetPortal>;
};

/** Dòng "Mã giảm giá" ở giỏ và màn kiểm tra đơn; bấm mở tấm chọn mã. */
export const VoucherRow = ({ state, items, method, code, disabled, onChange }: {
  state: VoucherState; items: VoucherItems; method: FulfillmentMethodCode; code: string; disabled?: boolean; onChange: (code: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  const applied = state.phase === "applied" ? state.quote : null;
  return <div className="voucher-row-wrap">
    <button type="button" className={`voucher-row${applied ? " is-applied" : ""}`} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
      <UiIcon name="ticket" size={22} />
      <span className="voucher-row__copy">{applied
        ? <><b>{applied.code}</b><small>Giảm {formatOrderMoney(getVoucherSaving(applied))}</small></>
        : <b>Mã giảm giá</b>}</span>
      <span className="voucher-row__action">{applied ? "Đổi mã" : state.phase === "checking" ? "Đang kiểm tra…" : "Chọn mã"}</span>
    </button>
    {state.phase === "error" ? <p className="order-field-error" role="alert">{state.code}: {state.message} <button type="button" className="order-text-button" onClick={() => onChange("")}>Bỏ mã</button></p> : null}
    {open ? <VoucherSheet code={code} items={items} method={method} onClose={() => setOpen(false)} onApply={onChange} /> : null}
  </div>;
};
