import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding font-bold whitespace-nowrap transition-all outline-none select-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-ring active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-button hover:bg-primary/90",
        outline:
          "border-input bg-card text-foreground hover:bg-muted aria-expanded:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/90",
        ghost: "text-foreground hover:bg-muted aria-expanded:bg-muted",
        destructive:
          "border-destructive/40 bg-card text-destructive hover:bg-destructive-tint focus-visible:border-destructive focus-visible:ring-destructive-tint",
        link: "h-auto! px-0! text-primary underline-offset-4 hover:underline",
        dashed:
          "border-dashed border-input bg-transparent text-accent-foreground hover:bg-accent",
      },
      size: {
        default: "h-12 gap-2 px-5 text-body",
        xs: "h-8 gap-1 px-3 py-3 text-caption [&_svg:not([class*='size-'])]:size-4",
        sm: "h-10 gap-1.5 px-3.5 py-4 text-body-sm [&_svg:not([class*='size-'])]:size-4",
        md: "h-11 gap-2 px-4 py-5 text-body-sm",
        lg: "h-13 gap-2 px-6 py-6 text-body-lg",
        icon: "size-11",
        "icon-xs": "size-8 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-10",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
