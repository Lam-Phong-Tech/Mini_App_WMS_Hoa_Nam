import { ScanButton } from "@/components/scan-button";
import { UiIcon } from "@/components/ui-icon";
import { useOpenSearch } from "@/motion/nav";
import { SEARCH_PLACEHOLDER } from "@/validation/text-input";

/** Ô tìm ở Trang chủ và Danh mục: chạm vào là sang màn Tìm kiếm với con trỏ đặt sẵn trong ô. */
export const HomeSearch = () => {
  const openSearch = useOpenSearch();
  return <div className="home-finder">
    <button type="button" className="home-finder__field" onClick={openSearch}><UiIcon name="search" size={20} /><span>{SEARCH_PLACEHOLDER}</span></button>
    <ScanButton className="home-finder__scan" />
  </div>;
};
