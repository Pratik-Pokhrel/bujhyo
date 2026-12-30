import { Directory, File, Paths } from 'expo-file-system';

import type { Disk } from './disk.types';

/** Whether this device keeps every lesson, so that all of them open without a connection. */
export const KEEPS_ALL_LESSONS = true;

/** What a file is called until it is known to be whole. */
const PART = '.part';

/** On a phone: files in the app's own folder, which stay until the app is removed. */
export function createDisk(): Disk {
  const folder = new Directory(Paths.document, 'content');
  return {
    async read(name, sha256) {
      let file = new File(folder, name);
      // Android's move deletes the old file before it renames the new one. An app closed in
      // between has only the part file, which is then the one to read.
      if (!file.exists) file = new File(folder, name + PART);
      if (!file.exists) return undefined;
      if (sha256 !== undefined && (await file.digest('SHA-256')) !== sha256) return undefined;
      return file.text();
    },
    async save(name, text, sha256) {
      folder.create({ intermediates: true, idempotent: true });
      // Written beside the final file and then moved into place, so that closing the app
      // halfway through the writing never leaves half a file under the real name.
      const part = new File(folder, name + PART);
      part.create({ overwrite: true });
      await part.write(text);
      if (sha256 !== undefined && (await part.digest('SHA-256')) !== sha256) {
        part.delete();
        return false;
      }
      await part.move(new File(folder, name), { overwrite: true });
      return true;
    },
    async list() {
      return folder.exists ? folder.list().map((entry) => entry.name) : [];
    },
    async remove(name) {
      const file = new File(folder, name);
      if (file.exists) file.delete();
    },
  };
}
