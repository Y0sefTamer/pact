// Minimal Upstash Redis client over the REST API (no SDK, no connection pool):
// one `fetch` per call, which is exactly what a serverless runtime wants.
//
// Only the commands the social store needs are used. Errors carry the command
// name and nothing else - never the token, never a value.
const TIMEOUT_MS = 5_000;

export interface RedisConfig {
  url: string;
  token: string;
}

export type RedisArg = string | number;
export type RedisCommand = [string, ...RedisArg[]];

/** The Upstash env pair, or null when the local file store should be used. */
export function redisConfig(): RedisConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

export const hasRedis = (): boolean => redisConfig() !== null;

interface UpstashReply {
  result?: unknown;
  error?: string;
}

async function post(config: RedisConfig, path: string, body: unknown): Promise<UpstashReply[]> {
  let response: Response;
  try {
    response = await fetch(`${config.url}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`Upstash request failed: ${(error as Error).message}`);
  }

  if (!response.ok) {
    throw new Error(`Upstash returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  const replies = Array.isArray(payload) ? (payload as UpstashReply[]) : [payload as UpstashReply];
  return replies;
}

function unwrap(replies: UpstashReply[], command: string): unknown {
  const reply = replies[0];
  if (!reply) throw new Error(`Upstash returned no reply to ${command}`);
  if (reply.error) throw new Error(`Upstash rejected ${command}: ${reply.error}`);
  return reply.result ?? null;
}

/** One command. */
export async function redis<T = unknown>(command: RedisCommand): Promise<T> {
  const config = redisConfig();
  if (!config) throw new Error("Upstash Redis isn't configured.");
  return unwrap(await post(config, "/", command), command[0]) as T;
}

/**
 * Several commands in one round trip. Used where the order matters (write then
 * trim) - it is a pipeline, so it is not a transaction.
 */
export async function redisPipeline(commands: RedisCommand[]): Promise<unknown[]> {
  const config = redisConfig();
  if (!config) throw new Error("Upstash Redis isn't configured.");
  if (commands.length === 0) return [];
  const replies = await post(config, "/pipeline", commands);
  return replies.map((reply, index) => {
    if (reply.error) throw new Error(`Upstash rejected ${commands[index]?.[0] ?? "command"}: ${reply.error}`);
    return reply.result ?? null;
  });
}
