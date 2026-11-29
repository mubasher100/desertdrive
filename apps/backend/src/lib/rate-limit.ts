import type { MedusaRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

type CacheModule = {
  get: <T>(key: string) => Promise<T | null>
  set: (key: string, value: unknown, ttl?: number) => Promise<void>
}

/**
 * The caller's address, from the proxy header Cloudflare and Railway set.
 * Spoofable without a proxy in front, so it only ever drives a rate limit.
 */
export function callerIp(req: MedusaRequest): string {
  const forwarded = req.headers["x-forwarded-for"]
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0]
  return (first || req.socket?.remoteAddress || "unknown").trim()
}

/**
 * Counts this call against a per-caller allowance and says whether it fits.
 * A cache that is down allows the call: a public form must not break because
 * Redis blinked. The address is a cache key for the window and is not stored.
 */
export async function withinRateLimit(req: MedusaRequest, name: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const cache = req.scope.resolve(Modules.CACHE) as CacheModule
    const key = `rate:${name}:${callerIp(req)}`
    const used = (await cache.get<number>(key)) ?? 0
    if (used >= limit) return false
    await cache.set(key, used + 1, windowSeconds)
    return true
  } catch {
    return true
  }
}
