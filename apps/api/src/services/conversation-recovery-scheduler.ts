type RecoveryTask = { name: string; run: () => Promise<unknown> };
type Timer = ReturnType<typeof setInterval>;

export function conversationRecoveryEnabled(environment = process.env) {
  return environment.CONVERSATION_RECOVERY_ENABLED === undefined
    ? environment.NODE_ENV !== 'test'
    : environment.CONVERSATION_RECOVERY_ENABLED === 'true';
}

// Only one batch per process. Database leases remain the authority across replicas.
export function createConversationRecoveryScheduler(input: {
  tasks: RecoveryTask[];
  onError: (taskName: string) => void;
  schedule?: (run: () => void, interval: number) => Timer;
  cancel?: (timer: Timer) => void;
}) {
  let timer: Timer | undefined;
  let running: Promise<void> | undefined;
  let stopping = false;
  const tick = () => {
    if (stopping || running) return;
    running = (async () => {
      for (const task of input.tasks) {
        if (stopping) break;
        try { await task.run(); } catch { input.onError(task.name); }
      }
    })().finally(() => { running = undefined; });
  };
  return {
    start() {
      if (timer || stopping) return;
      timer = (input.schedule ?? setInterval)(tick, 30_000);
      timer.unref();
    },
    async stop() {
      stopping = true;
      if (timer) (input.cancel ?? clearInterval)(timer);
      timer = undefined;
      await running;
    },
  };
}
