"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type RealtimeTable =
  | "medication_orders"
  | "dose_events"
  | "clinical_notes"
  | "questions"
  | "bedside_instructions"
  | "admissions"
  | "ward_beds"
  | "patient_documents"
  | "patient_document_versions"
  | "reception_queries";

export type RealtimeStatus = "connecting" | "connected" | "error";

export function useRealtimeStatus(
  tables: readonly RealtimeTable[],
  channelName: string,
): RealtimeStatus {
  const router = useRouter();
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const tableKey = tables.join(",");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const list = tableKey.split(",").filter(Boolean) as RealtimeTable[];
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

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

    channel.subscribe((channelStatus) => {
      if (!active) return;
      if (channelStatus === "SUBSCRIBED") {
        setStatus("connected");
      } else if (
        channelStatus === "CHANNEL_ERROR" ||
        channelStatus === "TIMED_OUT" ||
        channelStatus === "CLOSED"
      ) {
        setStatus("error");
      }
    });

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelName, router, tableKey]);

  return status;
}

export function useRealtimeRefresh(
  tables: readonly RealtimeTable[],
  channelName: string,
): boolean {
  return useRealtimeStatus(tables, channelName) === "connected";
}
