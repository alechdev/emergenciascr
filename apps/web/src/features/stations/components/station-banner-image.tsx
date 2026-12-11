interface StationBannerImageProps {
  src: string;
  alt: string;
  className?: string;
  variant?: "responsive" | "mobile";
  loading?: "lazy" | "eager";
  decoding?: "async" | "sync" | "auto";
}

function buildMobileVariantUrl(src: string): string {
  if (src.endsWith(".webp") && !src.endsWith("-mobile.webp")) {
    return `${src.slice(0, -5)}-mobile.webp`;
  }
  return src.includes("?") ? `${src}&variant=mobile` : `${src}?variant=mobile`;
}

export function StationBannerImage({
  src,
  alt,
  className,
  variant = "responsive",
  loading,
  decoding
}: StationBannerImageProps) {
  const mobileSrc = buildMobileVariantUrl(src);

  if (variant === "mobile") {
    return (
      <img
        src={mobileSrc}
        alt={alt}
        className={className}
        loading={loading}
        decoding={decoding}
      />
    );
  }

  return (
    <picture className="block h-full w-full">
      <source
        media="(max-width: 639px)"
        srcSet={mobileSrc}
      />
      <img
        src={src}
        alt={alt}
        className={className}
        loading={loading}
        decoding={decoding}
      />
    </picture>
  );
}
