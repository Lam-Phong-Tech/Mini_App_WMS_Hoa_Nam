import {
  extractDocumentTimeSuffix,
  formatDocumentDateCode,
} from '../src/features/documents/p12/P12DocumentRow';

describe('authoritative component issue numbers', () => {
  test.each(['0001', '0042', '123456'])(
    'preserves CID sequence %s instead of replacing it with the posting time',
    sequence => {
      const number = `CID-20261118-${sequence}`;
      expect(formatDocumentDateCode(number)).toBe(number);
      expect(
        extractDocumentTimeSuffix(number, '2026-11-18T01:33:33Z'),
      ).toBe('');
    },
  );

  test('does not manufacture a time badge for a CID sequence without a posting time', () => {
    expect(extractDocumentTimeSuffix('CID-20261118-0001', null)).toBe('');
  });

  test.each([
    ['PN-20261118083333', 'PN-20261118', '#083333'],
    ['PX-20261118082417', 'PX-20261118', '#082417'],
  ])('preserves encoded timestamp identity for %s', (number, dateCode, suffix) => {
    expect(formatDocumentDateCode(number)).toBe(dateCode);
    // Posting time must not override the time encoded in the PN/PX number.
    expect(
      extractDocumentTimeSuffix(number, '2026-11-18T02:45:59Z'),
    ).toBe(suffix);
  });

  test.each(['PN-20261118-083333', 'PX-20261118-082417'])(
    'preserves the complete separated sequence %s without assuming it is a clock',
    number => {
      expect(formatDocumentDateCode(number)).toBe(number);
      expect(extractDocumentTimeSuffix(number, '2026-11-18T02:45:59Z')).toBe('');
    },
  );
});
