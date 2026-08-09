/**
 * Colour measurement, in the two units that matter for a theme.
 *
 * Contrast ratio answers "can this be read", and is the one WCAG defines. Delta E
 * answers "would a person call these two colours different", which sRGB distance
 * does not: #000080 and #000090 are twenty apart in blue and indistinguishable,
 * while #808000 and #809000 are twenty apart in green and plainly not the same.
 * A deck of themes that differ needs the second measure to say so.
 */

export function channels(hex) {
  const value = String(hex).replace("#", "");
  return [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
}

/** WCAG relative luminance: gamma-expanded, unlike a plain weighted average. */
export function relativeLuminance(hex) {
  const [r, g, b] = channels(hex)
    .map((value) => value / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG ratio, from 1 (identical) to 21 (black on white). */
export function contrastRatio(one, two) {
  const a = relativeLuminance(one);
  const b = relativeLuminance(two);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** CIE L*a*b* under D65, the space Delta E is defined in. */
export function rgbToLab(hex) {
  const [r, g, b] = channels(hex)
    .map((value) => value / 255)
    .map((value) => (value > 0.04045 ? ((value + 0.055) / 1.055) ** 2.4 : value / 12.92));
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const degrees = (radians) => (radians * 180) / Math.PI;
const radians = (value) => (value * Math.PI) / 180;

/**
 * CIEDE2000. Roughly: below 1 no one can tell, around 2 a careful eye can, above
 * 10 nobody would call them the same colour, above 25 they are unrelated.
 */
export function deltaE(one, two) {
  const [L1, a1, b1] = rgbToLab(one);
  const [L2, a2, b2] = rgbToLab(two);

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const meanC = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(meanC ** 7 / (meanC ** 7 + 25 ** 7)));

  const ap1 = a1 * (1 + G);
  const ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1);
  const Cp2 = Math.hypot(ap2, b2);

  const hue = (a, b) => {
    if (a === 0 && b === 0) return 0;
    const value = degrees(Math.atan2(b, a));
    return value < 0 ? value + 360 : value;
  };
  const hp1 = hue(ap1, b1);
  const hp2 = hue(ap2, b2);

  const dL = L2 - L1;
  const dC = Cp2 - Cp1;
  let dh = 0;
  if (Cp1 * Cp2 !== 0) {
    dh = hp2 - hp1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin(radians(dh) / 2);

  const meanL = (L1 + L2) / 2;
  const meanCp = (Cp1 + Cp2) / 2;
  let meanHp = hp1 + hp2;
  if (Cp1 * Cp2 !== 0) {
    if (Math.abs(hp1 - hp2) > 180) meanHp += hp1 + hp2 < 360 ? 360 : -360;
    meanHp /= 2;
  }

  const T = 1
    - 0.17 * Math.cos(radians(meanHp - 30))
    + 0.24 * Math.cos(radians(2 * meanHp))
    + 0.32 * Math.cos(radians(3 * meanHp + 6))
    - 0.2 * Math.cos(radians(4 * meanHp - 63));

  const Sl = 1 + (0.015 * (meanL - 50) ** 2) / Math.sqrt(20 + (meanL - 50) ** 2);
  const Sc = 1 + 0.045 * meanCp;
  const Sh = 1 + 0.015 * meanCp * T;
  const Rt = -2
    * Math.sqrt(meanCp ** 7 / (meanCp ** 7 + 25 ** 7))
    * Math.sin(radians(60 * Math.exp(-(((meanHp - 275) / 25) ** 2))));

  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

/**
 * How far apart two palettes are: the mean distance between the slots that carry
 * a theme's identity.
 *
 * Slots 0 and 8 are excluded. They are the terminal's black and its border tone,
 * both of which sit close to the background in every theme by design, so averaging
 * them in rewards a theme for a colour it did not choose.
 */
export function paletteDistance(one, two) {
  const slots = one.map((_, index) => index).filter((index) => index !== 0 && index !== 8);
  const total = slots.reduce((sum, index) => sum + deltaE(one[index], two[index]), 0);
  return total / slots.length;
}
