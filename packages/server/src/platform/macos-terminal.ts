import { execFile, spawn } from 'node:child_process';
import { userInfo } from 'node:os';
import { dirname } from 'node:path';

import type { StoredPasskey, TerminalHost } from '../terminal/host';
import { readProtected } from './protected-file';

const PASSKEYS = '/Library/Application Support/Sentinel/terminal-passkeys.json';
const PROMPT_TIMEOUT_MS = 120_000;
const LOG_TAG = 'sentinel-terminal';

/** Runs the first argument as root once an administrator agrees; the second one is the text of the prompt. */
const AS_ADMINISTRATOR = [
  'on run argv',
  'do shell script (item 1 of argv) with prompt (item 2 of argv) with administrator privileges',
  'end run',
];

const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

/** The shell command that puts `content` in place of `file` as root, readable by everyone and writable by nobody else. */
export function replaceAsRoot(file: string, content: string): string {
  const [dir, path, next] = [dirname(file), file, `${file}.new`].map(quoted);
  return [
    'umask 022',
    `/bin/mkdir -p ${dir}`,
    `/usr/bin/printf %s ${quoted(content)} > ${next}`,
    `/bin/chmod 644 ${next}`,
    `/bin/mv -f ${next} ${path}`,
  ].join(' && ');
}

/**
 * The passkeys are in a file of root. Adding one takes the password of an administrator (or Touch ID where macOS offers
 * it) in the system's own dialog, so a program running as the user, such as an agent with a shell, can neither add its
 * passkey here nor write one into the file. Programs are called by full paths, as PATH could point to others.
 */
export const macosTerminal: TerminalHost = {
  loadPasskeys: () => JSON.parse(readProtected(PASSKEYS) ?? '[]') as StoredPasskey[],
  savePasskeys: (list, reason) =>
    new Promise((resolve, reject) => {
      const script = AS_ADMINISTRATOR.flatMap(line => ['-e', line]);
      const command = replaceAsRoot(PASSKEYS, JSON.stringify(list, null, 2));
      execFile(
        '/usr/bin/osascript',
        [...script, command, reason],
        { timeout: PROMPT_TIMEOUT_MS },
        (error, _out, err) => (error ? reject(new Error(err.trim() || error.message)) : resolve())
      );
    }),
  systemLog: line => {
    spawn('/usr/bin/logger', ['-t', LOG_TAG, line], { stdio: 'ignore' }).on('error', () => {});
  },
  shell: () => ({ file: userInfo().shell || '/bin/zsh', args: ['-l'] }),
};
