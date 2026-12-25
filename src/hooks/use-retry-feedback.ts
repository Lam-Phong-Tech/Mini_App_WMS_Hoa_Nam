import { useCallback, useEffect, useRef, useState } from "react";

/** Bấm "Thử lại" luôn thấy app đang làm việc, kể cả khi máy vẫn mất mạng và lỗi trả về tức thì. */
const RETRY_SHOWN_MS = 900;

/** Xong khi việc thử lại có kết quả thật, nhưng không sớm hơn `RETRY_SHOWN_MS`. Mạng chậm thì vẫn "đang tải", không vội báo hỏng. */
export const runRetry = async (run?: () => unknown, shownMs = RETRY_SHOWN_MS): Promise<void> => {
  const shown = new Promise<void>((resolve) => { setTimeout(resolve, shownMs); });
  await Promise.all([shown, Promise.resolve().then(() => run?.()).catch(() => undefined)]);
};

/** Trạng thái của nút "Thử lại": đang thử, rồi báo "vẫn chưa được" nếu tấm lỗi còn đó. `run` trả về Promise của lần tải. */
export const useRetryFeedback = (run?: () => unknown) => {
  const [phase, setPhase] = useState<"idle" | "busy" | "failed">("idle");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const latest = useRef(run);
  latest.current = run;
  const retry = useCallback(() => {
    setPhase("busy");
    void runRetry(latest.current).then(() => { if (mounted.current) setPhase("failed"); });
  }, []);
  return { busy: phase === "busy", failed: phase === "failed", retry };
};
