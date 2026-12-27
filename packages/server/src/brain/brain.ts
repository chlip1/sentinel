import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { language, serverText } from '@shared/locales';
import type { BrainMode, BrainStatus } from '@shared/protocol';

import type { SentinelConfig } from '../config';
import { Recovery } from '../health/recovery';
import type { RateLimitInfo } from '../limits/usage-report';
import type { SentinelModule } from '../modules/types';
import { platform } from '../platform';
import type { JsonStore } from '../store/json-store';
import { onLines, tail } from '../util/json-lines';
import { forEveryShell } from '../workers/rules';
import { chromeArgs, chromeEnabled } from './chrome';
import { buildPersona } from './persona';
import type { StreamMessage } from './stream-json';

interface BrainState {
  sessionId: string | null;
  mode: BrainMode;
}

export interface BrainDone {
  ok: boolean;
  ms?: number;
  turns?: number;
  error: string | null;
}

export interface BrainEvents {
  status: [BrainStatus];
  textStart: [];
  text: [string];
  blockEnd: [];
  tool: [{ name: string; input: Record<string, unknown> }];
  done: [BrainDone];
  log: [string];
  rateLimit: [RateLimitInfo | undefined];
}

export interface BrainOptions {
  config: SentinelConfig;
  store: JsonStore;
  root: string;
  dataDir: string;
  /** The MCP server the session gets its Sentinel tools from. */
  mcpEntry: string;
  /** The check every browser tool goes through first; see `chromeArgs`. */
  chromeGuard: string;
  /** Brings a crashed process back; without one the crashes are only logged, with growing pauses as well. */
  recovery?: Recovery;
}

const STATE_FILE = 'brain.json';
const DISALLOWED = ['Bash(*--send*)', 'Bash(npm run publish:*)', 'Bash(tofu apply:*)', 'Bash(terraform apply:*)'];

/**
 * The continuous Claude Code session Sentinel talks through (`claude -p` with stream-json both ways). The session
 * id survives restarts (data/brain.json), so a crashed process resumes the conversation when `recovery` starts it
 * again; a session that cannot be resumed is replaced by a new one.
 */
export class Brain extends EventEmitter<BrainEvents> {
  private state: BrainState;
  proc: ChildProcessWithoutNullStreams | null = null;
  busy = false;
  stopping = false;
  modules: SentinelModule[] = [];
  /** Names of the actions it may ask the owner to approve. */
  approvals: string[] = [];
  private queue = 0;
  private pending: object[] = [];
  private readonly recovery: Recovery;

  constructor(private readonly o: BrainOptions) {
    super();
    this.state = o.store.load<BrainState>(STATE_FILE, { sessionId: null, mode: 'fast' });
    this.recovery =
      o.recovery ??
      new Recovery({ part: () => serverText.health.brain, log: text => this.emit('log', text), notify: () => {} });
  }

  get mode(): BrainMode {
    return this.state.mode;
  }

  private model() {
    return this.o.config.brain[this.state.mode] || this.o.config.brain.fast;
  }

  private mcpConfig(): string {
    const path = join(this.o.dataDir, 'mcp.json');
    const env = { SENTINEL_URL: `http://127.0.0.1:${this.o.config.port}`, SENTINEL_LANGUAGE: language.code };
    writeFileSync(
      path,
      JSON.stringify({ mcpServers: { sentinel: { command: process.execPath, args: [this.o.mcpEntry], env } } })
    );
    return path;
  }

  /** The persona on the command line, or in a file where the command line is too short for it. */
  private personaArgs(): string[] {
    const persona = buildPersona(this.o.config, this.modules, platform.computer, this.approvals);
    if (!platform.shortCommandLine) return ['--append-system-prompt', persona];
    const path = join(this.o.dataDir, 'brain-prompt.md');
    writeFileSync(path, persona);
    return ['--append-system-prompt-file', path];
  }

  private args(): string[] {
    const { config } = this.o;
    const m = this.model();
    const chrome = chromeEnabled(config) ? chromeArgs(config, this.o.chromeGuard) : null;
    const extra = Object.values(config.projects)
      .map(p => p.path)
      .filter(p => p !== config.home);
    const a = [
      '-p',
      ...['--input-format', 'stream-json'],
      ...['--output-format', 'stream-json'],
      '--include-partial-messages',
      '--verbose',
      ...['--model', m.model],
      ...['--effort', m.effort],
      ...['--permission-mode', 'auto'],
      ...['--permission-prompts', 'none'],
      ...['--mcp-config', this.mcpConfig()],
      '--strict-mcp-config',
      ...['--allowedTools', 'mcp__sentinel'],
      ...['--disallowedTools', ...forEveryShell(DISALLOWED), ...(chrome?.disallowed ?? [])],
      ...(chrome?.flags ?? []),
      ...this.personaArgs(),
      ...['-n', 'sentinel'],
    ];
    for (const dir of extra) a.push('--add-dir', dir);
    if (this.state.sessionId) a.push('--resume', this.state.sessionId);
    return a;
  }

