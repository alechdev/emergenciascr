import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-sm bg-muted after:pointer-events-none after:absolute after:inset-0 after:-translate-x-full after:animate-skeleton after:bg-linear-to-r after:from-transparent after:via-white/64 after:to-transparent dark:after:via-white/6",
        className
      )}
      data-slot="skeleton"
      {...props}
    />
  );
}

export { Skeleton };
