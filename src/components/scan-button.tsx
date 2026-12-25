import { useState } from "react";

import { getScanDestination } from "@/catalogue/scan-code";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useNavigate } from "@/motion/nav";
import { canUseZaloFeatures, scanZaloCode } from "@/services/zalo-features";

/** Nút quét mã trên hộp máy, nằm trong ô tìm. Ngoài Zalo không có camera nên ẩn hẳn. */
export const ScanButton = ({ className }: { className?: string }) => {
  const navigate = useNavigate();
  const { openSnackbar } = useAppSnackbar();
  const [scanning, setScanning] = useState(false);
  if (!canUseZaloFeatures()) return null;
  const tell = (text: string) => openSnackbar({ text, type: "default", icon: false, duration: 4000 });
  const scan = async () => {
    if (scanning) return;
    setScanning(true);
    const result = await scanZaloCode();
    setScanning(false);
    if (result.kind === "failed") tell("Chưa mở được camera. Bạn gõ model in trên hộp máy vào ô tìm nhé.");
    if (result.kind !== "code") return;
    const destination = getScanDestination(result.content);
    if (destination) navigate(destination, { animate: false });
    else tell("Mã này không phải mã sản phẩm Hoa\u00a0Nam.");
  };
  return <button type="button" className={className} aria-label="Quét mã trên hộp máy" aria-busy={scanning} onClick={() => void scan()}>
    <UiIcon name="scan" size={22} />
  </button>;
};
