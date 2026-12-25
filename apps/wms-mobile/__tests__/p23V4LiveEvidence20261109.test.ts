/** Replay already-redacted GET JSON only; never network, auth or business writes. */
import fs from 'node:fs';
import { p23V4Evidence, p23V4Events } from '../src/services/wms/p23V4Projection';
const evidencePath = process.env.TC41_LIVE_EVIDENCE_PATH;
(evidencePath ? test : test.skip)('both real owner GET pairs parse without replacing legacy nulls or counts', () => {
  const evidence = JSON.parse(fs.readFileSync(evidencePath!, 'utf8'));
  expect(evidence.status).toBe('AUTHENTICATED_GET_200_LIST_DETAIL_COMPONENT_AND_LEGACY');
  const details = evidence.responses.filter((r: any) => r.body?.data?.p23);
  expect(details).toHaveLength(2);
  for (const response of details) {
    expect(response.status).toBe(200);
    const p23 = response.body.data.p23, b = p23.batch;
    const permissions = ['history.read', 'inventory.view', 'inventory.trace', 'iam.user.view'];
    const parsed = p23V4Evidence(b, b.warehouseId, permissions);
    const events = p23V4Events(p23.events, b.sessionId, b.warehouseId, permissions);
    expect(events.length).toBe(p23.events.length);
    expect(b.batchNo).toBeNull(); expect(b.startedAt).toBeNull(); expect(b.endedAt).toBeNull();
    expect(parsed.fieldSources.batchNo.status).toBe('NOT_RECORDED');
    const matchingList = evidence.responses.find((r: any) => Array.isArray(r.body?.data) && r.body.data.some((x: any) => x.sessionId === b.sessionId));
    expect(matchingList).toBeDefined();
    const listed = matchingList.body.data.find((x: any) => x.sessionId === b.sessionId);
    expect(listed.summary.verifiedValidCodes).toEqual(p23.summary.verifiedValidCodes);
    expect(listed.summary.issuedComponentQuantity).toEqual(p23.summary.issuedComponentQuantity);
    if (b.sourceType === 'COMPONENT_ISSUE_DOCUMENT') {
      expect(parsed.summary.issuedComponentQuantity).toMatchObject({ value: 1, status: 'VERIFIED_POSTED_LEDGER' });
      expect(parsed.relatedDocuments).toHaveLength(2);
      expect(events[0].displayCode).toBe('HN1|SKU=DCA-BITSET|ITEM=QR-COMP-20261030-002');
    } else {
      expect(parsed.summary.issuedComponentQuantity.value).toBeNull();
      expect(events[0].status).toBe('RESOLVED');
      expect(parsed.summary.verifiedValidCodes.value).toBe(0);
      expect(parsed.relatedDocuments).toEqual([]);
    }
  }
});
