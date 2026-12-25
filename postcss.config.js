const fs = require("node:fs");
const path = require("node:path");
const { list } = require("postcss");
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

/**
 * Bản phát hành: bỏ các luật nhắm vào lớp không còn xuất hiện trong mã nguồn (giao diện cũ đã thay).
 * Chỉ đụng tới CSS của app trong src/css; lớp do thư viện sinh lúc chạy (zmp-ui, Swiper, biểu tượng lucide) giữ nguyên. Lớp ghép động như
 * `support-tile--${id}` hay `is-${state}` được nhận theo phần đầu; phần đầu không có "--" (id của ô nhập như `order-${field}`)
 * không tính là lớp, nếu không thì mọi luật cũ tên "order-…" đều lọt vào bản phát hành.
 * :is()/:where()/:has() chỉ bỏ khi mọi lựa chọn bên trong đều là lớp đã mất; :not() thì không xét (giữ lại).
 */
const SOURCE = path.join(__dirname, "src");
const readSources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).map((entry) => {
  const file = path.join(dir, entry.name);
  if (entry.isDirectory()) return readSources(file);
  return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? fs.readFileSync(file, "utf8") : "";
}).join("\n");
const dropUnusedClasses = () => {
  let names = null;
  let prefixes = [];
  const isUsed = (name) => {
    if (!names) {
      const code = readSources(SOURCE) + fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
      names = new Set(code.match(/[A-Za-z_][\w-]*/g));
      prefixes = [...new Set([...code.matchAll(/([A-Za-z_][\w-]*-)\$\{/g)].map((match) => match[1]))].filter((prefix) => prefix.includes("--") || prefix === "is-");
    }
    return /^(zaui|zmp|swiper|lenis|lucide)/.test(name) || names.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
  };
  const neverMatches = (selector) => {
    let plain = "";
    for (let index = 0; index < selector.length; index += 1) {
      if (selector[index] !== "(") { plain += selector[index]; continue; }
      const start = index;
      for (let depth = 0; index < selector.length; index += 1) {
        if (selector[index] === "(") depth += 1;
        else if (selector[index] === ")") { depth -= 1; if (!depth) break; }
      }
      if (/:(is|where|has)$/.test(plain) && list.comma(selector.slice(start + 1, index)).every(neverMatches)) return true;
    }
    return (plain.match(/\.(-?[A-Za-z_][\w-]*)/g) ?? []).some((name) => !isUsed(name.slice(1)));
  };
  return {
    postcssPlugin: "hn-drop-unused-classes",
    OnceExit(root) {
      root.walkRules((rule) => {
        // Trên Windows, Vite đưa đường dẫn dấu "/" còn path.join trả dấu "\": so bằng path.relative để cả hai kiểu đều nhận ra tệp trong src/css.
        const file = rule.source?.input.file ?? "";
        const inside = file ? path.relative(path.join(SOURCE, "css"), file) : "..";
        if (inside.startsWith("..") || path.isAbsolute(inside) || file.endsWith("tailwind.scss") || /keyframes$/.test(rule.parent.name ?? "")) return;
        const kept = rule.selectors.filter((selector) => !neverMatches(selector));
        if (!kept.length) rule.remove();
        else if (kept.length < rule.selectors.length) rule.selectors = kept;
      });
    },
  };
};
dropUnusedClasses.postcss = true;

module.exports = {
  plugins: [tailwindcss("./tailwind.config.js"), require("autoprefixer"), hoverOnlyWithPointer(), ...(process.env.NODE_ENV === "production" ? [dropUnusedClasses()] : [])],
};
