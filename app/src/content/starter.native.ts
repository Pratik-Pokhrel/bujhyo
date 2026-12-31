import pack from '../../assets/starter/pack.json';

import type { StarterPack } from './store';

/**
 * The lessons inside the app, so that the first start works without a connection (plan,
 * section 11). The store reads them from there and never copies them to the device.
 * `npm run build:starter` writes the file.
 */
export const STARTER: StarterPack | undefined = pack;
