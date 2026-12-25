import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { INPUT_LIMITS, typeVoucher } from "@/validation/text-input";
import { keepUnits } from "@/catalogue/catalogue-utils";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { UiIcon } from "@/components/ui-icon";
import { formatOrderMoney } from "@/order/cart-model";
import { buildVoucherOffers, getVoucherSaving, isShippingVoucher, isShortBadge, VoucherCheck, VoucherOffer } from "@/order/voucher-offers";
import { useAppContext } from "@/state/app-context";
import { FulfillmentMethodCode, isApiSuccess, PromotionDto, VoucherQuoteDto } from "@/types/public-api";

/* Voucher (P11) ------------------------------------------------------------ */

type VoucherItems = { product_id: string; quantity: number }[];

export type VoucherState =
  | { phase: "idle" }
  | { phase: "checking"; code: string }
  | { phase: "applied"; quote: VoucherQuoteDto }
  /** `failed`: chưa hỏi được máy chủ. `shipping`: mã chỉ miễn phí giao hàng (xem `isShippingVoucher`). */
  | { phase: "error"; code: string; message: string; failed?: boolean; shipping?: boolean };

const VOUCHER_MESSAGES: Record<string, string> = {
  VOUCHER_INVALID: "Mã giảm giá không đúng hoặc đã hết hạn.",
  VOUCHER_NOT_APPLICABLE: "Mã chưa áp dụng được cho đơn này.",
  VALIDATION_FAILED: "Mã giảm giá không hợp lệ.",
};
const CHECK_FAILED = "Chưa kiểm tra được mã. Vui lòng thử lại.";
const MIN_CODE_LENGTH = 3;

const useVoucherCheck = () => {
  const { api } = useAppContext();
  return useCallback(async (code: string, items: VoucherItems, method: FulfillmentMethodCode): Promise<VoucherCheck> => {
    try {
      const response = await api.quoteVoucher({ code, items, fulfillment_method: method });
      if (isApiSuccess(response)) return { quote: response.data };
      const reason = response.errors?.code?.[0] ?? VOUCHER_MESSAGES[response.error_code ?? ""];
      return reason ? { reason: keepUnits(reason) } : { reason: CHECK_FAILED, failed: true };
    } catch { return { reason: CHECK_FAILED, failed: true }; }
  }, [api]);
};

/** Re-prices the voucher whenever the code, the items or the method change. */
export const useVoucher = (code: string, items: VoucherItems, method: FulfillmentMethodCode) => {
  const check = useVoucherCheck();
  const [state, setState] = useState<VoucherState>({ phase: "idle" });
  const [nonce, setNonce] = useState(0);
  const known = useRef<VoucherQuoteDto | null>(null);
  const itemsKey = JSON.stringify(items);
  useEffect(() => {
    if (!code || itemsKey === "[]") { setState({ phase: "idle" }); return undefined; }
    let active = true;
    // Đổi số lượng: giữ số cũ tới khi có kết quả mới, tránh tổng tiền nhảy lên rồi nhảy xuống.
    setState((current) => current.phase === "applied" && current.quote.code === code ? current : { phase: "checking", code });
    void check(code, JSON.parse(itemsKey) as VoucherItems, method).then((result) => {
      if (!active) return;
      if ("quote" in result) { known.current = result.quote; setState({ phase: "applied", quote: result.quote }); return; }
      setState({ phase: "error", code, message: result.reason, failed: result.failed, shipping: !result.failed && isShippingVoucher(known.current?.code === code ? known.current : null, result.reason) });
    });
    return () => { active = false; };
  }, [check, code, itemsKey, method, nonce]);
  const recheck = useCallback(() => setNonce((value) => value + 1), []);
  return { state, recheck };
};

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).replace("-", "/");

