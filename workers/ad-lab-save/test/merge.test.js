import test from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges } from '../src/index.js';

test('merge keeps agent records and archives instead of deleting', () => {
  const remote = {
    ads: [{ id: 'agent-ad', hook: 'from helper' }],
    briefs: [{ id: 'br-remote', status: 'pending', title: 'agent brief' }],
    winners: [{ id: 'w-1', library_id: '1' }],
    syncs: [],
  };
  const merged = applyChanges(remote, [
    { collection: 'briefs', id: 'br-local', op: 'add', record: { id: 'br-local', status: 'approved', title: 'owner brief' } },
    { collection: 'ads', id: 'agent-ad', op: 'update', record: { id: 'agent-ad', hook: 'owner edit' } },
    { collection: 'ads', id: 'old-ad', op: 'archive', record: { id: 'old-ad', hook: 'archived ad' } },
  ]);
  assert.equal(merged.briefs.some((b) => b.id === 'br-remote'), true);
  assert.equal(merged.briefs.some((b) => b.id === 'br-local' && b.status === 'approved'), true);
  assert.equal(merged.ads.find((a) => a.id === 'agent-ad').hook, 'owner edit');
  assert.equal(merged.ads.some((a) => a.id === 'old-ad' && a.archived === true), true);
  assert.equal(merged.winners.length, 1);
});

test('missing local records are not removed from the remote file', () => {
  const remote = { spend: [{ id: 'keep-me', amount: 4 }], ads: [], syncs: [] };
  const merged = applyChanges(remote, []);
  assert.equal(merged.spend.length, 1);
  assert.equal(merged.spend[0].id, 'keep-me');
});
