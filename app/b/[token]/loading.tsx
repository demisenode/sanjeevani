import { Skeleton } from "@/components/ui/skeleton";

export default function BedsideLoading() {
  return (
    <main
      className="mx-auto min-h-dvh max-w-[540px] space-y-4 bg-canvas px-4 py-6 text-ink"
      aria-busy="true"
      role="status"
      aria-live="polite"
    >
      <p className="sr-only">Loading bedside care guide...</p>
      <div className="paper-card space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-7 w-28 rounded-full" />
        </div>
        <Skeleton className="h-8 w-3/4 rounded-[10px]" />
        <Skeleton className="h-4 w-full rounded-[8px]" />
      </div>
      <div className="paper-card space-y-3 p-5">
        <Skeleton className="h-12 w-full rounded-[14px]" />
        <Skeleton className="h-4 w-5/6 rounded-[8px]" />
        <Skeleton className="h-4 w-2/3 rounded-[8px]" />
      </div>
      <div className="paper-card space-y-3 p-5">
        <Skeleton className="h-6 w-40 rounded-[8px]" />
        <Skeleton className="h-24 w-full rounded-[14px]" />
        <Skeleton className="h-12 w-full rounded-[14px]" />
      </div>
    </main>
  );
}
