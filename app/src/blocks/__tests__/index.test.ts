import { BUILT_BLOCKS } from '@/schema/block-fields';

import { blocks } from '..';

test('has a component for every block a lesson file can use, and no other', () => {
  expect(Object.keys(blocks).sort()).toEqual([...BUILT_BLOCKS].sort());
});
