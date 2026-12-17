import { describe, expect, it } from "vitest";

import { parseSavedRecipient, SavedRecipient, serializeSavedRecipient } from "./saved-recipient";

const recipient: SavedRecipient = {
  full_name: " Nguyễn Văn An ", phone: "0901234567", fulfillment_method: "DELIVERY", pickup_point_id: "",
  address: "12 Lê Lợi", province_code: "79", province_name: "Thành phố Hồ Chí Minh", ward_name: "Phường Bến Thành",
};

describe("saved recipient (opt-in)", () => {
  it("round-trips trimmed values", () => {
    expect(parseSavedRecipient(serializeSavedRecipient(recipient))).toEqual({ ...recipient, full_name: "Nguyễn Văn An" });
  });

  it("rejects damaged or incomplete data instead of pre-filling junk", () => {
    expect(parseSavedRecipient(JSON.stringify({ version: 1, recipient: { ...recipient, fulfillment_method: "SHIP" } }))).toBeNull();
    expect(parseSavedRecipient(JSON.stringify({ version: 1, recipient: { ...recipient, phone: "" } }))).toBeNull();
    expect(parseSavedRecipient(JSON.stringify({ version: 1, recipient: { ...recipient, address: "x".repeat(301) } }))).toBeNull();
    expect(parseSavedRecipient(JSON.stringify({ version: 2, recipient }))).toBeNull();
    expect(parseSavedRecipient("nope")).toBeNull();
  });
});
