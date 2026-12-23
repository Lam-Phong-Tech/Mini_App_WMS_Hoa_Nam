import { FulfillmentMethodCode } from "@/types/public-api";
import { cleanLine, toAllowedName } from "@/validation/text-input";

/**
 * Recipient details the customer chose to keep on this device ("Lưu thông
 * tin cho lần đặt sau"). Opt-in only, removable at any time, never sent
 * anywhere except in the customer's own next order.
 */
export interface SavedRecipient {
  full_name: string;
  phone: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id: string;
  address: string;
  province_code: string;
  province_name: string;
  ward_name: string;
}

export const SAVED_RECIPIENT_STORAGE_KEY = "hn-checkout-recipient-v1";

const FIELDS: [keyof SavedRecipient, number][] = [
  ["full_name", 100], ["phone", 20], ["pickup_point_id", 100], ["address", 300],
  ["province_code", 20], ["province_name", 100], ["ward_name", 100],
];

export const toSavedRecipient = (value: SavedRecipient): SavedRecipient => ({
  full_name: value.full_name.trim(),
  phone: value.phone.trim(),
  fulfillment_method: value.fulfillment_method,
  pickup_point_id: value.pickup_point_id,
  address: value.address.trim(),
  province_code: value.province_code,
  province_name: value.province_name,
  ward_name: value.ward_name.trim(),
});

export const serializeSavedRecipient = (value: SavedRecipient): string =>
  JSON.stringify({ version: 1, recipient: toSavedRecipient(value) });

export const parseSavedRecipient = (raw: string | null): SavedRecipient | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { version, recipient } = parsed as { version?: unknown; recipient?: unknown };
    if (version !== 1 || typeof recipient !== "object" || recipient === null) return null;
    const record = recipient as Record<string, unknown>;
    if (record.fulfillment_method !== "DELIVERY" && record.fulfillment_method !== "PICKUP") return null;
    const result = { fulfillment_method: record.fulfillment_method } as SavedRecipient;
    for (const [field, max] of FIELDS) {
      const text = record[field];
      if (typeof text !== "string" || text.length > max) return null;
      (result as unknown as Record<string, string>)[field] = cleanLine(text);
    }
    // Bản lưu từ phiên bản cũ có thể chứa tên không còn hợp lệ: làm sạch, không được thì coi như chưa lưu.
    result.full_name = toAllowedName(result.full_name) ?? "";
    return result.full_name && result.phone ? result : null;
  } catch {
    return null;
  }
};
