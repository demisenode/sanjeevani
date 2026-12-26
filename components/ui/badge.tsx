import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center rounded-full px-3 py-1 text-xs leading-none font-semibold [overflow-wrap:anywhere]",
  {
    variants: {
      variant: {
        neutral: "bg-primary-soft text-brand",
        prescribed: "bg-warn-bg text-warn-ink",
        dispensed: "bg-info-bg text-info-ink",
        given: "bg-success-bg text-success-ink",
        overdue: "bg-danger-bg text-danger-ink",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
