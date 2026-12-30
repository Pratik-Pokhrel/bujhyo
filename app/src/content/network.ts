import { Platform } from 'react-native';

/** The published site: the web app, with the lessons beside it (plan, section 11). */
const SITE = 'https://pratik-pokhrel.github.io';
/** The site's folder: `baseUrl` in app.json. */
export const SITE_FOLDER = '/bujhyo';

/** How long to wait for a file, in milliseconds. */
export const DOWNLOAD_TIMEOUT = 15_000;

/**
 * Where the lessons are published. The web app reads them from its own address, so the
 * browser's cross-origin rules never apply.
 */
export function contentAddress(): string {
  return `${Platform.OS === 'web' ? '' : SITE}${SITE_FOLDER}/content/`;
}

/** Fetches one published file. */
export type Network = {
  /** The text of the file; undefined when it cannot be fetched, whatever the reason. */
  get(path: string, options?: { fresh?: boolean }): Promise<string | undefined>;
};

export const network: Network = {
  /**
   * `fresh` asks past this device's cache: for a file whose content changes under one name, or
   * one that arrived damaged.
   */
  async get(path, { fresh = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT);
    try {
      const response = await fetch(contentAddress() + path, {
        signal: controller.signal,
        // The browser reads `cache`: 'reload' never reads its copy, while 'no-cache' would get a
        // damaged copy back when the site says it has not changed. On a phone only the header has
        // an effect.
        ...(fresh ? { cache: 'reload' as const, headers: { 'Cache-Control': 'no-cache' } } : {}),
      });
      return response.ok ? await response.text() : undefined;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  },
};
