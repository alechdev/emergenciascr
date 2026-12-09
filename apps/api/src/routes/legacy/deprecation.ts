export function deprecationHeaders(successor: string): Record<string, string> {
  return {
    Deprecation: "true",
    Link: `<${successor}>; rel="successor-version"`
  };
}
