import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { language, serverText } from '@shared/locales';
import type { LanguageCode, SpeechHealth } from '@shared/protocol';

import type { SpeechConfig } from '../config';
import type { Recovery } from '../health/recovery';
import { platform } from '../platform';
import { sleep } from '../util/text';
import type { SpeechClient } from './speech-client';

export interface SpeechServiceOptions {
  root: string;
  /** The interpreter that runs speech/service.py. */
  python: string;
  dataDir: string;
  privateDir: string | null;
  port: number;
  speech: SpeechConfig;
  /** The language the plain `speech` rules are for. */
  configLanguage: LanguageCode;
  client: SpeechClient;
  voice: () => string;
  log: (text: string) => void;
  onReady: (health: SpeechHealth) => void;
  /** Brings the service back when it dies or stops answering. */
  recovery: Recovery;
  /** How often `/health` is asked once the service has answered. */
  checkEveryMs?: number;
}

const CHECK_EVERY_MS = 20_000;
/** Unanswered checks in a row before a running service counts as hung. */
const MISSES = 3;
const KILL_AFTER_MS = 5000;

/**
 * Runs speech/service.py from the project's .venv and reports when it is ready. Once it has answered, `/health` is
 * asked regularly: a service that died or stopped answering is started again through `recovery`.
 */
export class SpeechService {
  private proc: ChildProcess | null = null;
  private missing = false;
  private shuttingDown = false;
  private starting = false;
  private misses = 0;
  private checkTimer: NodeJS.Timeout | undefined;

  constructor(private readonly o: SpeechServiceOptions) {}

  /** Recognition fixes, pronunciation and voice folders for the Python side. */
  private writeConfig(): string {
    const path = join(this.o.dataDir, 'speech.json');
    const voiceDirs = [join(this.o.root, 'voices'), ...(this.o.privateDir ? [join(this.o.privateDir, 'voices')] : [])];
    writeFileSync(path, JSON.stringify({ ...this.o.speech, language: this.o.configLanguage, voiceDirs }, null, 1));
    return path;
  }

  async start(): Promise<void> {
    if (this.shuttingDown || this.starting || this.proc) return;
    this.starting = true;
    try {
      await this.run();
    } finally {
      this.starting = false;
    }
  }

  private async run(): Promise<void> {
    if (await this.o.client.health()) return this.watch();
    const proc = spawn(this.o.python, [join(this.o.root, 'speech', 'service.py'), String(this.o.port)], {
      cwd: this.o.root,
      stdio: ['ignore', 'inherit', 'inherit'],
      env: {
        ...process.env,
        SENTINEL_LANGUAGE: language.code,
        SENTINEL_VOICE: this.o.voice(),
        SENTINEL_SPEECH_CONFIG: this.writeConfig(),
      },
      windowsHide: true,
    });
    this.proc = proc;
    proc.on('error', (e: NodeJS.ErrnoException) => {
      this.proc = null;
      this.missing = true;
      this.o.log(serverText.activity.speechMissing(e.code || e.message));
    });
    proc.on('exit', async code => {
      if (this.proc === proc) this.proc = null;
      if (this.shuttingDown || this.missing) return;
      if (await this.o.client.health()) return;
      this.o.recovery.failed(serverText.health.exited(code), () => void this.start());
    });
    for (let i = 0; i < 120 && !this.missing && this.proc === proc; i++) {
      await sleep(500);
      const h = await this.o.client.health();
      if (h) {
        this.o.onReady(h);
        this.watch();
        return;
      }
    }
  }

  /** The service answers: a failure is over, and `/health` is asked from now on. */
  private watch(): void {
    this.o.recovery.ok();
    if (this.checkTimer || this.shuttingDown) return;
    this.checkTimer = setInterval(() => void this.check(), this.o.checkEveryMs ?? CHECK_EVERY_MS);
    this.checkTimer.unref();
  }

  private async check(): Promise<void> {
    if (this.shuttingDown || this.missing || this.starting || this.o.recovery.retrying) return;
    if (await this.o.client.health()) {
      this.misses = 0;
      this.o.recovery.ok();
      return;
    }
    if (++this.misses < MISSES) return;
    this.misses = 0;
    const proc = this.proc;
    if (!proc) return this.o.recovery.failed(serverText.health.notAnswering, () => void this.start());
    this.o.log(`${serverText.health.speech}: ${serverText.health.notAnswering}`);
    platform.stop(proc);
    setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
    }, KILL_AFTER_MS).unref();
  }

  stop(): void {
    this.shuttingDown = true;
    clearInterval(this.checkTimer);
    this.o.recovery.dispose();
    if (this.proc) platform.stop(this.proc);
  }
}
