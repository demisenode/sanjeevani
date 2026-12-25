import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5CAD] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-[#0B5CAD] text-white hover:bg-[#084785]",
        secondary: "bg-[#E8F1FA] text-[#0F3D6E] hover:bg-[#D4E6F7]",
        outline: "border-[1.5px] border-[#0B5CAD] bg-white text-[#0B5CAD] hover:bg-[#E8F1FA]",
        ghost: "text-[#0F172A] hover:bg-[#E8F1FA]",
        destructive: "bg-[#B91C1C] text-white hover:bg-[#991B1B]",
      },
      size: {
        default: "min-h-12 px-4 py-2",
        sm: "min-h-10 rounded-lg px-3 text-sm",
        lg: "min-h-14 rounded-xl px-6 text-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = "button", ...props }, ref) => {
    const Comp = asChild ? Slot.Root : "button";
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
