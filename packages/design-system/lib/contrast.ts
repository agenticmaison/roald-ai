// WCAG 2 contrast for the colour formats used in styles/globals.css:
// `oklch(L C H)` and `#rrggbb`.

type Rgb = readonly [number, number, number];

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const oklchToLinearSrgb = (l: number, c: number, h: number): Rgb => {
  const hue = (h * Math.PI) / 180;
  const a = c * Math.cos(hue);
  const b = c * Math.sin(hue);
  const l_ = (l + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const m_ = (l - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const s_ = (l - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
  return [
    clamp(4.076_741_662_1 * l_ - 3.307_711_591_3 * m_ + 0.230_969_929_2 * s_),
    clamp(-1.268_438_004_6 * l_ + 2.609_757_401_1 * m_ - 0.341_319_396_5 * s_),
    clamp(-0.004_196_086_3 * l_ - 0.703_418_614_7 * m_ + 1.707_614_701 * s_),
  ];
};

const srgbChannelToLinear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const OKLCH = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/;
const HEX = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i;

export const toLinearSrgb = (color: string): Rgb => {
  const value = color.trim();
  const oklch = OKLCH.exec(value);
  if (oklch) {
    return oklchToLinearSrgb(
      Number(oklch[1]),
      Number(oklch[2]),
      Number(oklch[3])
    );
  }
  const hex = HEX.exec(value);
  if (hex) {
    return [
      srgbChannelToLinear(Number.parseInt(hex[1], 16)),
      srgbChannelToLinear(Number.parseInt(hex[2], 16)),
      srgbChannelToLinear(Number.parseInt(hex[3], 16)),
    ];
  }
  throw new Error(`Unsupported colour: ${color}`);
};

export const relativeLuminance = (color: string) => {
  const [r, g, b] = toLinearSrgb(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: string, b: string) => {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

// Reads the custom properties declared directly in a CSS block such as
// `:root { ... }` or `.brand-bar { ... }`.
export const readTokens = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    throw new Error(`No ${selector} block`);
  }
  const body = css.slice(start, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
};
