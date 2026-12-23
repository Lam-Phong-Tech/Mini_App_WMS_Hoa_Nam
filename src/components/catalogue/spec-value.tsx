/** "45 N.m" → số lớn "45" và đơn vị nhỏ "N.m"; giá trị không theo dạng đó thì giữ nguyên. */
export const splitSpecValue = (value: string): [string, string] => {
  const match = value.match(/^([Øø]?[\d.,/–-]*\d)\s*([^\d\s].*)$/);
  return match ? [match[1], match[2]] : [value, ""];
};

export const SpecValue = ({ value }: { value: string }) => {
  const [number, unit] = splitSpecValue(value);
  return <>{number}{unit ? <small>{" "}{unit}</small> : null}</>;
};
