/*
 * Phóng chữ như WebView Android (cỡ chữ hệ thống): mọi chữ to lên `factor` lần, khung px giữ nguyên và đơn vị
 * `em` của khung CŨNG giữ nguyên (đo trên ảnh chụp máy thật bản thử 81: khung `2.1em` không nở theo chữ).
 * Hàm này chạy trong trang (truyền qua initScript), không dùng gì ở ngoài.
 */
"use strict";

const textZoom = (factor) => {
  const EM = /(?<![\w.#-])([-+]?(?:\d*\.)?\d+)em\b/g;
  const seen = new WeakSet();
  const still = (value) => value.replace(EM, `calc($1em / ${factor})`);
  const enlarge = (style) => {
    const size = style.fontSize;
    // Giữ em trước, khi cỡ chữ còn nguyên văn; cỡ chữ và khoảng cách chữ đi theo chữ nên không đụng tới.
    if (/\dem\b/.test(style.cssText)) {
      for (const [, name, value, important] of [...style.cssText.matchAll(/([-\w]+)\s*:\s*([^;]*?)(\s*!important)?\s*(?:;|$)/g)]) {
        if (/^(font|font-size|letter-spacing)$/.test(name) || !/\dem\b/.test(value)) continue;
        style.setProperty(name, still(value), important ? "important" : "");
      }
    }
    if (!size || /^(inherit|unset|initial|0(px)?)$/.test(size) || /^[\d.]+(em|%)$/.test(size)) return;
    style.setProperty("font-size", `calc((${size}) * ${factor})`, style.getPropertyPriority("font-size"));
  };
  const walk = (owner) => {
    for (let index = 0; index < owner.cssRules.length; index += 1) {
      let rule = owner.cssRules[index];
      if (seen.has(rule)) continue;
      if (/^@container[^{]*\dem\b/.test(rule.cssText)) {
        const [head] = rule.cssText.split("{", 1);
        const text = still(head) + rule.cssText.slice(head.length);
        owner.deleteRule(index);
        owner.insertRule(text, index);
        rule = owner.cssRules[index];
      }
      if (rule.cssRules?.length) walk(rule);
      if (rule.style) enlarge(rule.style);
      seen.add(rule);
    }
  };
  const run = () => {
    for (const sheet of document.styleSheets) { try { walk(sheet); } catch { /* kiểu dáng ngoài */ } }
    for (const element of document.querySelectorAll("[style*='font']")) {
      if (!seen.has(element)) { seen.add(element); enlarge(element.style); }
    }
  };
  document.addEventListener("DOMContentLoaded", () => {
    run();
    new MutationObserver(run).observe(document, { childList: true, subtree: true });
  });
  setInterval(run, 100);
};

module.exports = { textZoom };
