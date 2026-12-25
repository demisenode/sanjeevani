import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-none",
  {
    variants: {
      variant: {
        neutral: "bg-[#E6F1F0] text-[#102A2E]",
        prescribed: "bg-[#FEF3C7] text-[#92400E]",
        dispensed: "bg-[#DBEAFE] text-[#1E40AF]",
        given: "bg-[#DCFCE7] text-[#166534]",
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
