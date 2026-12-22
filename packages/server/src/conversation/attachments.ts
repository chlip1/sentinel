import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_BASE64 = 20_000_000;

/** Images pasted or dropped into the window, saved to data/uploads and attached to the next message. */
export class Attachments {
  private files: string[] = [];

  constructor(private readonly dir: string) {}

  /** Saves the image and returns its path, or `null` for an unsupported type or a file too large. */
  async save(mime: string, data: unknown): Promise<string | null> {
    const ext = EXTENSIONS[mime];
    if (!ext || typeof data !== 'string' || data.length > MAX_BASE64) return null;
    await mkdir(this.dir, { recursive: true });
    const path = join(this.dir, `${Date.now()}.${ext}`);
    await writeFile(path, Buffer.from(data, 'base64'));
    this.files.push(path);
    return path;
  }

  /** The waiting paths, emptying the list. */
  take(): string[] {
    return this.files.splice(0);
  }
}
