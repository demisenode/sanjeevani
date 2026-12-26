"use client";

import { AlertDialog } from "radix-ui";
import { Clock, Pill, Square } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTimeIST, formatFoodTiming } from "@/lib/orders";
import type { DoctorOrder } from "@/components/doctor-workspace";

interface ActiveOrdersListProps {
  bedNumber: string;
  orders: DoctorOrder[];
  activeCount: number;
  stoppingId: string | null;
  stopDialogOrderId: string | null;
  onStopDialogChange: (orderId: string | null) => void;
  onConfirmStop: (orderId: string, label: string) => void;
}

export function ActiveOrdersList({
  bedNumber,
  orders,
  activeCount,
  stoppingId,
  stopDialogOrderId,
  onStopDialogChange,
  onConfirmStop,
}: ActiveOrdersListProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Active orders on Bed {bedNumber}</CardTitle>
            <CardDescription className="mt-1">
              New or stopped orders mark existing bedside instructions stale automatically.
            </CardDescription>
          </div>
          <Badge variant="neutral" className="font-mono tabular-nums">
            {activeCount} active
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No medication orders yet for this bed.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {orders.map((order) => {
              const isActive = order.status === "prescribed" || order.status === "dispensed";
              const orderLabel = `${order.drug_name} ${order.dose}`;
              return (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border-soft bg-canvas px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold [overflow-wrap:anywhere] text-ink">
                        {orderLabel}
                      </span>
                      {order.status === "prescribed" ? (
                        <Badge variant="prescribed">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Prescribed
                        </Badge>
                      ) : order.status === "dispensed" ? (
                        <Badge variant="dispensed">
                          <Pill className="h-3 w-3" aria-hidden="true" />
                          Dispensed
                        </Badge>
                      ) : order.status === "completed" ? (
                        <Badge variant="given">
                          <Pill className="h-3 w-3" aria-hidden="true" />
                          Completed
                        </Badge>
                      ) : (
                        <Badge variant="overdue">
                          <Square className="h-3 w-3" aria-hidden="true" />
                          Stopped
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums sm:text-sm">
                      {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                      {order.days} {order.days === 1 ? "day" : "days"}
                    </p>
                    <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                      Created {formatDateTimeIST(order.created_at)} IST
                      {order.collected_by_name ? ` · Collected by ${order.collected_by_name}` : ""}
                    </p>
                  </div>

                  {isActive ? (
                    <AlertDialog.Root
                      open={stopDialogOrderId === order.id}
                      onOpenChange={(open) => onStopDialogChange(open ? order.id : null)}
                    >
                      <AlertDialog.Trigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={stoppingId === order.id}
                          className="min-h-[44px] border-danger-border bg-surface px-4 text-xs font-bold text-danger-ink hover:bg-danger-bg"
                        >
                          {stoppingId === order.id ? "Stopping..." : "Stop order"}
                        </Button>
                      </AlertDialog.Trigger>
                      <AlertDialog.Portal>
                        <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
                        <AlertDialog.Content className="dialog-motion prana-shadow-dialog fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-surface p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                          <AlertDialog.Title className="font-display text-xl font-semibold [overflow-wrap:anywhere] text-ink">
                            Stop {orderLabel} for Bed {bedNumber}?
                          </AlertDialog.Title>
                          <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                            Remaining due doses will be cancelled and any approved bedside guide for
                            this bed will be marked stale until re-approved.
                          </AlertDialog.Description>
                          <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                            <AlertDialog.Cancel asChild>
                              <Button type="button" variant="outline" disabled={stoppingId === order.id}>
                                Cancel
                              </Button>
                            </AlertDialog.Cancel>
                            <AlertDialog.Action asChild>
                              <Button
                                type="button"
                                variant="destructive"
                                disabled={stoppingId === order.id}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onConfirmStop(order.id, orderLabel);
                                }}
                              >
                                {stoppingId === order.id ? "Stopping..." : "Stop order"}
                              </Button>
                            </AlertDialog.Action>
                          </div>
                        </AlertDialog.Content>
                      </AlertDialog.Portal>
                    </AlertDialog.Root>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
