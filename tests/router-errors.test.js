import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/[[path]].js';

test('missing message returns a structured 404 rather than a rejected router promise', async () => {
  const user = { id: 'synthetic-user', role: 'member' };
  const db = {
    prepare(sql) {
      return { bind() { return { async first() {
        if (sql.includes('FROM sessions s')) return user;
        if (sql.includes('FROM messages')) return null;
        throw new Error('Unexpected SQL in synthetic test');
      } }; } };
    }
  };
  const request = new Request('https://example.invalid/api/messages/550e8400-e29b-41d4-a716-446655440000',
    { method: 'DELETE', headers: { Cookie: '__Host-family_s_session=v2.' + 'a'.repeat(43), Origin: 'https://example.invalid' } });
  const response = await onRequest({ request, env: { FAMILY_DB: db } });
  assert.equal(response.status, 404);
  assert.match((await response.json()).error, /not found/i);
});

test('a member cannot mutate another member’s messages; owner deletion retains its policy', async () => {
  const message = { user_id: 'member-a', deleted_at: null };
  let currentUser = { id: 'member-b', role: 'member' };
  let writes = 0;
  const db = {
    prepare(sql) {
      return { bind() { return {
        async first() {
          if (sql.includes('FROM sessions s')) return currentUser;
          if (sql.includes('FROM messages')) return message;
          throw new Error('Unexpected SQL in synthetic test');
        },
        async run() { writes += 1; return { success: true }; },
      }; } };
    }
  };

  const request = (method, suffix = '', body) => new Request(
    'https://example.invalid/api/messages/550e8400-e29b-41d4-a716-446655440000' + suffix,
    { method, headers: { Cookie: '__Host-family_s_session=v2.' + 'a'.repeat(43), Origin: 'https://example.invalid', 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}) }
  );
  for (const req of [request('PATCH', '', { body: 'synthetic edit' }), request('DELETE'), request('POST', '/pin', { pinned: true })]) {
    const response = await onRequest({ request: req, env: { FAMILY_DB: db } });
    assert.equal(response.status, 403);
    assert.equal(typeof (await response.json()).error, 'string');
  }
  assert.equal(writes, 0);
  currentUser = { id: 'owner', role: 'owner' };
  const response = await onRequest({ request: request('DELETE'), env: { FAMILY_DB: db } });
  assert.equal(response.status, 200);
  assert.equal(writes, 1);
});

test('missing session returns 401 before querying or mutating messages', async () => {
  const db = { prepare() { throw new Error('No DB access should occur without session'); } };
  const request = new Request('https://example.invalid/api/messages');
  const response = await onRequest({ request, env: { FAMILY_DB: db } });
  assert.equal(response.status, 401);
});
