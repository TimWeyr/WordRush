export const LASER_FALLBACK = '#4a90e2';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export interface PaintSource {
  colorPrimary: string;
  colorAccent: string;
  backgroundGradient: string[];
  laserColor?: string;
}

export interface ColorFamily {
  accent: string;
  sky: [string, string];
  laser: string;
}

export function normalizeHex(input: string): string {
  const value = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  if (/^#[0-9a-f]{3}$/.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return value;
}

export function colorInputValue(input: string | undefined, fallback = '#2196f3'): string {
  const hex = normalizeHex(input || '');
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : fallback;
}

export function sameColor(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return normalizeHex(a) === normalizeHex(b);
}

export function sameGradient(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (!a || !b || a.length === 0 || b.length === 0) return false;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (!sameColor(a[index], b[index])) return false;
  }
  return true;
}

export function rgbOf(input: string): Rgb | null {
  const hex = normalizeHex(input);
  if (!/^#[0-9a-f]{6}$/.test(hex)) return null;
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

export function contrastRatio(foreground: string, background: string): number | null {
  const fg = rgbOf(foreground);
  const bg = rgbOf(background);
  if (!fg || !bg) return null;
  const channel = (value: number) => {
    const scaled = value / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (rgb: Rgb) => 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  const lighter = Math.max(luminance(fg), luminance(bg));
  const darker = Math.min(luminance(fg), luminance(bg));
  return (lighter + 0.05) / (darker + 0.05);
}

export function toHsl(input: string): Hsl | null {
  const rgb = rgbOf(input);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue: number;
  if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return { h: hue * 60, s, l };
}

export function fromHsl(h: number, s: number, l: number): string {
  const safeH = Number.isFinite(h) ? h : 0;
  const sat = clamp01(Number.isFinite(s) ? s : 0);
  const light = clamp01(Number.isFinite(l) ? l : 0);
  const hue = ((safeH % 360) + 360) % 360;
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const match = light - chroma / 2;
  let r: number;
  let g: number;
  let b: number;
  if (hue < 60) [r, g, b] = [chroma, x, 0];
  else if (hue < 120) [r, g, b] = [x, chroma, 0];
  else if (hue < 180) [r, g, b] = [0, chroma, x];
  else if (hue < 240) [r, g, b] = [0, x, chroma];
  else if (hue < 300) [r, g, b] = [x, 0, chroma];
  else [r, g, b] = [chroma, 0, x];
  const byte = (channel: number) => Math.round(clamp01(channel + match) * 255).toString(16).padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

export function familyFrom(primary: string): ColorFamily {
  const hsl = toHsl(primary) ?? { h: 210, s: 0.62, l: 0.5 };
  return {
    accent: fromHsl(hsl.h, Math.min(1, hsl.s + 0.04), Math.min(0.82, hsl.l + 0.16)),
    sky: [
      fromHsl(hsl.h, Math.min(1, hsl.s), Math.max(0.08, hsl.l - 0.28)),
      fromHsl((hsl.h + 14) % 360, Math.min(1, hsl.s * 0.9), Math.max(0.04, hsl.l - 0.4)),
    ],
    laser: fromHsl(hsl.h, Math.max(0.4, hsl.s), Math.min(0.8, hsl.l + 0.24)),
  };
}

export function rotateHue(input: string, degrees: number): string {
  const hsl = toHsl(input);
  if (!hsl) return input;
  return fromHsl(hsl.h + degrees, hsl.s, hsl.l);
}

export function roleColors(primary: string, accent: string): { base: string; correct: string; distractor: string } {
  return {
    base: primary,
    correct: accent,
    distractor: rotateHue(accent, 150),
  };
}

export function themePalette(primary: string, accent: string, laser?: string): string[] {
  const family = familyFrom(primary);
  const roles = roleColors(primary, accent);
  return [primary, accent, family.sky[0], family.sky[1], laser || family.laser, roles.distractor];
}

export function resolvedLaser(themeLaser?: string, universeLaser?: string): string {
  return themeLaser || universeLaser || LASER_FALLBACK;
}

export function warmth(input: string): number | null {
  const hsl = toHsl(input);
  if (!hsl) return null;
  // Achromatic colors (white, black, neutral gray) have no hue warmth
  if (hsl.s < 0.1 || hsl.l < 0.05 || hsl.l > 0.95) return null;
  const delta = Math.abs(((hsl.h - 25) % 360 + 360) % 360);
  return 180 - Math.min(delta, 360 - delta);
}

export function isWarmer(a: string, b: string): boolean {
  const left = warmth(a);
  const right = warmth(b);
  if (left === null || right === null) return false;
  return left > right + 8;
}

export function paintPrimary<T extends PaintSource>(current: T, primary: string, parent?: PaintSource | null): T {
  const next: T = { ...current, colorPrimary: primary };
  // Do not clobber sibling colors while the user is mid-typing an incomplete hex string
  if (!toHsl(primary)) return next;

  const before = familyFrom(current.colorPrimary);
  const after = familyFrom(primary);
  if (follows(current.colorAccent, before.accent, parent?.colorAccent)) next.colorAccent = after.accent;
  if (
    sameGradient(current.backgroundGradient, before.sky)
    || (parent ? sameGradient(current.backgroundGradient, parent.backgroundGradient) : false)
  ) {
    next.backgroundGradient = [after.sky[0], after.sky[1]];
  }
  // Preserve laserColor inheritance (undefined) when a parent level exists
  if (!(parent && !current.laserColor) && follows(current.laserColor, before.laser, parent?.laserColor)) {
    next.laserColor = after.laser;
  }
  return next;
}

function follows(value: string | undefined, familyValue: string, parentValue?: string): boolean {
  if (!value) return true;
  if (sameColor(value, familyValue)) return true;
  return parentValue ? sameColor(value, parentValue) : false;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
