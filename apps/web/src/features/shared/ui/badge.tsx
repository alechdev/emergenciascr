import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-transparent font-medium whitespace-nowrap transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3 [button,a&]:cursor-pointer [button,a&]:pointer-coarse:after:absolute [button,a&]:pointer-coarse:after:size-full [button,a&]:pointer-coarse:after:min-h-11 [button,a&]:pointer-coarse:after:min-w-11",
  {
    defaultVariants: {
      size: "default",
      variant: "default"
    },
    variants: {
      size: {
        default:
          "h-5.5 min-w-5.5 px-[calc(--spacing(1)-1px)] text-sm sm:h-4.5 sm:min-w-4.5 sm:text-xs",
        lg: "h-6.5 min-w-6.5 px-[calc(--spacing(1.5)-1px)] text-base sm:h-5.5 sm:min-w-5.5 sm:text-sm",
        sm: "h-5 min-w-5 rounded-[calc(var(--radius-sm)-2px)] px-[calc(--spacing(1)-1px)] text-xs sm:h-4 sm:min-w-4 sm:text-[.625rem]"
      },
      variant: {
        default:
          "bg-primary bg-linear-to-b from-white/14 to-transparent text-primary-foreground shadow-(--shadow-tactile-primary) [button,a&]:hover:bg-primary/90",
        destructive:
          "bg-destructive bg-linear-to-b from-white/12 to-transparent text-white shadow-(--shadow-tactile-destructive) [button,a&]:hover:bg-destructive/90",
        error: "bg-destructive/10 text-destructive-foreground dark:bg-destructive/18",
        info: "bg-info/10 text-info-foreground dark:bg-info/18",
        outline:
          "border-input bg-card bg-linear-to-b from-white/[0.04] to-transparent shadow-(--shadow-tactile) [button,a&]:hover:bg-accent/60",
        secondary:
          "border-border/60 bg-secondary bg-linear-to-b from-white/[0.05] to-transparent text-secondary-foreground shadow-(--shadow-tactile) [button,a&]:hover:bg-secondary/90",
        success: "bg-success/10 text-success-foreground dark:bg-success/18",
        warning: "bg-warning/10 text-warning-foreground dark:bg-warning/18"
      }
    }
  }
);

interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
}

function Badge({ className, variant, size, render, ...props }: BadgeProps) {
  const defaultProps = {
    className: cn(badgeVariants({ className, size, variant })),
    "data-slot": "badge"
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render
  });
}

export { Badge, badgeVariants };
