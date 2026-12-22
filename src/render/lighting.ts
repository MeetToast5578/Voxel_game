import type * as THREE from 'three';

/** Brightness (0..1) of a light level (0..1): dark falls off quickly. The terrain shader uses the same curve. */
export const lightCurve = (level: number): number => level * (0.35 + 0.65 * level);

/** Colour of light from the sky for a sun height (-1..1): cool under the moon, golden at dusk, neutral by day. */
export function skyTint(sunY: number, cloud: number, out: THREE.Color): THREE.Color {
  const night = Math.min(1, Math.max(0, (0.05 - sunY) / 0.25));
  const dusk = Math.max(0, 1 - Math.abs(sunY - 0.05) / 0.3) * (1 - cloud) * (1 - night);
  return out.setRGB(1 - 0.05 * night + 0.16 * dusk, 1 + 0.25 * night - 0.04 * dusk, 1 + 0.9 * night - 0.24 * dusk);
}
