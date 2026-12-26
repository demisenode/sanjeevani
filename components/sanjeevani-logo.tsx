import { cn } from "@/lib/utils";

interface SanjeevaniLogoProps {
  className?: string;
  tileClassName?: string;
  variant?: "tulsi" | "white" | "tile";
}

/** Concept A ("Interlock S") brand mark for Sanjeevani, using currentColor. */
export function SanjeevaniLogo({
  className,
  tileClassName,
  variant = "tulsi",
}: SanjeevaniLogoProps) {
  const svg = (
    <svg
      viewBox="0 0 256 256"
      fill="currentColor"
      className={cn(
        "shrink-0",
        variant === "tile" ? "h-6 w-6 text-white" : variant === "white" ? "h-8 w-8 text-white" : "h-8 w-8 text-brand",
        className,
      )}
      aria-hidden="true"
    >
      <path d="M188 28 H104 A44 44 0 0 0 60 72 V76 A44 44 0 0 0 104 120 H152 A18 18 0 0 0 152 84 H104 A8 8 0 0 1 96 76 V72 A8 8 0 0 1 104 64 H188 A18 18 0 0 0 188 28 Z" />
      <path d="M68 228 H152 A44 44 0 0 0 196 184 V180 A44 44 0 0 0 152 136 H104 A18 18 0 0 0 104 172 H152 A8 8 0 0 1 160 180 V184 A8 8 0 0 1 152 192 H68 A18 18 0 0 0 68 228 Z" />
    </svg>
  );

  if (variant === "tile") {
    return (
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand text-white",
          tileClassName,
        )}
      >
        {svg}
      </div>
    );
  }

  return svg;
}
