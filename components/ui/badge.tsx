import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold leading-none",
  {
    variants: {
      variant: {
        neutral: "bg-[#E8F1FA] text-[#0F3D6E]",
        prescribed: "bg-[#FEF3C7] text-[#92400E]",
        dispensed: "bg-[#E0F2FE] text-[#0369A1]",
        given: "bg-[#D1FAE5] text-[#065F46]",
        overdue: "bg-[#FEE2E2] text-[#991B1B]",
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
