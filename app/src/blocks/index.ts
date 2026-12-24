import type { ComponentType } from 'react';

import type { BLOCK_TYPES } from '@/schema/lesson';

import { MemoryGrid } from './MemoryGrid';
import { Tape } from './Tape';
import type { BlockProps } from './types';

export type BlockType = (typeof BLOCK_TYPES)[number];

/**
 * The component that draws each actor type. A block is added only when a lesson needs it
 * (plan, section 22, "Master risk and pitfall index"), so a type without a block yet is
 * simply absent.
 */
export const blocks: Partial<Record<BlockType, ComponentType<BlockProps>>> = {
  tape: Tape,
  memoryGrid: MemoryGrid,
};

export type { BlockProps } from './types';
