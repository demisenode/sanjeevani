"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Minus, Plus, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  FREQUENCY_PRESETS,
  ROUTE_OPTIONS,
  TIME_HHMM_REGEX,
  formatFoodTiming,
  type FoodTiming,
  type OrderWarning,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

export interface OrderDraftState {
  drugName: string;
  dose: string;
  route: string;
  food: FoodTiming;
  times: string[];
  days: number;
  acknowledged: boolean;
}

export function createDefaultOrderDraft(): OrderDraftState {
  return {
    drugName: "",
    dose: "",
    route: ROUTE_OPTIONS[0],
    food: "after",
    times: [...FREQUENCY_PRESETS.BD],
    days: 5,
    acknowledged: false,
  };
}

const FOOD_PILLS: Array<{ id: FoodTiming; label: string }> = [
  { id: "before", label: "Before food" },
  { id: "after", label: "After food" },
  { id: "any", label: "With or without food" },
];

const QUICK_DAYS = [3, 5, 7, 14] as const;

function detectPreset(times: string[]): keyof typeof FREQUENCY_PRESETS | "CUSTOM" {
  const joined = times.join(",");
  for (const [key, presetTimes] of Object.entries(FREQUENCY_PRESETS) as Array<
    [keyof typeof FREQUENCY_PRESETS, readonly string[]]
  >) {
    if (presetTimes.join(",") === joined) return key;
  }
  return "CUSTOM";
}

