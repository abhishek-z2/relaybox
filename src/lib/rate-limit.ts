import { redis } from "./redis.js";

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])

local time = redis.call('TIME')
local now_ms = tonumber(time[1]) * 1000
  + math.floor(tonumber(time[2]) / 1000)

local window_id = math.floor(now_ms / window_ms)
local elapsed_ms = now_ms - (window_id * window_ms)

local stored_window = tonumber(
  redis.call('HGET', key, 'window') or '-1'
)

local current_count = 0
local previous_count = 0
local rotate_window = false

if stored_window == window_id then
  current_count = tonumber(
    redis.call('HGET', key, 'current') or '0'
  )
  previous_count = tonumber(
    redis.call('HGET', key, 'previous') or '0'
  )

elseif stored_window == window_id - 1 then
  previous_count = tonumber(
    redis.call('HGET', key, 'current') or '0'
  )
  rotate_window = true

else
  rotate_window = true
end

-- Evaluate the candidate request before modifying the counter.
local candidate_count = current_count + 1

local estimated_count = candidate_count
  + previous_count * ((window_ms - elapsed_ms) / window_ms)

local allowed = 0

if estimated_count <= limit then
  allowed = 1

  if rotate_window then
    redis.call('HSET', key,
      'window', window_id,
      'current', candidate_count,
      'previous', previous_count
    )
  else
    redis.call('HINCRBY', key, 'current', 1)
  end
end

redis.call('PEXPIRE', key, window_ms * 2)

return {
  allowed,
  candidate_count,
  previous_count,
  elapsed_ms
}
`;

interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  estimatedCount: number;
}

export async function consumeRateLimit(
  apiKeyId: string,
  limit = 100,
  windowMs = 60_000,
): Promise<RateLimitResult> {
  const key = `relaybox:rate-limit:${apiKeyId}`;

  const result = await redis.eval(SLIDING_WINDOW_SCRIPT, {
    keys: [key],
    arguments: [String(limit), String(windowMs)],
  });

  const [allowed, currentCount, previousCount, elapsedMs] = result as number[];

  const previousWeight = previousCount * ((windowMs - elapsedMs) / windowMs);

  const effectiveCurrentCount = allowed === 1 ? currentCount : currentCount - 1;

  const estimatedCount = effectiveCurrentCount + previousWeight;

  return {
    allowed: allowed === 1,
    limit,
    remaining: Math.max(0, Math.floor(limit - estimatedCount)),
    estimatedCount,
  };
}
