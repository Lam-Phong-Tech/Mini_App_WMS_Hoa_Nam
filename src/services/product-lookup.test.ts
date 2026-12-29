import { describe, expect, it, vi } from "vitest";

import { createSafeFailure } from "@/services/api-client";
import { LOOKUP_BATCH, lookupProducts, mapInBatches } from "@/services/product-lookup";
import { ApiEnvelope, ProductIdLookupDto } from "@/types/public-api";

const ids = Array.from({ length: 73 }, (_, index) => `p${index}`);
const answer = (batch: string[]) => ({ success: true, message: "OK", data: { items: [], missing_ids: batch }, meta: {}, error_code: null, errors: null }) as ApiEnvelope<ProductIdLookupDto>;

describe("product lookup", () => {
  it("splits a long list into requests the server accepts", async () => {
    const getProductsByIds = vi.fn(async (batch: string[]) => answer(batch));
    expect((await lookupProducts({ getProductsByIds }, ids))?.missing_ids).toEqual(ids);
    expect(getProductsByIds.mock.calls.map(([batch]) => batch.length)).toEqual([LOOKUP_BATCH, 23]);
  });

  it("gives no answer when one request failed, so nothing is taken for discontinued", async () => {
    const getProductsByIds = vi.fn(async (batch: string[]) => batch.includes("p0") ? createSafeFailure("UPSTREAM_UNAVAILABLE") : answer(batch));
    expect(await lookupProducts({ getProductsByIds }, ids)).toBeNull();
    expect((await lookupProducts({ getProductsByIds }, ["p1"]))?.missing_ids).toEqual(["p1"]);
  });

  it("runs detail requests a few at a time and keeps their order", async () => {
    let open = 0;
    let most = 0;
    const result = await mapInBatches(ids, async (id) => { open += 1; most = Math.max(most, open); await Promise.resolve(); open -= 1; return id; });
    expect(result).toEqual(ids);
    expect(most).toBe(10);
  });
});
