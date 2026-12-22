import type { Command } from '../platform/types';

export interface StoredPasskey {
  id: string;
  /** Base64url of the COSE public key; for the Touch ID key base64 of the DER one. */
  publicKey: string;
  /** The address, or `TOUCH_ID`. */
  rpId: string;
  added: number;
  synced: boolean;
  transports?: string[];
  /** Only the Touch ID key: the private key as the Secure Enclave gave it out, readable to that chip alone. */
  encryptedKey?: string;
}

/** What the terminal needs from the operating system. */
export interface TerminalHost {
  /** The passkeys, from a place programs of this user cannot write to. Throws when that place cannot be trusted. */
  loadPasskeys(): StoredPasskey[];
  /** Replaces the passkeys after the administrator agrees in a system prompt showing `reason`; rejects otherwise. */
  savePasskeys(list: StoredPasskey[], reason: string): Promise<void>;
  /** A line in the system log. */
  systemLog(line: string): void;
  /** The user's login shell. */
  shell(): Command;
}
