import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getHeroSlides, getStageHeadline, getVisibleHomeJobs, HOME_JOBS } from "@/catalogue/home-stage";
import { getKeySpecs } from "@/catalogue/key-specs";
import { isCutoutImage, MACHINE_IMAGES, resolvePackagedAsset } from "@/catalogue/machine-images";
import type { CategoryDto, ProductCardDto, ProductDetailDto } from "@/types/public-api";

const category = (code: string) => ({ code, name: code }) as unknown as CategoryDto;
const product = (code: string) => ({ category: { code } }) as unknown as ProductCardDto;
const groups = (...items: Array<[string, string, string?]>) =>
  [{ items: items.map(([label, value, unit], index) => ({ code: `S${index}`, label, value, unit: unit ?? null })) }] as unknown as ProductDetailDto["spec_groups"];

describe("Sân khấu tối", () => {
  it("chỉ hiện việc có danh mục thật", () => {
    expect(getVisibleHomeJobs([category("PT_SAW"), category("PT_IMPACT"), category("KHAC")]).map((job) => job.label)).toEqual(["Siết bu\u00a0lông", "Cưa, cắt"]);
    expect(getVisibleHomeJobs([])).toEqual([]);
  });

  it("câu mở đầu theo nhóm sản phẩm, nhóm lạ dùng câu chung", () => {
    expect(getStageHeadline(product("PT_SAW"))).toEqual(["Đường cắt thẳng,", "việc xong nhanh."]);
    expect(getStageHeadline(product("KHAC"))).toEqual(["Đúng dụng cụ,", "tốt công việc."]);
  });

  it("banner không lặp câu mở đầu: mỗi loại việc một máy trước, máy trùng loại hiện tên", () => {
    const machine = (name: string, code: string) => ({ name, category: { code }, primary_code: null, model: null }) as unknown as ProductCardDto;
    const slides = getHeroSlides([machine("Máy khoan pin", "PT_DRILL_DRIVER"), machine("Máy khoan búa", "PT_DRILL_DRIVER"), machine("Máy vặn vít pin", "PT_DRILL_DRIVER"), machine("Máy cưa đĩa", "PT_SAW")], 4);
    expect(slides.map((slide) => slide.headline.join(" ").replace(/\u00a0/gu, " "))).toEqual(["Bắt vít gọn trong một tay.", "Khoan bê tông, chắc từng mũi.", "Đường cắt thẳng, việc xong nhanh.", "Máy vặn vít pin"]);
  });

  it("mọi ảnh máy khai báo đều có tệp", () => {
    for (const code of Object.keys(MACHINE_IMAGES)) expect(existsSync(`public/machines/${code}.webp`), code).toBe(true);
    for (const job of HOME_JOBS) expect(MACHINE_IMAGES[job.image]).toBeTruthy();
  });

  it("trong Zalo, ảnh đóng gói tính theo vị trí tệp mã chứ không theo địa chỉ trang", () => {
    expect(resolvePackagedAsset("./machines/DCPL2045.webp", "https://h5.zadn.vn/zapps/1/72/assets/index.abc.module.js"))
      .toBe("https://h5.zadn.vn/zapps/1/72/machines/DCPL2045.webp");
    expect(resolvePackagedAsset("data:image/webp;base64,AAAA", "about:srcdoc")).toBe("data:image/webp;base64,AAAA");
    expect(resolvePackagedAsset("/machines/DCPL2045.webp", "http://localhost/src/a.ts")).toBe("/machines/DCPL2045.webp");
  });

  it("chỉ ảnh đóng gói cùng app được đặt thẳng lên nền tối", () => {
    expect(isCutoutImage("./machines/DCPL2045.webp")).toBe(true);
    expect(isCutoutImage("/machines/DCPL2045.webp")).toBe(true);
    expect(isCutoutImage("https://cdn.example.com/a.jpg")).toBe(false);
    expect(isCutoutImage("//cdn.example.com/a.jpg")).toBe(false);
    expect(isCutoutImage(null)).toBe(false);
  });

  it("thông số nổi bật: tối đa ba giá trị ngắn có số, ít hơn hai thì bỏ", () => {
    expect(getKeySpecs(groups(["Nguồn", "20V MAX"], ["Loại", "Không chổi than"], ["Lực", "45", "N.m"], ["Công suất", "270W"], ["Nặng", "1 kg"])).map((spec) => spec.value)).toEqual(["20V MAX", "45 N.m", "270W"]);
    expect(getKeySpecs(groups(["Nguồn", "20V MAX"]))).toEqual([]);
  });
});