  start(): void {
    if (this.proc) return;
    const claude = platform.claude();
    const proc = spawn(claude.file, [...claude.args, ...this.args()], {
      cwd: this.o.config.home,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, SENTINEL: '1', ENABLE_TOOL_SEARCH: 'false' },
      windowsHide: true,
    });
    this.proc = proc;
    this.busy = false;
    onLines(proc.stdout, line => {
      try {
        this.handle(JSON.parse(line) as StreamMessage);
      } catch (e) {
        this.emit('log', 'parse: ' + (e as Error).message);
      }
    });
    const stderr = tail(proc.stderr, 2000);
    proc.on('exit', code => {
      if (this.proc !== proc) return;
      const err = stderr();
      if (code && /No conversation found|session/i.test(err) && this.state.sessionId) {
        this.emit('log', serverText.activity.sessionLost);
        this.state.sessionId = null;
        this.o.store.save(STATE_FILE, this.state);
      } else if (code)
        this.emit('log', serverText.activity.brainExited(code, err.trim().split('\n').slice(-3).join(' ')));
      this.ended(proc, serverText.health.exited(code));
    });
    proc.on('error', (e: NodeJS.ErrnoException) => this.ended(proc, e.code || e.message));
    for (const msg of this.pending.splice(0)) this.write(msg);
    this.emit('status', this.status());
    this.recovery.started();
  }

  /** The process is gone: on purpose after `kill`, otherwise a failure the recovery retries. */
  private ended(proc: ChildProcessWithoutNullStreams, reason: string): void {
    if (this.proc !== proc) return;
    this.proc = null;
    this.busy = false;
    this.emit('status', this.status());
    if (this.stopping) this.stopping = false;
    else this.recovery.failed(reason, () => this.start());
  }

  /** Restarts the process with a changed state (mode, session), keeping the conversation unless told otherwise. */
  restart(patch: Partial<BrainState> = {}): void {
    Object.assign(this.state, patch);
    this.o.store.save(STATE_FILE, this.state);
    if (!this.proc) return this.start();
    const old = this.proc;
    this.proc = null;
    old.once('exit', () => this.start());
    old.stdin.end();
    setTimeout(() => platform.stop(old), 1500);
  }

  newSession(): void {
    this.restart({ sessionId: null });
  }

  private write(obj: object) {
    if (!this.proc) {
      this.pending.push(obj);
      return this.start();
    }
    this.proc.stdin.write(JSON.stringify(obj) + '\n');
  }

  send(text: string): void {
    this.queue++;
    this.busy = true;
    this.emit('status', this.status());
    this.write({ type: 'user', message: { role: 'user', content: text } });
  }

  interrupt(): void {
    if (!this.proc || !this.busy) return;
    this.write({ type: 'control_request', request_id: 'int-' + Date.now(), request: { subtype: 'interrupt' } });
  }

  status(): BrainStatus {
    const m = this.model();
    return {
      running: !!this.proc,
      busy: this.busy,
      mode: this.state.mode,
      model: m.model,
      effort: m.effort,
      sessionId: this.state.sessionId,
    };
  }

  /** Stops the process for good (server shutdown). */
  kill(): void {
    this.stopping = true;
    this.recovery.dispose();
    if (this.proc) platform.stop(this.proc);
  }

  private handle(m: StreamMessage) {
    switch (m.type) {
      case 'system':
        if (m.subtype !== 'init') return;
        if (m.session_id && m.session_id !== this.state.sessionId) {
          this.state.sessionId = m.session_id;
          this.o.store.save(STATE_FILE, this.state);
        }
        this.emit('status', { ...this.status(), modelName: m.model });
        return;
      case 'stream_event': {
        const e = m.event;
        if (m.parent_tool_use_id) return;
        if (e.type === 'content_block_start' && e.content_block?.type === 'text') this.emit('textStart');
        if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') this.emit('text', e.delta.text ?? '');
        if (e.type === 'content_block_stop') this.emit('blockEnd');
        return;
      }
      case 'assistant':
        if (m.parent_tool_use_id) return;
        for (const c of m.message?.content || [])
          if (c.type === 'tool_use') this.emit('tool', { name: c.name ?? '', input: c.input ?? {} });
        return;
      case 'result':
        this.queue = Math.max(0, this.queue - 1);
        this.busy = this.queue > 0;
        this.emit('done', {
          ok: m.subtype === 'success',
          ms: m.duration_ms,
          turns: m.num_turns,
          error: m.subtype !== 'success' ? (m.subtype ?? null) : null,
        });
        this.emit('status', this.status());
        return;
      case 'rate_limit_event':
        this.emit('rateLimit', m.rate_limit_info);
        return;
      case 'control_response':
        this.emit('log', serverText.activity.interrupted);
        return;
    }
  }
}
