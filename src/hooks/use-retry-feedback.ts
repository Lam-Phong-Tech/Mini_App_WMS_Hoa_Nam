import { useEffect, useState } from "react";

/** Bấm "Thử lại" luôn thấy app đang làm việc, kể cả khi máy vẫn mất mạng và lỗi trả về tức thì. */
const RETRY_SHOWN_MS = 900;

/** Trạng thái của nút "Thử lại": đang thử, rồi báo "vẫn chưa được" nếu tấm lỗi còn đó. */
export const useRetryFeedback = (run?: () => void) => {
  const [phase, setPhase] = useState<"idle" | "busy" | "failed">("idle");
  useEffect(() => {
    if (phase !== "busy") return undefined;
    const timer = window.setTimeout(() => setPhase("failed"), RETRY_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);
  return { busy: phase === "busy", failed: phase === "failed", retry: () => { setPhase("busy"); run?.(); } };
};
