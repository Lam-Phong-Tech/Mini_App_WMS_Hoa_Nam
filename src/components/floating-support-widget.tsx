import { CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "zmp-ui";
import { useNavigate } from "@/motion/nav";

import { UiIcon } from "@/components/ui-icon";
import { useFloatingSupportPlacement } from "@/hooks/use-floating-support-placement";
import { useScrollTuck } from "@/hooks/use-scroll-tuck";
import { executeSupportAction } from "@/services/floating-support-actions";
import { getFloatingSupportActions, SupportAction, SupportActionId } from "@/services/floating-support-config";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";

const SupportActionIcon = ({ action }: { action: SupportActionId }) => {
  if (action === "zalo") return <span className="floating-support__zalo" aria-hidden="true">Zalo</span>;
  return <UiIcon name={action === "hotline" ? "phone" : "send"} size={26} strokeWidth={2} />;
};

const SupportTooltip = ({ action, failure, onLeave }: { action: SupportAction; failure: string | null; onLeave: () => void }) => (
  <div className="floating-support__tooltip" id="floating-support-tooltip" role="tooltip" onPointerLeave={onLeave}>
    <strong>{action.title}</strong>
    <span>{failure ?? action.subtitle}</span>
  </div>
);

const MainFab = ({ open, busy, onToggle }: { open: boolean; busy: boolean; onToggle: () => void }) => (
  <button type="button" className={`floating-support__main${open ? " is-open" : ""}`} aria-label={open ? "Đóng hỗ trợ" : "Mở hỗ trợ"} aria-expanded={open} aria-busy={busy} aria-controls="floating-support-actions" onClick={onToggle}>
    <UiIcon name={busy ? "loaderCircle" : "headset"} className={busy ? "floating-support__spinner" : "floating-support__headset"} size={32} strokeWidth={2} />
  </button>
);

const SupportActionList = ({ actions, open, active, setActive, activate, busy }: {
  actions: SupportAction[]; open: boolean; active: SupportActionId | null; setActive: (id: SupportActionId | null) => void;
  activate: (action: SupportAction) => void; busy: boolean;
}) => <div className="floating-support__actions" id="floating-support-actions" aria-hidden={!open}>
  {actions.map((action, index) => <button key={action.id} type="button" className={`floating-support__action floating-support__action--${action.id}${active === action.id ? " is-active" : ""}`} style={{ "--support-index": index } as CSSProperties} tabIndex={open ? 0 : -1} aria-label={action.label} aria-disabled={!action.target || busy} aria-describedby={active === action.id ? "floating-support-tooltip" : undefined} onFocus={() => setActive(action.id)} onBlur={() => setActive(null)} onPointerEnter={() => setActive(action.id)} onPointerLeave={() => setActive(null)} onClick={() => activate(action)}>
    <SupportActionIcon action={action.id} />
  </button>)}
</div>;

/** Khi bật đặt hàng, tab "Hỗ trợ" ở thanh dưới thay cho nút nổi (xem ORDER_BOTTOM_NAVIGATION). */
export const FloatingSupportWidget = () => (useOrderCart() !== null ? null : <FloatingSupportButton />);

const FloatingSupportButton = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { config } = useAppContext();
  const actions = useMemo(() => getFloatingSupportActions(config, false), [config]);
  const [open, setOpen] = useState(false);
  const [activeAction, setActiveAction] = useState<SupportActionId | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const widgetRef = useRef<HTMLDivElement>(null);
  const { bottom, blocked } = useFloatingSupportPlacement(location.pathname + location.search);
  const scrollTucked = useScrollTuck(location.pathname + location.search);
  // An open menu stays visible even if the page scrolls underneath it.
  const tucked = scrollTucked && !open;
  useLayoutEffect(() => { setOpen(false); setActiveAction(null); setFailure(null); }, [location.pathname, location.search, blocked]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!widgetRef.current?.contains(event.target as Node)) { setOpen(false); setActiveAction(null); } };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); setActiveAction(null); widgetRef.current?.querySelector<HTMLButtonElement>(".floating-support__main")?.focus(); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
  }, [open]);

  const activate = async (action: SupportAction) => {
    setActiveAction(action.id);
    setFailure(null);
    if (!action.target || busy) return;
    setBusy(true);
    try { await executeSupportAction(action.target, (route) => navigate(route, { animate: false })); }
    catch { setFailure("Không mở được kênh hỗ trợ. Vui lòng thử lại."); }
    finally { setBusy(false); }
  };
  const active = actions.find((action) => action.id === activeAction);
  return createPortal(
    <div ref={widgetRef} className={`hn-theme floating-support${open ? " is-open" : ""}${blocked ? " is-blocked" : ""}${tucked ? " is-tucked" : ""}`} style={{ "--support-bottom": `${bottom}px`, "--support-count": actions.length } as CSSProperties} aria-label="Hỗ trợ Hoa Nam" hidden={blocked}>
      <SupportActionList actions={actions} open={open} active={activeAction} setActive={setActiveAction} activate={(action) => void activate(action)} busy={busy} />
      {open && active ? <div className="floating-support__tooltip-anchor" style={{ "--support-index": actions.indexOf(active) } as CSSProperties}><SupportTooltip action={active} failure={failure} onLeave={() => setActiveAction(null)} /></div> : null}
      <MainFab open={open} busy={busy} onToggle={() => { setOpen((current) => !current); setActiveAction(null); setFailure(null); }} />
    </div>, document.body,
  );
};
