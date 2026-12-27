import { describe, expect, it } from "vitest";

import { getStableHeight } from "./stable-viewport";

describe("stable viewport height", () => {
  it("ignores the keyboard but follows rotation and real growth", () => {
    expect(getStableHeight(null, 384, 785)).toBe(785);
    expect(getStableHeight({ width: 384, height: 785 }, 384, 470)).toBe(785);
    expect(getStableHeight({ width: 384, height: 700 }, 384, 785)).toBe(785);
    expect(getStableHeight({ width: 384, height: 785 }, 785, 384)).toBe(384);
  });
});