const Ticket = ({ offer, best, selected, onToggle }: { offer: VoucherOffer; best: boolean; selected: boolean; onToggle?: () => void }) => {
  const saving = offer.quote ? getVoucherSaving(offer.quote) : 0;
  const note = offer.quote ? `${offer.code}${offer.ends_at ? `, đến\u00a0${formatDay(offer.ends_at)}` : ""}` : offer.reason;
  const body = <>
    <span className={`voucher-ticket__value${isShortBadge(offer.badge) ? " is-short" : ""}`} aria-hidden="true">{offer.badge}</span>
    <span className="voucher-ticket__copy"><b>{offer.quote ? offer.quote.discount ? `Giảm ${formatOrderMoney(saving)}` : `Miễn ${formatOrderMoney(saving)} phí giao` : offer.title}</b>{best ? <em>Lợi nhất</em> : null}<small>{note}</small></span>
  </>;
  return <li>{onToggle
    ? <button type="button" role="radio" aria-checked={selected} className={`voucher-ticket${selected ? " is-selected" : ""}`} onClick={onToggle}>{body}<span className="voucher-ticket__radio" aria-hidden="true">{selected ? <UiIcon name="check" size={16} strokeWidth={3} /> : null}</span></button>
    : <div className="voucher-ticket is-blocked">{body}</div>}</li>;
};

/** Tấm "Mã giảm giá": mỗi mã được hỏi giá thật (P11) với đúng giỏ hàng, nên biết mã nào lợi nhất và vì sao mã kia chưa dùng được. */
const VoucherSheet = ({ code, items, method, closing, onClose, onApply }: {
  code: string; items: VoucherItems; method: FulfillmentMethodCode; closing: boolean; onClose: () => void; onApply: (code: string) => void;
}) => {
  const { api } = useAppContext();
  const check = useVoucherCheck();
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(2);
  const [board, setBoard] = useState<{ promotions: PromotionDto[]; checks: Map<string, VoucherCheck>; loaded: boolean } | null>(null);
  const [selected, setSelected] = useState(code);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState<{ pending: boolean; error: string | null }>({ pending: false, error: null });
  useEffect(() => {
    let active = true;
    setBoard(null);
    void (async () => {
      const response = await api.getPromotions().catch(() => null);
      const loaded = response !== null && isApiSuccess(response);
      const running = loaded ? response.data.filter((item) => item.voucher_code) : [];
      const codes = Array.from(new Set([...running.map((item) => item.voucher_code as string), ...(code ? [code] : [])]));
      if (!active) return;
      setWaiting(codes.length);
      const results = await Promise.all(codes.map(async (item) => [item, await check(item, items, method)] as const));
      if (!active) return;
      setBoard({ promotions: running, checks: new Map(results), loaded });
      setSelected((current) => results.some(([item, result]) => item === current && "quote" in result) ? current : "");
    })();
    return () => { active = false; };
    // Tấm mở đè lên màn hình: giỏ và mã không đổi trong lúc đang mở.
  }, [api, attempt, check]);
  const { usable, blocked, failed } = buildVoucherOffers(board?.promotions ?? [], board?.checks ?? new Map());
  const unknown = board !== null && (failed || !board.loaded);
  const chosen = usable.find((offer) => offer.code === selected)?.quote ?? null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim().toUpperCase();
    if (!value || typed.pending) return;
    if (value.length < MIN_CODE_LENGTH) { setTyped({ pending: false, error: `Mã có từ ${MIN_CODE_LENGTH} đến ${INPUT_LIMITS.voucher} chữ hoặc số.` }); return; }
    setTyped({ pending: true, error: null });
    const result = await check(value, items, method);
    // Bấm "Áp dụng" là dùng luôn mã vừa gõ, không bắt bấm thêm một nút nữa.
    if ("quote" in result) { onApply(value); onClose(); return; }
    setTyped({ pending: false, error: result.reason });
  };
  return <BottomSheet className="voucher-sheet" title="Mã giảm giá" closing={closing} onClose={onClose}
    head={<>
      <form className="voucher-sheet__form" onSubmit={(event) => void submit(event)}>
        <input aria-label="Nhập mã giảm giá" placeholder="Nhập mã" maxLength={INPUT_LIMITS.voucher} autoCorrect="off" spellCheck={false} autoCapitalize="characters" autoComplete="off" enterKeyHint="done" value={text}
          aria-invalid={Boolean(typed.error)} aria-describedby={typed.error ? "voucher-sheet-error" : undefined}
          onChange={(event) => { setText(typeVoucher(event.target.value)); setTyped({ pending: false, error: null }); }} />
        <button type="submit" disabled={!text.trim() || typed.pending}>{typed.pending ? "Đang kiểm tra…" : "Áp dụng"}</button>
      </form>
      {typed.error ? <p id="voucher-sheet-error" className="order-field-error" role="alert">{typed.error}</p> : null}
    </>}
    foot={<button type="button" className="order-button voucher-sheet__apply" disabled={!chosen && !code} onClick={() => { onApply(chosen?.code ?? ""); onClose(); }}>
      {chosen ? `Dùng mã, giảm ${formatOrderMoney(getVoucherSaving(chosen))}` : code && board ? "Không dùng mã" : "Chọn mã để dùng"}
    </button>}>
    <div className="voucher-sheet__list" aria-busy={!board}>
      {!board ? <div className="wait wait--tickets" role="status" aria-label="Đang xem mã nào dùng được"><i />{Array.from({ length: waiting }, (_, index) => <b key={index} />)}</div> : null}
      {board && !unknown && !usable.length && !blocked.length ? <p className="order-muted-note">Hiện chưa có mã giảm giá nào. Có mã riêng thì nhập ở ô trên.</p> : null}
      {usable.length ? <><h3 id="voucher-usable">Dùng được cho đơn này</h3>
        <ul role="radiogroup" aria-labelledby="voucher-usable">{usable.map((offer, index) => <Ticket key={offer.code} offer={offer} best={index === 0 && usable.length > 1} selected={selected === offer.code} onToggle={() => setSelected(selected === offer.code ? "" : offer.code)} />)}</ul></> : null}
      {blocked.length ? <><h3>Chưa dùng được</h3>
        <ul>{blocked.map((offer) => <Ticket key={offer.code} offer={offer} best={false} selected={false} />)}</ul></> : null}
      {unknown ? <div className="voucher-sheet__retry" role="alert"><p className="order-muted-note">{usable.length || blocked.length ? "Còn mã chưa kiểm tra được." : "Chưa kiểm tra được mã giảm giá."}</p><button type="button" className="stage-link" onClick={() => setAttempt((value) => value + 1)}>Thử lại</button></div> : null}
    </div>
  </BottomSheet>;
};

