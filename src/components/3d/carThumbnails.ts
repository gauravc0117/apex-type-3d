import type { Vehicle } from '../../types/game';

/**
 * Returns pre-baked transparent studio-lit 3D PNG thumbnail URLs generated from
 * each car's real GLB/FBX model, avoiding redundant runtime WebGL contexts.
 */
export function getCarThumbnailsMap(vehicles: Vehicle[]): Record<string, string> {
  const out: Record<string, string> = {};
  vehicles.forEach((v) => {
    out[v.id] = `/thumbnails/${v.id}.png`;
  });
  return out;
}
