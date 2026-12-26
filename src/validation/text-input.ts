/**
 * Luật nhập liệu dùng chung cho mọi ô khách gõ được, và cho mọi giá trị đi vào từ ngoài
 * (dán, bàn phím gợi ý, tên Zalo, bộ nhớ máy, đường dẫn, mã quét).
 *
 * Ba lớp: (1) lúc gõ, bỏ ký tự ẩn và chặn độ dài; (2) lúc gửi, làm sạch rồi so với biểu thức
 * chính quy theo kiểu "chỉ cho phép" (allowlist); (3) máy chủ kiểm lại y hệt, vì kẻ xấu gọi thẳng
 * API sẽ không đi qua app. Mọi biểu thức ở đây chạy tuyến tính (không lồng lặp) nên không bị ReDoS.
 */

export const INPUT_LIMITS = {
  fullName: 60,
  phone: 20,
  ward: 60,
  street: 200,
  /** Địa chỉ gõ một dòng khi không tải được danh mục tỉnh, phường. */
  freeAddress: 300,
  note: 500,
  cancelNote: 300,
  voucher: 20,
  orderCode: 32,
  search: 80,
} as const;

/** Câu gợi ý trong mọi ô tìm sản phẩm. */
export const SEARCH_PLACEHOLDER = "Tìm máy hoặc model";
/** Mọi ô tìm: iPhone không tự đổi model, tên hãng, tên phường thành một từ khác khi bấm Tìm. */
export const SEARCH_FIELD_PROPS = { autoComplete: "off", autoCorrect: "off", autoCapitalize: "none", spellCheck: false } as const;

/** Số mẫu trong ô nhập và trong câu báo lỗi là một, khách khỏi phân vân giữa hai cách viết. */
export const PHONE_EXAMPLE = "Ví dụ 0912\u00a0345\u00a0678";
export const PHONE_ERROR = "Số điện thoại gồm 10 chữ số, ví\u00a0dụ 0912\u00a0345\u00a0678.";

/** "+84901234567" → "0901 234 567": cách người Việt đọc số di động. Số khác giữ nguyên. */
export const formatLocalPhone = (phone: string): string => {
  const digits = phone.replace(/^\+?84(?=\d{9}$)/, "0");
  return /^0\d{9}$/.test(digits) ? digits.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1\u00a0$2\u00a0$3") : phone;
};

/** Tên cửa hàng và địa chỉ trong dữ liệu xuống dòng ở dấu phẩy, không bẻ đôi "Hoa Nam", "Thành phố" hay "Hồ Chí Minh". */
export const keepNames = (text: string): string => text.replace(/Hoa Nam|Thành phố|Hồ Chí Minh/g, (name) => name.replace(/ /g, "\u00a0"));

/** Tiêu đề xuống dòng giữa hai từ, không bẻ đôi một từ ghép: "Gửi yêu cầu / tư vấn" chứ không "Gửi yêu / cầu tư vấn". */
export const keepWords = (text: string): string => text.replace(/yêu cầu|tư vấn|sản phẩm|báo giá|đơn hàng|đặt hàng|đặt trước|nhận hàng|điện thoại|thông tin|hệ thống|giảm giá|thông số|danh mục/giu, (word) => word.replace(" ", "\u00a0"));

/** Ký tự điều khiển, ký tự rộng 0 và ký tự đảo chiều chữ: không nhìn thấy nhưng giả mạo hoặc phá bố cục. */
const HIDDEN = "\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u00AD\\u061C\\u180E\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\uFEFF\\uFFF9-\\uFFFB";
const HIDDEN_CHARACTER = new RegExp(`[${HIDDEN}]`);
const HIDDEN_CHARACTERS = new RegExp(`[${HIDDEN}]`, "g");
/** Chồng nhiều dấu lên một chữ ("Zalgo") làm chữ tràn sang dòng khác; tiếng Việt cần tối đa hai dấu. */
const STACKED_MARKS = /(\p{M}{2})\p{M}+/gu;

/** Dùng trong `onChange`: chỉ đụng tới giá trị khi thật sự có ký tự ẩn hoặc quá dài, để không cắt ngang bộ gõ tiếng Việt. */
export const limitTyping = (value: string, max: number): string => {
  const visible = HIDDEN_CHARACTER.test(value) ? value.replace(HIDDEN_CHARACTERS, "") : value;
  if (visible.length <= max) return visible;
  // Không cắt đôi một emoji (cặp surrogate).
  const cut = visible.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

/** Một dòng: chuẩn hóa Unicode, bỏ ký tự ẩn, gộp khoảng trắng. */
export const cleanLine = (value: string | null | undefined): string => (value ?? "")
  .normalize("NFC").replace(HIDDEN_CHARACTERS, "").replace(STACKED_MARKS, "$1").replace(/\s+/g, " ").trim();

/** Nhiều dòng: giữ xuống dòng, nhưng không quá một dòng trống liền nhau. */
export const cleanParagraph = (value: string | null | undefined): string => (value ?? "")
  .normalize("NFC").replace(/\r\n?/g, "\n").replace(HIDDEN_CHARACTERS, "").replace(STACKED_MARKS, "$1")
  .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Họ tên: chỉ chữ (mọi ngôn ngữ), số và dấu cách; không nhận ký tự đặc biệt nào. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ]*$/u;
