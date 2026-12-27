"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BedDouble, LayoutDashboard, ShieldAlert, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/staff", label: "Staff", icon: Users },
  { href: "/admin/beds", label: "Wards & beds", icon: BedDouble },
  { href: "/admin/audit", label: "Audit & controls", icon: ShieldAlert },
] as const;

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Admin sections"
      className="mb-5 flex flex-wrap gap-2 rounded-[18px] border border-border-soft bg-surface p-1.5"
    >
      {ITEMS.map((item) => {
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "pressable inline-flex min-h-[48px] items-center gap-2 rounded-[14px] px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active
                ? "bg-primary-soft text-brand"
                : "text-muted-foreground hover:bg-canvas hover:text-ink",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
