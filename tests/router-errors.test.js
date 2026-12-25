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
