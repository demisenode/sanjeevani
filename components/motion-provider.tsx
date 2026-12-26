"use client";

import { MotionConfig } from "motion/react";

export const PRANA_SPRING = {
  type: "spring" as const,
  duration: 0.42,
  bounce: 0.06,
};

export const PRANA_EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const PRANA_EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
