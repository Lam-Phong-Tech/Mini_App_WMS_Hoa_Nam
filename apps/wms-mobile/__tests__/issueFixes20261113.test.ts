import { isStaleChunkError } from '../src/errors/chunkReload';
import { decodePushPayload } from '../src/features/notifications/delivery/parse';
import { pushContent } from '../src/features/notifications/delivery/pushPolicy';

describe('Diagnostic and Fix Validation for Reported Issues (2026-11-13)', () => {
  describe('Issue 1: Dynamic import chunk error recovery', () => {
    test('matches failed to fetch dynamically imported module error variations', () => {
      const err1 = new TypeError(
        'Failed to fetch dynamically imported module: https://appqr.lptech.info.vn/assets/P04NativeFlow-sUwe27WJ.js',
      );
      expect(isStaleChunkError(err1)).toBe(true);

      const err2 = {
        message: 'Failed to fetch dynamically imported module: https://appqr.lptech.info.vn/assets/P20HistoryScreen-xyz123.js',
      };
      expect(isStaleChunkError(err2)).toBe(true);

      const err3 = new Error('ChunkLoadError: Loading chunk 45 failed');
      expect(isStaleChunkError(err3)).toBe(true);

      const err4 = new Error('Random business validation error');
      expect(isStaleChunkError(err4)).toBe(false);
    });
  });

  describe('Issue 2 & 3: Push Notification specific content and stacking', () => {
    const validUuid1 = 'a0000000-0000-0000-0000-000000000001';
    const validUuid2 = 'a0000000-0000-0000-0000-000000000002';
    const validUuid3 = 'a0000000-0000-0000-0000-000000000003';
    const futureInstant = new Date(Date.now() + 60_000).toISOString();

    test('extracts specific title and body even in basic delivery payload', () => {
      const payload = {
        contract: 'notification-delivery-v1',
        delivery_id: validUuid1,
        recipient_id: validUuid2,
        registration_id: validUuid3,
        binding_version: '1',
        expires_at: futureInstant,
        title: 'Phiếu NK-20261113-001',
        body: 'Phiếu nhập kho đã được phê duyệt bởi Quản trị viên.',
        doc_no: 'NK-20261113-001',
        // FCM injected fields that previously caused whitelist failure
        'google.c.sender.id': '123456789',
        collapse_key: 'vn.info.lptech.wmshoanam',
      };

      const decoded = decodePushPayload(payload);
      expect(decoded).toBeDefined();
      expect(decoded?.content?.title).toBe('Phiếu NK-20261113-001');
      expect(decoded?.content?.body).toBe('Phiếu nhập kho đã được phê duyệt bởi Quản trị viên.');
      expect(decoded?.docNo).toBe('NK-20261113-001');

      const content = pushContent(decoded!);
      expect(content.title).toBe('Phiếu NK-20261113-001');
      expect(content.body).toBe('Phiếu nhập kho đã được phê duyệt bởi Quản trị viên.');
    });

    test('falls back to doc number when body is missing instead of generic notice', () => {
      const payload = {
        contract: 'notification-delivery-v1',
        delivery_id: validUuid1,
        recipient_id: validUuid2,
        registration_id: validUuid3,
        binding_version: '1',
        expires_at: futureInstant,
        document_no: 'XK-999',
      };

      const decoded = decodePushPayload(payload);
      expect(decoded).toBeDefined();
      expect(decoded?.docNo).toBe('XK-999');

      const content = pushContent(decoded!);
      expect(content.title).toBe('Phiếu XK-999');
      expect(content.body).toBe('Có cập nhật mới cho phiếu XK-999.');
    });
  });
});
