import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs leading-tight font-semibold [overflow-wrap:anywhere]",
  {
    variants: {
      variant: {
        neutral: "border border-border bg-surface text-muted-foreground",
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
