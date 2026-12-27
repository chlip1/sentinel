/** A passkey as the window lists it; the public key stays on the server. */
export interface PasskeyInfo {
  id: string;
  /** The address it works at: `localhost`, the `*.ts.net` name of this Mac, or `TOUCH_ID` for the key of the desktop app. */
  rpId: string;
  added: number;
  /** Synced between the owner's devices (iCloud Keychain), so a passkey made on the Mac works on the phone. */
  synced: boolean;
}

/** POST /api/terminal/status. */
export interface TerminalStatus {
  /** The name passkeys are tied to at this address; `null` at 127.0.0.1, where WebAuthn does not work. */
  rpId: string | null;
  /** A passkey for this address exists (at 127.0.0.1: for localhost). */
  enrolled: boolean;
  /** The desktop app has its Touch ID key. */
  touchId: boolean;
  /** The request comes from the Mac Sentinel runs on; only then passkeys can be added, listed and removed. */
  onThisMac: boolean;
  passkeys: PasskeyInfo[];
  /** The same window at an address where WebAuthn works. */
  localUrl: string;
  /** The addresses of the phone's window. */
  remoteUrls: string[];
  /** Only the desktop app may use the terminal and approve, because the brain has a browser. */
  appOnly: boolean;
  /** For windows outside the Mac; at the Mac's own address the unlock has an end instead. */
  idleMinutes: number;
}

/** A WebAuthn ceremony: the options for the browser, and the id to finish it with. */
export interface Ceremony<Options> {
  id: string;
  options: Options;
}

export interface EnrolCeremony<Options> extends Ceremony<Options> {
  /** Shown in the window and in the system prompt; both have to match. */
  code: string;
}

export interface UnlockStart {
  /** Unlocks the window that asked for it instead of this one. */
  handoff?: { id: string; code: string };
}

/** Adding the Touch ID key: the app signs the challenge; the code is shown in the window and in the system prompt. */
export interface TouchIdEnrolment {
  challenge: string;
  code: string;
}

/** Unlocking with Touch ID: the app signs the challenge with the key. */
export interface TouchIdRequest {
  challenge: string;
  /** The private key, encrypted by the Secure Enclave of this Mac and useless without it and the owner's finger. */
  key: string;
}

/** A new Touch ID key and its first signature. */
export interface TouchIdKey {
  /** Base64 of the DER (SPKI) public key. */
  publicKey: string;
  key: string;
  /** Base64 of the DER signature. */
  signature: string;
}

/** Opens the terminal again without the passkey until `until`. Only windows at the Mac's own address get one. */
export interface TerminalPass {
  token: string;
  until: number;
}

/** `ticket` opens the terminal once; `null` when the unlock was for another window. */
export interface Unlocked {
  ticket: string | null;
  pass: TerminalPass | null;
}

/** A window that cannot use passkeys itself (the desktop app) is unlocked by a page in the browser. */
export interface Handoff {
  id: string;
  /** Only the window that asked knows it, and collects the ticket with it. */
  secret: string;
  /** Typed into the browser page by hand. */
  code: string;
  url: string;
}

/** `ticket` is `null` while the browser page has not finished. */
export type HandoffClaim = Unlocked;

/** Why the server closed the terminal: no typing, the longest session, by hand, opened elsewhere, or a removed passkey. */
export type TerminalLock = 'idle' | 'expired' | 'user' | 'taken' | 'revoked';

/** Messages of the terminal's own WebSocket (`/terminal`). The first one has to be `open`. */
export type TerminalClientMessage =
  | { type: 'open'; ticket: string; cols: number; rows: number }
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number }
  | { type: 'lock' };

export type TerminalServerMessage =
  /** `replay`: recent output of a shell that was already running, `null` for a new one. */
  | { type: 'ready'; replay: string | null }
  | { type: 'output'; data: string }
  | { type: 'locked'; reason: TerminalLock }
  | { type: 'exit'; code: number };
