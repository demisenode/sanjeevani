"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type RealtimeTable =
  | "medication_orders"
  | "dose_events"
  | "clinical_notes"
  | "questions"
  | "bedside_instructions";

export function useRealtimeRefresh(tables: RealtimeTable[], channelName: string): boolean {
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const tableKey = tables.join(",");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const list = tableKey.split(",").filter(Boolean) as RealtimeTable[];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const triggerRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        router.refresh();
      }, 150);
    };

    let channel = supabase.channel(channelName);
    for (const table of list) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        triggerRefresh,
      );
    }

    channel.subscribe((status) => {
      setConnected(status === "SUBSCRIBED");
    });

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelName, router, tableKey]);

  return connected;
}
