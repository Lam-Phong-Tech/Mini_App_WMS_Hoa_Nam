import { RefObject, useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/motion/reduced-motion";
import { smoothScrollTo } from "@/motion/smooth-scroll";

interface DetailTab { key: string; label: string; selector: string }

const OVERVIEW: DetailTab = { key: "overview", label: "Tổng quan", selector: ".detail-template__layout" };
const INFO: DetailTab = { key: "info", label: "Thông tin", selector: ".detail-template__information-grid > .pd-section" };
const SPECS: DetailTab = { key: "specs", label: "Thông số", selector: ".pd-section--specs" };
/** Máy tính bảng: hai thẻ nằm cạnh nhau, tới một thẻ là tới cả hai. */
const INFO_AND_SPECS: DetailTab = { ...INFO, label: "Thông tin và thông số" };
const RELATED: DetailTab = { key: "related", label: "Liên quan", selector: ".pd-section--related" };

/** Một mục coi là đang xem khi mép trên của nó lên tới chừng này dưới đầu trang. */
const OFFSET_PX = 112;
/** Trang còn cách đáy chừng này thì coi như đã xem tới mục cuối. */
const PAGE_END_PX = 4;

/**
 * Thanh tab dính của trang chi tiết: hiện khi đã cuộn qua ảnh, gạch chân theo mục đang xem, bấm thì cuộn
 * mượt tới mục đó. Mục vừa bấm sáng ngay và giữ nguyên tới khi khách tự cuộn: mục ở cuối trang không bao
 * giờ lên được tới sát thanh tab.
 */
export const DetailTabs = ({ hostRef, resetKey }: { hostRef: RefObject<HTMLElement>; resetKey: string }) => {
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState(OVERVIEW.key);
  const [tabs, setTabs] = useState<DetailTab[]>([]);
  const [top, setTop] = useState(56);
  const navRef = useRef<HTMLElement>(null);
  const chosen = useRef<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const page = host?.closest<HTMLElement>(".hn-page");
    if (!host || !page) return undefined;
    const find = (tab: DetailTab) => host.querySelector<HTMLElement>(tab.selector);
    const findSections = () => {
      const info = host.querySelector<HTMLElement>(".detail-template__information-grid > .pd-section");
      const specs = find(SPECS);
      const sideBySide = Boolean(info && specs && Math.abs(info.offsetTop - specs.offsetTop) < 8);
      return [OVERVIEW, ...(sideBySide ? [INFO_AND_SPECS] : [INFO, SPECS]), RELATED].filter((tab) => find(tab));
    };
    let sections = findSections();
    const update = () => {
      const header = page.querySelector<HTMLElement>(".app-bar");
      const edge = header ? header.getBoundingClientRect().bottom : 56;
      setTop(Math.round(edge));
      // Máy bảng: khung ảnh đứng yên ngay dưới đầu trang nên hàng tab chờ khách xem hết phần đầu rồi mới hiện.
      setShown(sections.includes(INFO_AND_SPECS) ? find(OVERVIEW)!.getBoundingClientRect().bottom < edge + OFFSET_PX : page.scrollTop > 320);
      if (chosen.current && sections.some((tab) => tab.key === chosen.current)) { setActive(chosen.current); return; }
      // Mục đang xem: mục cuối cùng có mép trên đã lên tới dưới thanh tab; chạm đáy trang thì là mục cuối.
      const atEnd = page.scrollTop + page.clientHeight >= page.scrollHeight - PAGE_END_PX;
      const passed = sections.filter((tab) => find(tab)!.getBoundingClientRect().top - edge <= OFFSET_PX - 40);
      const current = (atEnd ? sections : passed)[(atEnd ? sections : passed).length - 1] ?? OVERVIEW;
      setActive(current.key);
    };
    const measure = () => {
      sections = findSections();
      setTabs((before) => before.map((tab) => tab.label).join() === sections.map((tab) => tab.label).join() ? before : sections);
      update();
    };
    const release = () => { chosen.current = null; };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(host);
    page.addEventListener("scroll", update, { passive: true });
    page.addEventListener("touchmove", release, { passive: true });
    page.addEventListener("wheel", release, { passive: true });
    return () => {
      observer?.disconnect();
      page.removeEventListener("scroll", update);
      page.removeEventListener("touchmove", release);
      page.removeEventListener("wheel", release);
    };
  }, [hostRef, resetKey]);

  // Chữ phóng to thì hàng tab dài hơn màn hình: đưa tab đang sáng vào giữa.
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>("[aria-current]");
    if (!nav || !current || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollTo({ left: current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [active, tabs]);

  const jump = (tab: DetailTab) => {
    const host = hostRef.current;
    const page = host?.closest<HTMLElement>(".hn-page");
    const node = host?.querySelector<HTMLElement>(tab.selector);
    if (!page || !node) return;
    chosen.current = tab.key;
    setActive(tab.key);
    // Dừng đúng mép dưới của hàng tab đo được: không hở một vệt của mục phía trên.
    const cover = top + (navRef.current?.offsetHeight ?? 0);
    smoothScrollTo(Math.max(0, node.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - cover), page);
  };

  if (tabs.length < 2) return null;
  return <nav ref={navRef} className={`detail-tabs${shown ? " is-shown" : ""}`} style={{ top }} aria-label="Các mục của trang" aria-hidden={!shown}>
    {tabs.map((tab) => <button key={tab.key} type="button" tabIndex={shown ? 0 : -1}
      aria-current={active === tab.key ? "true" : undefined} onClick={() => jump(tab)}>
      {tab.label}{active === tab.key ? <span className="detail-tabs__line" aria-hidden="true" /> : null}
    </button>)}
  </nav>;
};
