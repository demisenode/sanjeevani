import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-[10px] border border-border bg-surface px-3.5 py-2 text-base text-ink transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger-solid aria-invalid:ring-danger-solid/20",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
