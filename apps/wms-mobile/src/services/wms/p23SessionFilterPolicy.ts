/** The R3 receipt-backed LOOKUP branch supports COMPLETED independently of
 * legacy batch schemas. A projected card badge is not a filter capability.
 * Called only after the authenticated, owner-scoped list has been decoded. */
export function p23SessionStatusOptions(
  contract: unknown,
  meta: Record<string, unknown>,
  sourceType: unknown,
  warehouseId: string,
): readonly string[] {
  return contract === 'mini-app-p23-read-v4' &&
    meta.revision === 'p23-session-evidence-r3' &&
    meta.warehouseId === warehouseId &&
    meta.countUnit === 'SCAN_SESSION' &&
    sourceType === 'LOOKUP' &&
    meta.lookupFilterScope === 'VERIFIED_NEW_LOOKUP_WRITER_RECEIPTS_ONLY'
    ? ['COMPLETED']
    : [];
}
