// Two colour sets from the start, so every screen and block supports dark mode.
export const colors = {
  light: {
    background: '#ffffff',
    text: '#11181c',
    textSecondary: '#5b6470',
    /** Diagram blocks: a cell, its outline, and the highlight for the current or changed cell. */
    cell: '#f6f8fa',
    cellBorder: '#8c959f',
    accent: '#0969da',
    accentFill: '#ddf4ff',
  },
  dark: {
    background: '#0f1115',
    text: '#eceef0',
    textSecondary: '#a4abb5',
    cell: '#161b22',
    cellBorder: '#6e7681',
    accent: '#58a6ff',
    accentFill: '#0c2d6b',
  },
} as const;

export type Theme = (typeof colors)['light'] | (typeof colors)['dark'];
