import { SafeSystemState } from "@/state/system-state";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { formatRetryWait } from "@/services/api-client";
import { getOfflineHotline, toTelHref } from "@/services/contact-config";
import { useRetryFeedback } from "@/hooks/use-retry-feedback";
import { useNavigate } from "@/motion/nav";
import { useAppContext } from "@/state/app-context";

interface SystemStatePanelProps {
  state: SafeSystemState;
  /** Trả về Promise của lần tải lại thì nút giữ "Đang tải…" tới khi có kết quả thật. */
  onRetry?: () => unknown;
}

const STATE_ICONS: Record<SafeSystemState["kind"], UiIconName> = {
  empty: "info",
  "no-network": "wifiOff",
  "api-error": "alert",
  "rate-limited": "clock",
  maintenance: "construction",
  unavailable: "packageX",
  "update-required": "alert",
};

/** Lời báo có nhắc gọi hotline thì phải có nút gọi ngay bên dưới. */
const CALLABLE: ReadonlyArray<SafeSystemState["kind"]> = ["no-network", "maintenance", "unavailable"];

/** Thử lại vẫn hỏng: thay ngay câu báo tại chỗ. Thêm một dòng nữa thì các nút bên dưới trôi khỏi ngón tay. */
const STILL_FAILING: Partial<Record<SafeSystemState["kind"], string>> = {
  "no-network": "Vẫn chưa có mạng. Vui lòng thử lại.",
  "api-error": "Vẫn chưa tải được. Vui lòng thử lại sau ít phút.",
};

/** Tấm báo lỗi dùng chung: luôn có ít nhất một việc khách làm được ngay (thử lại, gọi, xem sản phẩm khác). */
export const SystemStatePanel = ({ state, onRetry }: SystemStatePanelProps) => {
  const { config } = useAppContext();
  const navigate = useNavigate();
  const { busy, failed, retry } = useRetryFeedback(onRetry);
  const gone = state.kind === "unavailable";
  const hotlineHref = CALLABLE.includes(state.kind) ? toTelHref(getOfflineHotline(config).tel) : null;
  const canRetry = Boolean(onRetry) && !gone && state.kind !== "update-required";

  return <section className={`system-state system-state--${state.kind} hn-empty`} aria-live="polite">
    <span className="system-state__icon hn-empty__icon"><UiIcon name={STATE_ICONS[state.kind]} size={28} /></span>
    <h2>{state.title}</h2>
    <p>{(failed && STILL_FAILING[state.kind]) || state.message}</p>
    {state.retryAfterSeconds ? <p className="system-state__hint">Có thể thử lại sau khoảng {formatRetryWait(state.retryAfterSeconds)}.</p> : null}
    {canRetry || gone || hotlineHref ? <div className="system-state__actions">
      {gone ? <button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm khác</button> : null}
      {canRetry ? <button type="button" className="order-button" aria-busy={busy} disabled={busy} onClick={retry}>
        <UiIcon name="refreshCw" size={18} />{busy ? "Đang tải…" : "Thử lại"}
      </button> : null}
      {hotlineHref ? <a className="system-state__hotline order-button order-button--secondary" href={hotlineHref}><UiIcon name="phone" size={18} />Gọi hotline</a> : null}
    </div> : null}
  </section>;
};
