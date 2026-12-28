import "server-only";

import { Redis } from "@upstash/redis";

let cachedClient: Redis | null | undefined;

export function getRedisClient(): Redis | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cachedClient = null;
    return null;
  }

  cachedClient = new Redis({ url, token });
  return cachedClient;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const value = await client.get<T>(key);
    return value ?? null;
  } catch (err) {
    console.warn("[redis] cacheGet failed:", err instanceof Error ? err.name : "unknown");
    return null;
  }
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSeconds: number,
): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.set(key, value, { ex: Math.max(1, Math.trunc(ttlSeconds)) });
  } catch (err) {
    console.warn("[redis] cacheSet failed:", err instanceof Error ? err.name : "unknown");
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  const client = getRedisClient();
  if (!client || keys.length === 0) return;
  try {
    await client.del(...keys);
  } catch (err) {
    console.warn("[redis] cacheDel failed:", err instanceof Error ? err.name : "unknown");
  }
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  enabled: boolean;
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const client = getRedisClient();
  if (!client) {
    return { allowed: true, count: 0, remaining: limit, enabled: false };
  }
  try {
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, Math.max(1, Math.trunc(windowSeconds)));
    }
    return {
      allowed: count <= limit,
      count,
      remaining: Math.max(0, limit - count),
      enabled: true,
    };
  } catch (err) {
    console.warn("[redis] checkRateLimit failed:", err instanceof Error ? err.name : "unknown");
    return { allowed: true, count: 0, remaining: limit, enabled: false };
  }
}
