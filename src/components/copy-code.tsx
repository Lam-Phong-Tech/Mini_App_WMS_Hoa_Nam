import { useEffect, useRef, useState } from "react";

import { UiIcon } from "@/components/ui-icon";
import { copyText } from "@/services/share";

type CopyState = "idle" | "done" | "failed";

/** Mã đơn, mã yêu cầu kèm nút chép (`short`: phần hiện trên màn hình khi mã đầy đủ quá dài). Không chép được thì nói thật để khách tự ghi lại. */
export const CopyCode = ({ label, code, short = code }: { label: string; code: string; short?: string }) => {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    setState(await copyText(code) ? "done" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2500);
  };
  return <span className="copy-code">
    <span><small>{label}</small><b>{short}</b></span>
    <button type="button" onClick={() => void copy()} aria-label={`Sao chép ${label.toLocaleLowerCase("vi")}`}>
      <UiIcon name={state === "done" ? "check" : "copy"} size={18} /><span role="status">{state === "done" ? "Đã chép" : state === "failed" ? "Chưa chép được" : "Sao chép"}</span>
    </button>
  </span>;
};
