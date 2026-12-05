/** Keep a measured floating surface inside the available viewport. */
export function fitSurface(anchor: { left: number; top: number; bottom: number }, size: { width: number; height: number }, viewport: { width: number; height: number }, gap = 12): { left: number; top: number } {
  const left = Math.max(gap, Math.min(anchor.left, viewport.width - size.width - gap));
  const below = anchor.bottom + 8;
  const top = below + size.height <= viewport.height - gap ? below : Math.max(gap, Math.min(anchor.top - size.height - 8, viewport.height - size.height - gap));
  return { left, top };
}
