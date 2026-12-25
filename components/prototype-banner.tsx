import { PROTOTYPE_NOTICE } from "@/lib/constants";

export function PrototypeBanner() {
  return (
    <div
      role="note"
      className="border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-1.5 text-center text-xs font-medium text-[#92400E]"
    >
      {PROTOTYPE_NOTICE}
    </div>
  );
}
