"use client";

import type { ComponentType } from "react";
import { Tabs } from "radix-ui";
import { cn } from "@/lib/utils";

export interface SectionTabItem<T extends string = string> {
  value: T;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  count?: number;
  alert?: boolean;
}

interface SectionTabsProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  items: readonly SectionTabItem<T>[];
  ariaLabel: string;
  className?: string;
}

export function SectionTabs<T extends string>({
  value,
  onValueChange,
  items,
  ariaLabel,
  className,
}: SectionTabsProps<T>) {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onValueChange(next as T)}>
      <Tabs.List
        aria-label={ariaLabel}
        className={cn(
          "flex flex-wrap gap-1.5 rounded-[18px] border border-border-soft bg-surface p-1.5",
          className,
        )}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.value === value;
          return (
            <Tabs.Trigger
              key={item.value}
              value={item.value}
              className={cn(
                "pressable inline-flex min-h-[44px] items-center gap-2 rounded-[14px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                active
                  ? "bg-primary-soft text-brand"
                  : "text-muted-foreground hover:bg-canvas hover:text-ink",
              )}
            >
              {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
              <span>{item.label}</span>
              {typeof item.count === "number" ? (
                <span
                  className={cn(
                    "inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums",
                    item.alert
                      ? "bg-danger-bg text-danger-ink"
                      : active
                        ? "bg-surface text-brand"
                        : "bg-canvas text-muted-foreground",
                  )}
                >
                  {item.count}
                </span>
              ) : null}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
    </Tabs.Root>
  );
}
