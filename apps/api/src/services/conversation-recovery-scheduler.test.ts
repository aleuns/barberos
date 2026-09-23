import assert from 'node:assert/strict';
import test from 'node:test';
import { conversationRecoveryEnabled, createConversationRecoveryScheduler } from './conversation-recovery-scheduler';

test('recovery is controllable and disabled by default in tests', () => {
  assert.equal(conversationRecoveryEnabled({ NODE_ENV: 'test' }), false);
  assert.equal(conversationRecoveryEnabled({ NODE_ENV: 'production' }), true);
  assert.equal(conversationRecoveryEnabled({ NODE_ENV: 'production', CONVERSATION_RECOVERY_ENABLED: 'false' }), false);
  assert.equal(conversationRecoveryEnabled({ NODE_ENV: 'test', CONVERSATION_RECOVERY_ENABLED: 'true' }), true);
});

test('recovery drains its current task before shutdown and never overlaps batches', async () => {
  let tick!: () => void;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let runs = 0;
  let cancelled = 0;
  const scheduler = createConversationRecoveryScheduler({
    tasks: [{ name: 'first', run: async () => { runs += 1; await pending; } }],
    onError: () => assert.fail('unexpected error'),
    schedule: (callback) => { tick = callback; return { unref() {} } as NodeJS.Timeout; },
    cancel: () => { cancelled += 1; },
  });
  scheduler.start();
  tick(); tick();
  assert.equal(runs, 1);
  let stopped = false;
  const closing = scheduler.stop().then(() => { stopped = true; });
  await Promise.resolve();
  assert.equal(stopped, false);
  release();
  await closing;
  tick();
  assert.equal(runs, 1);
  assert.equal(cancelled, 1);
});

test('one failed task does not prevent the next task in the batch', async () => {
  let tick!: () => void;
  let completed!: () => void;
  const done = new Promise<void>((resolve) => { completed = resolve; });
  const errors: string[] = [];
  const scheduler = createConversationRecoveryScheduler({
    tasks: [
      { name: 'failure', run: async () => { throw new Error('private provider detail'); } },
      { name: 'healthy', run: async () => { completed(); } },
    ],
    onError: (name) => errors.push(name),
    schedule: (callback) => { tick = callback; return { unref() {} } as NodeJS.Timeout; },
    cancel: () => {},
  });
  scheduler.start(); tick();
  await done;
  await scheduler.stop();
  assert.deepEqual(errors, ['failure']);
});
