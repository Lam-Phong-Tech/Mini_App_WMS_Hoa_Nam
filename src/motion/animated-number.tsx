import { animate } from "framer-motion";
import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "./gsap";

/**
 * Số chạy mượt khi giá trị đổi (kiểu "number flow" của SmoothUI, dựng bằng
 * Framer Motion). Lần hiển thị đầu in ngay giá trị thật.
 */
export const AnimatedNumber = ({ value, format }: { value: number; format: (value: number) => string }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const previous = useRef(value);

  useEffect(() => {
    const element = ref.current;
    const from = previous.current;
    previous.current = value;
    if (!element || from === value) return undefined;
    if (prefersReducedMotion()) {
      element.textContent = format(value);
      return undefined;
    }
    element.classList.add("is-counting");
    const controls = animate(from, value, {
      duration: 0.65,
      ease: [0.22, 0.8, 0.24, 1],
      onUpdate: (latest) => { element.textContent = format(Math.round(latest)); },
      onComplete: () => element.classList.remove("is-counting"),
    });
    return () => controls.stop();
  }, [format, value]);

  return <span ref={ref} className="animated-number">{format(value)}</span>;
};
