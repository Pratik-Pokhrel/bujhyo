import type { StarterPack } from './store';

/**
 * The web app has no starter pack: its lessons are on the site it was just loaded from. A
 * development server has no lessons beside the app, so there the pack gives the courses and their
 * lessons.
 */
export const STARTER: StarterPack | undefined = __DEV__
  ? require('../../assets/starter/pack.json')
  : undefined;
