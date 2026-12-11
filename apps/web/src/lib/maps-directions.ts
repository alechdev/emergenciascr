function isAppleDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(navigator.userAgent)) {
    return true;
  }
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/**
 * Returns an Apple Maps Universal Link on Apple devices (iOS, iPadOS, macOS)
 * and defaults/falls back to a Google Maps directions URL everywhere else.
 */
export function getDirectionsUrl(lat: number, lng: number, label: string): string {
  if (isAppleDevice()) {
    return `https://maps.apple.com/?daddr=${lat},${lng}&q=${encodeURIComponent(label)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