function formatISTDateOffset(daysFromToday: number): string {
  const target = new Date(Date.now() + daysFromToday * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(target);
}

interface OrderDraftFormProps {
  bedNumber: string;
  patientName: string;
  draft: OrderDraftState;
  warnings: OrderWarning[];
  fieldErrors: Partial<Record<"drugName" | "dose" | "route" | "times" | "days", string>>;
  formError: string | null;
  formSuccess: string | null;
  submitting: boolean;
  lockedReason?: string | null;
  onChange: (patch: Partial<OrderDraftState>) => void;
  onSubmit: () => void;
}

export function OrderDraftForm({
  bedNumber,
  patientName,
  draft,
  warnings,
  fieldErrors,
  formError,
  formSuccess,
  submitting,
  lockedReason = null,
  onChange,
  onSubmit,
}: OrderDraftFormProps) {
  const [customTime, setCustomTime] = useState("14:00");
  const [customTimeError, setCustomTimeError] = useState<string | null>(null);

  const activePreset = detectPreset(draft.times);
  const totalDoses = draft.times.length * draft.days;
  const lockSave = warnings.length > 0 && !draft.acknowledged;

  function addCustomTime() {
    const val = customTime.trim();
    if (!TIME_HHMM_REGEX.test(val)) {
      setCustomTimeError("Use 24-hour HH:MM (e.g. 08:00 or 20:30).");
      return;
    }
    if (draft.times.includes(val)) {
      setCustomTimeError(`${val} is already added.`);
      return;
    }
    if (draft.times.length >= 8) {
      setCustomTimeError("Maximum 8 dose times per day.");
      return;
    }
    setCustomTimeError(null);
    const nextTimes = [...draft.times, val].sort();
    onChange({ times: nextTimes });
  }

  function removeTime(index: number) {
    if (draft.times.length <= 1) return;
    const nextTimes = draft.times.filter((_, idx) => idx !== index);
    onChange({ times: nextTimes });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
      className="space-y-4"
    >
      {lockedReason ? (
        <div
          role="alert"
          className="enter-rise rounded-[14px] border border-warn-border bg-warn-bg px-4 py-3 text-sm font-semibold text-warn-ink"
        >
          {lockedReason}
        </div>
      ) : null}
      <div className="grid gap-3.5 sm:grid-cols-[1.4fr_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="drugName">Drug name</Label>
          <Input
            id="drugName"
            placeholder="e.g. Paracetamol"
            value={draft.drugName}
            onChange={(e) =>
              onChange({ drugName: e.target.value, acknowledged: false })
            }
            aria-invalid={Boolean(fieldErrors.drugName)}
          />
          {fieldErrors.drugName ? (
            <p className="text-xs font-semibold text-danger-ink">{fieldErrors.drugName}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="dose">Dose &amp; unit</Label>
          <Input
            id="dose"
            placeholder="e.g. 500 mg"
            className="tabular-nums"
            value={draft.dose}
            onChange={(e) => onChange({ dose: e.target.value })}
            aria-invalid={Boolean(fieldErrors.dose)}
          />
          {fieldErrors.dose ? (
            <p className="text-xs font-semibold text-danger-ink">{fieldErrors.dose}</p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <span className="block text-sm font-semibold text-muted-foreground">Route</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Medication route">
          {ROUTE_OPTIONS.map((route) => {
            const pressed = draft.route.toLowerCase() === route.toLowerCase();
            return (
              <button
                key={route}
                type="button"
                aria-pressed={pressed}
                onClick={() => onChange({ route })}
                className={cn(
                  "pressable inline-flex min-h-12 items-center justify-center rounded-full border-[1.5px] px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  pressed
                    ? "border-primary bg-primary text-white"
                    : "prana-hover-surface border-border bg-surface text-ink",
                )}
              >
                {route}
              </button>
            );
          })}
        </div>
        {fieldErrors.route ? (
          <p className="text-xs font-semibold text-danger-ink">{fieldErrors.route}</p>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-muted-foreground">
            Frequency preset &amp; times (24-hour IST)
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Frequency presets">
            {(Object.keys(FREQUENCY_PRESETS) as Array<keyof typeof FREQUENCY_PRESETS>).map(
              (preset) => {
                const pressed = activePreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() =>
                      onChange({ times: [...FREQUENCY_PRESETS[preset]] })
                    }
                    className={cn(
                      "pressable inline-flex min-h-12 items-center justify-center rounded-full border-[1.5px] px-4 text-sm font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      pressed
                        ? "border-primary bg-primary text-white"
                        : "prana-hover-surface border-border bg-surface text-ink",
                    )}
                  >
                    {preset} · {FREQUENCY_PRESETS[preset].length}×/day
                  </button>
                );
              },
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {draft.times.map((time, idx) => (
              <span
                key={time}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] border border-brand/25 bg-primary-soft px-3 font-mono text-sm font-semibold text-brand tabular-nums"
              >
                {time}
                {draft.times.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeTime(idx)}
                    aria-label={`Remove time ${time}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full text-brand hover:bg-primary-soft-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
            ))}

            <input
              id="add-time-in"
              type="text"
              inputMode="numeric"
              maxLength={5}
              pattern="^([01]\d|2[0-3]):[0-5]\d$"
              placeholder="HH:MM"
              aria-label="Add 24-hour dose time"
              value={customTime}
              onChange={(e) => {
                setCustomTime(e.target.value);
                if (customTimeError) setCustomTimeError(null);
              }}
              className="min-h-[42px] w-[92px] rounded-[12px] border-[1.5px] border-border bg-surface px-2.5 text-center font-mono text-base font-semibold text-ink tabular-nums focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <button
              type="button"
              onClick={addCustomTime}
              className="pressable prana-hover-surface inline-flex min-h-[42px] items-center gap-1 rounded-full border-[1.5px] border-border bg-surface px-3.5 text-sm font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Time
            </button>
          </div>

          {customTimeError || fieldErrors.times ? (
            <p className="text-xs font-semibold text-danger-ink">
              {customTimeError ?? fieldErrors.times}
            </p>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-muted-foreground">Food timing</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label="Food timing">
              {FOOD_PILLS.map((food) => {
                const pressed = draft.food === food.id;
                return (
                  <button
                    key={food.id}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => onChange({ food: food.id })}
                    className={cn(
                      "pressable inline-flex min-h-12 items-center justify-center rounded-full border-[1.5px] px-3 text-center text-sm leading-tight font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      pressed
                        ? "border-primary bg-primary text-white"
                        : "prana-hover-surface border-border bg-surface text-ink",
                    )}
                  >
                    {food.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-semibold text-muted-foreground">
              Duration (1–90 days)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-full border border-border bg-canvas p-1">
                <button
                  type="button"
                  aria-label="Decrease duration by 1 day"
                  onClick={() => onChange({ days: Math.max(1, draft.days - 1) })}
                  className="pressable prana-hover-surface grid h-11 w-11 place-items-center rounded-full border border-border bg-surface text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[78px] text-center font-mono text-base font-semibold text-ink tabular-nums">
                  {draft.days} {draft.days === 1 ? "day" : "days"}
                </span>
                <button
                  type="button"
                  aria-label="Increase duration by 1 day"
                  onClick={() => onChange({ days: Math.min(90, draft.days + 1) })}
                  className="pressable prana-hover-surface grid h-11 w-11 place-items-center rounded-full border border-border bg-surface text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {QUICK_DAYS.map((n) => {
                const pressed = draft.days === n;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => onChange({ days: n })}
                    className={cn(
                      "pressable inline-flex min-h-11 items-center justify-center rounded-full border-[1.5px] px-3.5 font-mono text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      pressed
                        ? "border-primary bg-primary text-white"
                        : "prana-hover-surface border-border bg-surface text-ink",
                    )}
                  >
                    {n}d
                  </button>
                );
              })}
            </div>
            {fieldErrors.days ? (
              <p className="text-xs font-semibold text-danger-ink">{fieldErrors.days}</p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-brand/20 bg-primary-soft px-4 py-3 text-sm font-semibold text-brand tabular-nums">
        <span>
          <strong>
            {totalDoses} {totalDoses === 1 ? "dose" : "doses"} total
          </strong>{" "}
          · {draft.times.length}× daily · {draft.route} · {formatFoodTiming(draft.food)}
        </span>
        <span className="font-mono text-xs font-semibold sm:text-sm">
          Ends {formatISTDateOffset(draft.days)} IST · Link expires{" "}
          {formatISTDateOffset(draft.days + 1)}
        </span>
      </div>

      {warnings.length > 0 ? (
        <div
          role="alert"
          className="enter-rise rounded-[16px] border-[1.5px] border-danger-border bg-danger-wash p-4 text-danger-ink"
        >
          <div className="flex items-center gap-2 text-base font-bold">
            <AlertTriangle className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span>
              Blocking check: {warnings.map((w) => w.label).join(" · ")}
            </span>
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
            {warnings.map((w) => (
              <li key={`${w.kind}-${w.label}`}>{w.detail}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-semibold text-danger-ink/90">
            Simple name match (not an interaction checker). Verify before saving this order.
          </p>
          <label className="mt-3 flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[12px] border-[1.5px] border-dashed border-danger-solid bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink">
            <Checkbox
              checked={draft.acknowledged}
              onCheckedChange={(checked) => onChange({ acknowledged: checked === true })}
            />
            <span className="[overflow-wrap:anywhere]">
              I reviewed this warning and confirm saving for Bed {bedNumber}, {patientName}.
            </span>
          </label>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Simple name match (not an interaction checker): no recorded allergy or duplicate order
          conflict.
        </p>
      )}

      {formError ? (
        <div
          role="alert"
          className="enter-rise rounded-[14px] border border-danger-border bg-danger-bg px-4 py-3 text-sm font-semibold text-danger-ink"
        >
          {formError}
        </div>
      ) : null}

      {formSuccess ? (
        <div
          role="status"
          className="enter-rise flex items-center gap-2 rounded-[14px] border border-success-border bg-success-surface px-4 py-3 text-sm font-semibold text-success-ink"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formSuccess}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        <Button
          type="submit"
          size="lg"
          disabled={lockSave || submitting || Boolean(lockedReason)}
          className="w-full sm:w-auto sm:px-7"
        >
          {submitting
            ? "Saving order..."
            : lockedReason
              ? "Order entry locked"
              : lockSave
                ? "Acknowledge warning above"
                : warnings.length > 0
                  ? "Acknowledge & save order"
                  : `Confirm & save for Bed ${bedNumber}`}
        </Button>
      </div>
    </form>
  );
}
