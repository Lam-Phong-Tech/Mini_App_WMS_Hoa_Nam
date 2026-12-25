/** Controller/read-service regression checks only; never live acceptance. */
import {AppError} from '../src/errors/AppError';
import {createP08Controller} from '../src/features/history/p08HistoryController';
import {context, event, harness, id} from './fixtures/p08Mock';

const ordinaryHarness = (transform?: Parameters<typeof harness>[0]) => {
  const h = harness(transform);
  const ctx = context();
  ctx.session = {...ctx.session!, accessToken: 'ordinary-test-token-not-a-credential'};
  h.setContext(ctx);
  return h;
};

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

test.each(['detail', 'session'] as const)(
  '%s read 503 remains an error without fabricated detail or batch', async panel => {
    const h = ordinaryHarness((_body, url) => {
      if (/\/records\//.test(url.pathname) || url.pathname.includes('/scan-sessions/')) {
        throw new AppError({kind: 'http', status: 503, code: 'HISTORY_SOURCE_UNAVAILABLE', message: 'Source unavailable'});
      }
    });
    const c = createP08Controller(h.api);
    try {
      if (panel === 'detail') c.detail(event());
      else c.session(id(9));
      await flush();
      const view = c.snapshot().current;
      expect(view.loading).toBe(false);
      expect(view.error).toMatchObject({status: 503, code: 'HISTORY_SOURCE_UNAVAILABLE'});
      expect(view.detail).toBeUndefined();
      expect(view.batch).toBeUndefined();
      expect(view.meta).toBeUndefined();
    } finally {
      c.dispose();
    }
  },
);

