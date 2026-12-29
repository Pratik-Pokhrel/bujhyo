/**
 * The two colour sets, in the "dark explainer" style: the app opens dark (scheme.ts), the
 * diagram is the brightest thing on screen, and the part that changed lights up in the
 * accent. Every pair of text and background, and every outline against its background, meets
 * the WCAG contrast minimums (4.5:1 for text, 3:1 for outlines).
 */
export const colors = {
  dark: {
    background: '#0b0f16',
    text: '#e8eef6',
    textSecondary: '#93a1b5',
    /** Diagram blocks: a cell, its outline, and the highlight for the current or changed cell. */
    cell: '#121a26',
    cellBorder: '#5a6a82',
    accent: '#4cc9f0',
    accentFill: '#0d3a4f',
    /** Screens: a card's background, the outline of cards and buttons, text on an accent fill. */
    surface: '#111823',
    outline: '#5a6a82',
    onAccent: '#04121b',
    /** Thin lines that only separate, such as above the controls. Not used to mean anything. */
    divider: '#1c2533',
    /** The soft light around the main button and a right answer; none in the light set. */
    glow: 'rgba(76, 201, 240, 0.45)',
    rightGlow: 'rgba(94, 227, 161, 0.35)',
    /** A right and a wrong answer. Never colour alone: each also has a written label. */
    right: '#5ee3a1',
    wrong: '#ff7b7b',
  },
  light: {
    background: '#f6f8fb',
    text: '#121826',
    textSecondary: '#536177',
    cell: '#ffffff',
    cellBorder: '#7d8a9c',
    accent: '#0a6fb8',
    accentFill: '#d7ecfb',
    surface: '#ffffff',
    outline: '#7d8a9c',
    onAccent: '#ffffff',
    divider: '#e2e7ee',
    glow: undefined,
    rightGlow: undefined,
    right: '#16803c',
    wrong: '#c62828',
  },
} as const;

export type Theme = (typeof colors)['light'] | (typeof colors)['dark'];

/** A soft light around a view, as a style; nothing when the theme has no glow. */
export const glowStyle = (color: string | undefined, radius = 18) =>
  color === undefined ? undefined : { boxShadow: `0 0 ${radius}px ${color}` };
