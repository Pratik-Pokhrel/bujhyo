/**
 * Where the content store keeps files on this device. `sha256` is the fingerprint a file must
 * have, in lowercase hex. Every method may reject when the storage itself fails.
 */
export type Disk = {
  /**
   * The text of a file; undefined when there is none, or when its fingerprint is not `sha256`.
   * Without a fingerprint it may be half a text, when the first save of the name was cut short.
   */
  read(name: string, sha256?: string): Promise<string | undefined>;
  /**
   * Saves a file, replacing an older one with the name. False, with nothing saved, when the
   * text does not have the fingerprint.
   */
  save(name: string, text: string, sha256?: string): Promise<boolean>;
  /** The names of the saved files. */
  list(): Promise<string[]>;
  remove(name: string): Promise<void>;
};