test.each(['detail', 'session'] as const)(
  '%s retries the same failed read and uses only the successful response', async panel => {
    let fail = true;
    const h = ordinaryHarness((body, url) => {
      if (!/\/records\//.test(url.pathname) && !url.pathname.includes('/scan-sessions/')) return;
      if (fail) throw new AppError({kind: 'http', status: 503, message: 'Unavailable'});
      if (panel === 'detail') body.data.selectedActivity.actorName = 'Recorded operator';
    });
    const c = createP08Controller(h.api);
    try {
      if (panel === 'detail') c.detail(event());
      else c.session(id(9));
      await flush();
      expect(c.snapshot().current.error?.status).toBe(503);
      expect(c.snapshot().current.meta).toBeUndefined();
      fail = false;
      await c.load();
      const view = c.snapshot().current;
      expect(view.error).toBeUndefined();
      expect(view.loading).toBe(false);
      expect(view.meta?.warehouseId).toBe(id(3));
      if (panel === 'detail') {
        expect(view.detail?.recordId).toBe('DOCUMENT:' + id(9));
        expect(view.detail?.selectedActivity?.activityId).toBe('DOCUMENT:' + id(10));
        expect(view.detail?.selectedActivity?.actorName).toBe('Recorded operator');
      } else {
        expect(view.batch).toMatchObject({sessionId: id(9), total: 3, accepted: 1, duplicate: 1, other: 1});
        expect(view.batch?.events).toHaveLength(1);
      }
      expect(h.calls.map(call => call.path)).toEqual([h.calls[0].path, h.calls[0].path]);
    } finally {
      c.dispose();
    }
  },
);

test.each(['detail', 'session'] as const)(
  '%s refresh failure keeps only previously verified same-scope data with its error', async panel => {
    let fail = false;
    const h = ordinaryHarness((_body, url) => {
      if (fail && (/\/records\//.test(url.pathname) || url.pathname.includes('/scan-sessions/')))
        throw new AppError({kind: 'http', status: 503, message: 'Unavailable'});
    });
    const c = createP08Controller(h.api);
    try {
      if (panel === 'detail') c.detail(event());
      else c.session(id(9));
      await flush();
      const previous = c.snapshot().current;
      expect(previous.error).toBeUndefined();
      expect(previous.meta).toBeDefined();
      fail = true;
      await c.load();
      const current = c.snapshot().current;
      expect(current.error?.status).toBe(503);
      expect(current.detail).toBe(previous.detail);
      expect(current.batch).toBe(previous.batch);
      expect(current.meta).toBe(previous.meta);
    } finally {
      c.dispose();
    }
  },
);

test.each(['detail', 'session'] as const)(
  '%s forbidden read purges current and Back data', async panel => {
    let forbidden = false;
    const h = ordinaryHarness(() => {
      if (forbidden) throw new AppError({kind: 'http', status: 403, code: 'HISTORY_READ_FORBIDDEN', message: 'Forbidden'});
    });
    const c = createP08Controller(h.api);
    try {
      await c.load();
      if (panel === 'detail') c.detail(event());
      else c.session(id(9));
      await flush();
      expect(c.snapshot().current.meta).toBeDefined();
      forbidden = true;
      await c.load();
      const view = c.snapshot().current;
      expect(view.error).toMatchObject({status: 403, code: 'HISTORY_READ_FORBIDDEN'});
      expect(view.detail).toBeUndefined();
      expect(view.batch).toBeUndefined();
      expect(view.meta).toBeUndefined();
      expect(view.rows).toEqual([]);
      expect(c.snapshot().stack).toEqual([]);
    } finally {
      c.dispose();
    }
  },
);

test.each(['detail', 'session'] as const)(
  '%s privacy parse failure stays a failure without replacement data', async panel => {
    const h = ordinaryHarness((body, url) => {
      if (/\/records\//.test(url.pathname)) body.data.selectedActivity.rawCode = 'PRIVATE_CODE_MUST_NOT_APPEAR';
      if (url.pathname.includes('/scan-sessions/')) body.data.events[0].rawCode = 'PRIVATE_CODE_MUST_NOT_APPEAR';
    });
    const c = createP08Controller(h.api);
    try {
      if (panel === 'detail') c.detail(event());
      else c.session(id(9));
      await flush();
      const view = c.snapshot().current;
      expect(view.loading).toBe(false);
      expect(view.error).toMatchObject({kind: 'parse', code: 'P08_INVALID_EVENT_PRIVACY'});
      expect(view.detail).toBeUndefined();
      expect(view.batch).toBeUndefined();
      expect(view.meta).toBeUndefined();
      expect(JSON.stringify(view)).not.toContain('PRIVATE_CODE_MUST_NOT_APPEAR');
    } finally {
      c.dispose();
    }
  },
);

test.each([undefined, 'DOCUMENT', 'WARRANTY', 'NFC'] as const)(
  'session without a batch join never guesses from %s parent or a static UUID', async source => {
    const h = ordinaryHarness();
    const c = createP08Controller(h.api);
    try {
      if (source) {
        c.detail(event(10, source, 9));
        await flush();
      }
      const before = h.calls.length;
      c.session();
      await flush();
      expect(c.snapshot().current.batchId).toBeUndefined();
      expect(c.snapshot().current.error?.kind).toBe('config');
      expect(c.snapshot().current.batch).toBeUndefined();
      expect(c.snapshot().current.detail).toBeUndefined();
      await c.load();
      expect(h.calls).toHaveLength(before);
      expect(c.snapshot().current.error?.kind).toBe('config');
    } finally {
      c.dispose();
    }
  },
);

test.each(['', 'PQ-20260909083000', 'DOCUMENT:' + id(9)])(
  'invalid explicit batch target %s fails locally without substitution', async target => {
    const h = ordinaryHarness();
    const c = createP08Controller(h.api);
    try {
      c.session(target);
      await flush();
      expect(c.snapshot().current.error?.kind).toBe('config');
      expect(c.snapshot().current.batch).toBeUndefined();
      expect(h.calls).toHaveLength(0);
    } finally {
      c.dispose();
    }
  },
);

test('a selected document event explicit batch join uses that batch rather than the document UUID', async () => {
  const h = ordinaryHarness((body, url) => {
    if (/\/records\//.test(url.pathname)) body.data.selectedActivity.scanSessionId = id(44);
  });
  const c = createP08Controller(h.api);
  try {
    c.detail(event());
    await flush();
    c.session();
    await flush();
    expect(c.snapshot().current.batchId).toBe(id(44));
    expect(c.snapshot().current.batch?.sessionId).toBe(id(44));
    expect(h.calls.filter(call => call.path.includes('/scan-sessions/')).map(call => new URL(call.path, 'https://test.invalid').pathname))
      .toEqual(['/api/v1/mini-app/history/scan-sessions/' + id(44)]);
  } finally {
    c.dispose();
  }
});

test('scope change cannot derive a batch from the previous actor protected detail', async () => {
  const h = ordinaryHarness();
  const c = createP08Controller(h.api);
  try {
    c.detail(event(10, 'SCAN', 9));
    await flush();
    expect(c.snapshot().current.detail).toBeDefined();
    h.setContext({session: undefined, user: undefined});
    const before = h.calls.length;
    c.session();
    await flush();
    expect(c.snapshot().current.batchId).toBeUndefined();
    expect(c.snapshot().current.detail).toBeUndefined();
    expect(c.snapshot().current.previousDetail).toBeUndefined();
    expect(c.snapshot().current.batch).toBeUndefined();
    expect(h.calls).toHaveLength(before);
    expect(JSON.stringify(c.snapshot().stack)).not.toContain('SCAN:' + id(9));
  } finally {
    c.dispose();
  }
});
