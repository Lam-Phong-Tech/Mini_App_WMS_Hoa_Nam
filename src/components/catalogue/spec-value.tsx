/** "45 N.m" → số lớn "45" và đơn vị nhỏ "N.m"; giá trị không theo dạng đó thì giữ nguyên. */
export const splitSpecValue = (value: string): [string, string] => {
  const match = value.match(/^([Øø]?[\d.,/–-]*\d)\s*([^\d\s].*)$/);
  return match ? [match[1], match[2]] : [value, ""];
};

const UNITS = "mAh|Ah|kW|W|V|mm|cm|m|kHz|Hz|N\\.?m|kg|g|A|J|bar|MPa|psi|inch";
const NUMBER_WITH_UNIT = new RegExp(`(^|[\\s(/x×–-])([Øø]?\\d[\\d.,]*)\\s*(${UNITS})(?![\\p{L}\\d])`, "gu");

const NUMBER_RANGE = /(^|[\s(])(\d[\d.,]*)\s*-\s*(\d[\d.,]*)(?=$|[\s)/])/g;

/** Dữ liệu lúc viết "20V", lúc viết "20 V", khoảng số lúc "6-15" lúc "6–15": cả app hiện một kiểu "20 V", "6–15 mm". */
export const formatSpecText = (value: string): string =>
  value.replace(NUMBER_WITH_UNIT, "$1$2 $3").replace(NUMBER_RANGE, "$1$2–$3");

/** Bảng so sánh nhiều cột: cho xuống dòng sau "/" và "-" để không bẻ giữa một con số hay một mã máy. */
export const breakable = (value: string): string => value.replace(/([/-])(?=\S)/g, "$1\u200b");

export const SpecValue = ({ value }: { value: string }) => {
  const [number, unit] = splitSpecValue(formatSpecText(value));
  return <>{number}{unit ? <small>{"\u00a0"}{unit}</small> : null}</>;
};
