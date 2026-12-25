import { Spinner } from "zmp-ui";

import { SafeSystemState } from "@/state/system-state";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { getOfflineHotline, toTelHref } from "@/services/contact-config";
import { useRetryFeedback } from "@/hooks/use-retry-feedback";
import { useAppContext } from "@/state/app-context";

interface SystemStatePanelProps {
  state: SafeSystemState;
  onRetry?: () => void;
}

const STATE_ICONS: Record<Exclude<SafeSystemState["kind"], "loading">, UiIconName> = {
  empty: "info",
  "no-network": "wifiOff",
  "api-error": "alert",
  "rate-limited": "clock",
  maintenance: "construction",
  unavailable: "packageX",
  "update-required": "alert",
};

export const SystemStatePanel = ({ state, onRetry }: SystemStatePanelProps) => {
  const { config } = useAppContext();
  const { busy, failed, retry } = useRetryFeedback(onRetry);
  const hotlineHref = state.kind === "no-network" ? toTelHref(getOfflineHotline(config).tel) : null;
  const canRetry = Boolean(onRetry) && !["maintenance", "update-required", "unavailable"].includes(state.kind);

  return <section className={`system-state system-state--${state.kind}${state.kind === "loading" ? "" : " hn-empty"}`} aria-live="polite">
    {state.kind === "loading" ? <Spinner /> : <span className="system-state__icon hn-empty__icon"><UiIcon name={STATE_ICONS[state.kind]} size={28} /></span>}
    <h2>{state.title}</h2>
    <p>{state.message}</p>
    {state.retryAfterSeconds ? (
      <p className="system-state__hint">Có thể thử lại sau khoảng {state.retryAfterSeconds} giây.</p>
    ) : failed ? <p className="system-state__hint">{state.kind === "no-network" ? "Vẫn chưa có mạng." : "Vẫn chưa tải được."}</p> : null}
    {canRetry || (state.kind === "no-network" && hotlineHref) ? <div className="system-state__actions">
      {canRetry ? <button type="button" className="order-button" aria-busy={busy} disabled={busy} onClick={retry}>
        <UiIcon name="refreshCw" size={18} />{busy ? "Đang thử lại…" : "Thử lại"}
      </button> : null}
      {state.kind === "no-network" && hotlineHref ? <a className="system-state__hotline order-button order-button--secondary" href={hotlineHref}><UiIcon name="phone" size={18} />Gọi hotline</a> : null}
    </div> : null}
  </section>;
};