const NAME_SYMBOLS = /[^\p{L}\p{M}\p{N}\s]+/gu;
/** Ký hiệu nằm giữa hai chữ ("Trần-Lê") đổi thành dấu cách để không dính chữ. */
const NAME_JOINERS = /([\p{L}\p{M}\p{N}])[^\p{L}\p{M}\p{N}\s'’]+(?=[\p{L}\p{N}])/gu;
const ADDRESS = /^[\p{L}\p{N}(][\p{L}\p{M}\p{N} .,'’"&()/+:;#–_-]*$/u;
const TWO_LETTERS = /\p{L}[^\p{L}]*\p{L}/u;
const MARKUP = /[<>]/;

export const getNameError = (value: string): string | null => {
  const name = cleanLine(value);
  if (!name) return "Vui lòng nhập họ và tên.";
  if (name.length > INPUT_LIMITS.fullName) return `Họ và tên tối đa ${INPUT_LIMITS.fullName} ký tự.`;
  if (!NAME.test(name)) return "Họ và tên chỉ gồm chữ và số.";
  return TWO_LETTERS.test(name) ? null : "Họ và tên cần ít nhất 2 chữ cái.";
};

export const getAddressError = (value: string, min: number, max: number): string | null => {
  const address = cleanLine(value);
  if (address.length < min) return `Địa chỉ cần ít nhất ${min} ký tự.`;
  if (address.length > max) return `Địa chỉ tối đa ${max} ký tự.`;
  return ADDRESS.test(address) ? null : "Địa chỉ chỉ gồm chữ, số và các dấu . , / - ( ) : #";
};

export const getNoteError = (value: string, max: number = INPUT_LIMITS.note): string | null => {
  const note = cleanParagraph(value);
  if (note.length > max) return `Ghi chú tối đa ${max.toLocaleString("vi-VN")} ký tự.`;
  return MARKUP.test(note) ? "Ghi chú không dùng ký tự < và >." : null;
};

/** Ô họ tên: bỏ ký tự đặc biệt và emoji ngay khi gõ hoặc dán. */
export const typeName = (value: string): string => limitTyping(
  limitTyping(value, Number.MAX_SAFE_INTEGER).replace(NAME_JOINERS, "$1 ").replace(NAME_SYMBOLS, "").replace(/^\s+/, ""), INPUT_LIMITS.fullName);

/** Tên lấy từ Zalo hay có emoji: bỏ phần không hợp lệ để khách không phải sửa tay. */
export const toAllowedName = (value: string | null | undefined): string | null => {
  const name = cleanLine(typeName(cleanLine(value))).replace(/^\p{M}+/u, "").trim();
  return name && getNameError(name) === null ? name : null;
};

/** Chỉ giữ ký tự có thể nằm trong số điện thoại; chữ số toàn chiều rộng (bàn phím Nhật, Trung) đổi về 0–9. */
export const typePhone = (value: string): string => limitTyping(value.normalize("NFKC").replace(/[^\d+\s.()-]/g, ""), INPUT_LIMITS.phone);

/** Bộ gõ tiếng Việt có thể biến chữ thành "Ô", "Đ": đưa về chữ không dấu thay vì làm mất chữ. */
const toAscii = (value: string): string => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");

export const typeVoucher = (value: string): string => toAscii(value).toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, INPUT_LIMITS.voucher);

const ORDER_CODE = /^[A-Z0-9][A-Z0-9-]{3,31}$/;
export const typeOrderCode = (value: string): string => toAscii(value.replace(/[\u2010-\u2015\u2212]/g, "-")).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, INPUT_LIMITS.orderCode);
export const isOrderCode = (value: string): boolean => ORDER_CODE.test(value);
/** Khách chép mã hay bỏ gạch hoặc bỏ cả "PV": "PV000123", "000123" đều là PV-000123. */
export const normalizeOrderCode = (value: string): string => {
  const code = typeOrderCode(value);
  const digits = /^(?:PV-*)?(\d{4,})$/.exec(code)?.[1];
  return digits ? `PV-${digits}` : code;
};

/** Số lượng: chỉ chữ số ("1e3", "-5", "1.000" không lọt), dư một chữ số để còn báo "tối đa 9.999". */
export const typeQuantity = (value: string): string => value.normalize("NFKC").replace(/\D/g, "").slice(0, 5);

/** Một đoạn trong đường dẫn API (slug, mã): không cho lùi thư mục, không ký tự phá URL. */
export const isSafePathSegment = (value: string): boolean =>
  value.length > 0 && value.length <= 200 && !/^\.+$/.test(value) && !/[\\/<>"'`\s]/.test(value) && !HIDDEN_CHARACTER.test(value);

export const toSearchTerm = (value: string | null | undefined): string => limitTyping(cleanLine(value), INPUT_LIMITS.search).trim();
