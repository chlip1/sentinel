/** The part of `process` the guards use, so tests can pass an EventEmitter. */
export interface ProcessEvents {
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): unknown;
  on(event: 'uncaughtExceptionMonitor', listener: (error: Error, origin: string) => void): unknown;
}

const describe = (e: unknown) => (e instanceof Error ? e.stack || e.message : String(e));

/**
 * Last-resort logging for errors nobody caught.
 *
 * - A rejected promise without a handler (an async handler that threw) is logged and the server goes on: such a
 *   promise has already finished, so nothing is left half-done that the next request would trip over. Without this
 *   Node ends the process, and with it a pending approval and every unlocked terminal.
 * - An uncaught exception is only logged, through the monitor: after one the state of the process is unknown, so Node
 *   still ends it as usual, and the message is in data/sentinel.log for `sentinel restart`.
 */
export function installProcessGuards(proc: ProcessEvents = process, log: (text: string) => void = console.error): void {
  const stamp = () => new Date().toISOString();
  proc.on('unhandledRejection', reason => log(`${stamp()} [process] unhandled rejection: ${describe(reason)}`));
  proc.on('uncaughtExceptionMonitor', (error, origin) =>
    log(`${stamp()} [process] ${origin}, the server stops: ${describe(error)}`)
  );
}
