import { createDisk, KEEPS_ALL_LESSONS } from './disk';
import { network } from './network';
import { STARTER } from './starter';
import { createContentStore } from './store';

/** The published lessons on this device. */
export const content = createContentStore({
  disk: createDisk(),
  network,
  keepsAll: KEEPS_ALL_LESSONS,
  starter: STARTER,
});
