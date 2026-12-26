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
    /** Screens: a card's background, the outline of cards and buttons, text on an accent fill. */
    surface: '#f6f8fa',
    outline: '#8c959f',
    onAccent: '#ffffff',
    /** A right and a wrong answer. Never colour alone: each also has a written label. */
    right: '#1a7f37',
    wrong: '#cf222e',
  },
  dark: {
    background: '#0f1115',
    text: '#eceef0',
    textSecondary: '#a4abb5',
    cell: '#161b22',
    cellBorder: '#6e7681',
    accent: '#58a6ff',
    accentFill: '#0c2d6b',
    surface: '#161b22',
    outline: '#6e7681',
    onAccent: '#0f1115',
    right: '#3fb950',
    wrong: '#f85149',
  },
} as const;

export type Theme = (typeof colors)['light'] | (typeof colors)['dark'];
