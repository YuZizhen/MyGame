type Point = { x: number; y: number };

// First distance along a normalized ray at which the projectile touches the target.
export function crystalContactDistance(origin: Point, direction: Point, center: Point, radius: number): number {
  const x = center.x - origin.x;
  const y = center.y - origin.y;
  const forward = x * direction.x + y * direction.y;
  const lateralSquared = x * x + y * y - forward * forward;
  const radiusSquared = radius * radius;
  if (lateralSquared > radiusSquared) return Infinity;
  const halfChord = Math.sqrt(radiusSquared - lateralSquared);
  return forward + halfChord < 0 ? Infinity : Math.max(0, forward - halfChord);
}
