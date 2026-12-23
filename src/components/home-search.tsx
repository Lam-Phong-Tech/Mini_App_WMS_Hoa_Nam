import { useState } from "react";

import { getScanDestination } from "@/catalogue/scan-code";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useNavigate } from "@/motion/nav";
import { canUseZaloFeatures, scanZaloCode } from "@/services/zalo-features";

/** Ô tìm ngay dưới banner. Trong Zalo có thêm nút quét mã trên hộp máy; ngoài Zalo không có camera nên ẩn nút. */
export const HomeSearch = () => {
  const navigate = useNavigate();
  const { openSnackbar } = useAppSnackbar();
  const [scanning, setScanning] = useState(false);
  const scan = async () => {
    if (scanning) return;
    setScanning(true);
    const content = await scanZaloCode();
    setScanning(false);
    if (!content) return;
    const destination = getScanDestination(content);
    if (destination) navigate(destination, { animate: false });
    else openSnackbar({ text: "Mã này không phải mã sản phẩm Hoa Nam.", type: "default", icon: false, duration: 3500 });
  };
  return <div className="home-finder">
    <button type="button" className="home-finder__field" onClick={() => navigate("/search", { animate: false })}>
      <UiIcon name="search" size={20} /><span>Tìm máy hoặc model</span>
    </button>
    {canUseZaloFeatures() ? <button type="button" className="home-finder__scan" aria-label="Quét mã trên hộp máy" aria-busy={scanning} onClick={() => void scan()}>
      <UiIcon name="scan" size={23} />
    </button> : null}
  </div>;
};
