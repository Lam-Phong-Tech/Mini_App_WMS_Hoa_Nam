const tailwindcss = require("tailwindcss");

/**
 * Trên màn cảm ứng, kiểu `:hover` "dính" lại ở phần tử vừa chạm cho tới lần chạm kế tiếp
 * (nút trông như đang được chọn, thẻ sản phẩm kẹt nền xám). Mini app chạy trên điện thoại và
 * máy tính bảng, nên mọi luật `:hover` chỉ áp dụng cho thiết bị thật sự có con trỏ rê được.
 */
const hoverOnlyWithPointer = () => ({
  postcssPlugin: "hn-hover-only-with-pointer",
  Rule(rule, { AtRule }) {
    if (!rule.selector.includes(":hover")) return;
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type !== "atrule") continue;
      if (parent.name === "media" && /hover\s*:\s*hover/.test(parent.params)) return;
      if (/keyframes$/.test(parent.name)) return;
    }
    const hovering = rule.selectors.filter((selector) => selector.includes(":hover"));
    const rest = rule.selectors.filter((selector) => !selector.includes(":hover"));
    const media = new AtRule({ name: "media", params: "(hover: hover)" });
    media.append(rule.clone({ selectors: hovering }));
    rule.after(media);
    if (rest.length) rule.selectors = rest;
    else rule.remove();
  },
});
hoverOnlyWithPointer.postcss = true;

module.exports = {
  plugins: [tailwindcss("./tailwind.config.js"), require("autoprefixer"), hoverOnlyWithPointer()],
};
