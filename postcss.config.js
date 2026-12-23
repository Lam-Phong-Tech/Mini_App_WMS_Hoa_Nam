const fs = require("node:fs");
const path = require("node:path");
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
 * Chỉ đụng tới CSS của app trong src/css; lớp của zmp-ui giữ nguyên. Lớp ghép động như
 * `support-tile--${id}` được nhận theo phần đầu. Trong :not()/:is()/:has() thì không xét (giữ lại).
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
      prefixes = [...new Set([...code.matchAll(/([A-Za-z_][\w-]*-)\$\{/g)].map((match) => match[1]))];
    }
    return /^(zaui|zmp|swiper|lenis)/.test(name) || names.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
  };
  const withoutFunctions = (selector) => {
    let depth = 0;
    return [...selector].filter((char) => { if (char === "(") depth += 1; const keep = depth === 0; if (char === ")") depth -= 1; return keep; }).join("");
  };
  return {
    postcssPlugin: "hn-drop-unused-classes",
    OnceExit(root) {
      root.walkRules((rule) => {
        const file = rule.source?.input.file ?? "";
        if (!file.startsWith(path.join(SOURCE, "css")) || file.endsWith("tailwind.scss") || /keyframes$/.test(rule.parent.name ?? "")) return;
        const kept = rule.selectors.filter((selector) => (withoutFunctions(selector).match(/\.(-?[A-Za-z_][\w-]*)/g) ?? []).every((name) => isUsed(name.slice(1))));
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
