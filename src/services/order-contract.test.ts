import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { isApiEnvelope } from "@/services/api-client";
import {
  mapBackendFulfillmentOptions,
  mapBackendOrderAccepted,
  mapBackendProduct,
  mapBackendProductDetail,
} from "@/services/backend-public-mappers";
import { classifyOrderFailure, estimateOrderTotals, ORDER_IDEMPOTENCY_KEY } from "@/services/order-service";
import { ApiFailure } from "@/types/public-api";

/**
 * The JSON files in docs/orders/examples are the contract handed to the
 * backend team. Every example must be accepted by the app exactly as the
 * running Mini App would accept it, so the docs cannot drift from the code.
 */
const dir = new URL("../../docs/orders/examples/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));

describe("PV order contract examples", () => {
  it("every response example is a valid public envelope", () => {
    const responses = readdirSync(dir).filter((name) => /^p[12]-.*\.\d{3}.*\.json$/.test(name));
    expect(responses.length).toBeGreaterThanOrEqual(10);
    responses.forEach((name) => {
      const envelope = read(name);
      delete envelope._http_headers; // HTTP headers documented beside the body
      expect(isApiEnvelope(envelope), name).toBe(true);
    });
  });

  it("P1 example maps to usable checkout options", () => {
    const options = mapBackendFulfillmentOptions(read("p1-fulfillment-options.200.json").data);
    expect(options).not.toBeNull();
    expect(options?.methods.every((method) => method.enabled)).toBe(true);
  });

  it("P2 request uses a valid Idempotency-Key and the created/replay examples map", () => {
    const request = read("p2-order.request.json");
    expect(request.headers["Idempotency-Key"]).toMatch(ORDER_IDEMPOTENCY_KEY);
    const created = mapBackendOrderAccepted(read("p2-order.201-created.json").data);
    const replay = read("p2-order.200-replay.json");
    expect(created).not.toBeNull();
    expect(mapBackendOrderAccepted(replay.data)).toEqual(created);
    expect(replay.meta.idempotent_replay).toBe(true);
  });

  it("P2 example totals follow the documented shipping rule", () => {
    const options = mapBackendFulfillmentOptions(read("p1-fulfillment-options.200.json").data)!;
    const created = read("p2-order.201-created.json").data;
    const estimate = estimateOrderTotals([{ quantity: 2, unit_price: 1290000 }, { quantity: 1, unit_price: 85000 }], "DELIVERY", options);
    expect({ subtotal: created.subtotal, shipping_fee: created.shipping_fee, total: created.total })
      .toEqual({ subtotal: estimate.subtotal, shipping_fee: estimate.shippingFee, total: estimate.total });
  });

  it.each([
    ["p2-order.409-idempotency-conflict.json", "conflict"],
    ["p2-order.422-validation-failed.json", "fields"],
    ["p2-order.422-consent-required.json", "consent"],
    ["p2-order.422-privacy-version-mismatch.json", "consent"],
    ["p2-order.428-idempotency-key-required.json", "conflict"],
    ["p2-order.429-rate-limited.json", "rate-limited"],
    ["p2-order.503-feature-disabled.json", "disabled"],
  ] as const)("%s is handled as %s", (name, kind) => {
    expect(classifyOrderFailure(read(name) as ApiFailure).kind).toBe(kind);
  });

  it("product examples expose App PV price, unit and per-SKU variants", () => {
    expect(mapBackendProduct(read("product-card-with-price.json"))).toMatchObject({ price: 1290000, unit: "Chiếc", pack_size: 4 });
    const detail = mapBackendProductDetail(read("product-detail-with-sku-variants.json"));
    expect(detail?.price).toBeNull();
    expect(detail?.variants?.map((variant) => [variant.unit, variant.price, variant.pack_size, variant.availability])).toEqual([
      ["Túi", 85000, 50, "IN_STOCK"],
      ["Túi", 120000, 20, "PREORDER"],
    ]);
  });
});
