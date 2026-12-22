import { m } from "framer-motion";
import { RefObject, useEffect, useState } from "react";

import { smoothScrollTo } from "@/motion/smooth-scroll";

const TABS = [
  { key: "overview", label: "Tổng quan", selector: ".detail-template__layout" },
  { key: "info", label: "Thông tin", selector: ".detail-template__information-grid" },
  { key: "specs", label: "Thông số", selector: ".detail-template__specifications" },
  { key: "related", label: "Liên quan", selector: ".detail-template__related" },
] as const;

/** Khoảng trừ cho đầu trang + thanh tab khi cuộn tới một mục. */
const OFFSET_PX = 112;

/**
 * Thanh tab dính của trang chi tiết: hiện khi đã cuộn qua ảnh, gạch chân
 * trượt theo mục đang xem, bấm thì cuộn mượt tới mục đó.
 */
export const DetailTabs = ({ hostRef, resetKey }: { hostRef: RefObject<HTMLElement>; resetKey: string }) => {
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState<string>("overview");
  const [keys, setKeys] = useState<string[]>([]);
  const [top, setTop] = useState(56);

  useEffect(() => {
    const host = hostRef.current;
    const page = host?.closest<HTMLElement>(".hn-page");
    if (!host || !page) return undefined;
    const sections = TABS.map((tab) => ({ key: tab.key, node: host.querySelector<HTMLElement>(tab.selector) })).filter((item) => item.node);
    setKeys(sections.map((item) => item.key));
    const update = () => {
      const header = page.querySelector<HTMLElement>(".hn-header");
      const edge = header ? header.getBoundingClientRect().bottom : 56;
      setTop(Math.round(edge));
      setShown(page.scrollTop > 320);
      // Mục đang xem: mục cuối cùng có mép trên đã lên tới dưới thanh tab.
      let current = sections[0]?.key ?? "overview";
      sections.forEach((item) => { if (item.node && item.node.getBoundingClientRect().top - edge <= OFFSET_PX - 40) current = item.key; });
      setActive(current);
    };
    update();
    page.addEventListener("scroll", update, { passive: true });
    return () => page.removeEventListener("scroll", update);
  }, [hostRef, resetKey]);

  const jump = (key: string) => {
    const host = hostRef.current;
    const page = host?.closest<HTMLElement>(".hn-page");
    const node = host?.querySelector<HTMLElement>(TABS.find((tab) => tab.key === key)?.selector ?? "");
    if (!page || !node) return;
    smoothScrollTo(Math.max(0, node.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - OFFSET_PX), page);
  };

  if (keys.length < 2) return null;
  return <nav className={`detail-tabs${shown ? " is-shown" : ""}`} style={{ top }} aria-label="Các mục của trang" aria-hidden={!shown}>
    {TABS.filter((tab) => keys.includes(tab.key)).map((tab) => <button key={tab.key} type="button" tabIndex={shown ? 0 : -1}
      aria-current={active === tab.key ? "true" : undefined} onClick={() => jump(tab.key)}>
      {tab.label}{active === tab.key ? <m.span className="detail-tabs__line" layoutId="detail-tabs-line" aria-hidden="true" /> : null}
    </button>)}
  </nav>;
};