/** Dòng "Mã giảm giá" ở giỏ và màn kiểm tra đơn; bấm mở tấm chọn mã. */
export const VoucherRow = ({ state, items, method, code, disabled, needless, onChange, onRetry }: {
  state: VoucherState; items: VoucherItems; method: FulfillmentMethodCode; code: string; disabled?: boolean;
  /** Mã đang chọn không cần dùng tới nữa: ghi câu này màu thường, không báo đỏ. */
  needless?: string | null;
  onChange: (code: string) => void; onRetry: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const [shown, closing] = useLingering(open || null);
  const applied = state.phase === "applied" ? state.quote : null;
  return <div className="voucher-row-wrap">
    <button type="button" className={`voucher-row${applied ? " is-applied" : ""}`} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
      <UiIcon name="ticket" size={22} />
      <span className="voucher-row__copy">{applied
        ? <><b>{applied.code}</b><small>Giảm {formatOrderMoney(getVoucherSaving(applied))}</small></>
        : <b>Mã giảm giá</b>}</span>
      <span className="voucher-row__action">{applied ? "Đổi" : state.phase === "checking" ? "Đang kiểm tra…" : "Chọn"}</span>
    </button>
    {state.phase === "error" ? needless ? <p className="order-muted-note" role="status">{needless}</p> : <p className="order-field-error" role="alert">{state.failed
      ? <>Chưa kiểm tra được mã {state.code}. <button type="button" className="stage-link" onClick={onRetry}>Thử lại</button> hoặc </>
      : <>Chưa dùng được mã {state.code}. {state.message} </>}<button type="button" className="stage-link" onClick={() => onChange("")}>{state.failed ? "bỏ mã" : "Bỏ mã"}</button></p> : null}
    {shown ? <VoucherSheet code={code} items={items} method={method} closing={closing} onClose={() => setOpen(false)} onApply={onChange} /> : null}
  </div>;
};
