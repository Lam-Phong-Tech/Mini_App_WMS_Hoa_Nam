import type { HelpQuestion } from "@/catalogue/help-questions";
import { UiIcon } from "@/components/ui-icon";

/** Câu hỏi mở ngay tại chỗ. Cùng `name` nên mở câu này thì câu kia tự gấp lại, trang không dài ra mãi. */
export const FaqList = ({ questions }: { questions: readonly HelpQuestion[] }) =>
  <section className="faq-list" aria-label="Câu hỏi thường gặp">
    {questions.map(([title, text]) => <details key={title} {...{ name: "hn-faq" }}>
      <summary><span>{title}</span><UiIcon name="chevronDown" size={20} /></summary>
      <p>{text}</p>
    </details>)}
  </section>;
