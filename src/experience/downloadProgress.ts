export function downloadPercent(event: Pick<ProgressEvent, 'lengthComputable' | 'loaded' | 'total'>): number | null {
  if (!event.lengthComputable || event.total <= 0) return null;
  return Math.min(100, Math.max(0, Math.floor(event.loaded / event.total * 100)));
}
