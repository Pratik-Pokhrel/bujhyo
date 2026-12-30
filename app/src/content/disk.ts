import type { Disk } from './disk.types';

/** Whether this device keeps every lesson, so that all of them open without a connection. */
export const KEEPS_ALL_LESSONS = false;

async function fingerprint(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * On the web files last only until the page is closed: expo-file-system does not support
 * browsers, whose own cache already keeps what was downloaded (plan, section 11).
 */
export function createDisk(): Disk {
  const files = new Map<string, string>();
  return {
    async read(name, sha256) {
      const text = files.get(name);
      if (text === undefined || sha256 === undefined) return text;
      return (await fingerprint(text)) === sha256 ? text : undefined;
    },
    async save(name, text, sha256) {
      if (sha256 !== undefined && (await fingerprint(text)) !== sha256) return false;
      files.set(name, text);
      return true;
    },
    async list() {
      return [...files.keys()];
    },
    async remove(name) {
      files.delete(name);
    },
  };
}
