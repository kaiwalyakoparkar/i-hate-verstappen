// The chase camera looks down local +Z, with -X on the driver's right.
export function projectTrack(
  x: number,
  z: number,
  cx: number,
  cz: number,
  scale: number,
  w: number,
  h: number,
) {
  return [w / 2 - (x - cx) * scale, h / 2 - (z - cz) * scale];
}
