// Standalone shim for "@hatch/space-sdk/client": the React Query
// client, the typed action RPC client, the safe-area scrim, and the
// failure-notice hook. Rewritten from the call sites in client/src;
// not the Muse SDK.

import { QueryClient } from "@tanstack/react-query";
import type { ZodType } from "zod";

// No server push outside Muse: poll every 15s so entries filed by an
// agent over MCP show up in an open tab without a manual refresh.
export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchInterval: 15_000,
      refetchOnWindowFocus: true,
    },
  },
});

let failureNoticeText: (() => string) | null = null;

export function setFailureNoticeText(fn: () => string): void {
  failureNoticeText = fn;
}

type ActionLike = {
  request: ZodType<unknown>;
  response: ZodType<unknown>;
};

export type ApiRequest<
  T extends Record<string, ActionLike>,
  K extends keyof T,
> = T[K]["request"] extends ZodType<infer R> ? R : never;

export type ApiResponse<
  T extends Record<string, ActionLike>,
  K extends keyof T,
> = T[K]["response"] extends ZodType<infer R> ? R : never;

export function createActionClient<T extends Record<string, ActionLike>>() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        return async (args: unknown = {}) => {
          let res: Response;
          try {
            res = await fetch("./actions", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: prop, args }),
            });
          } catch {
            throw new Error(
              failureNoticeText?.() ?? "Network error, please retry.",
            );
          }
          const body = (await res.json().catch(() => null)) as {
            ok?: boolean;
            data?: unknown;
            error?: string;
          } | null;
          if (!res.ok || !body?.ok) {
            throw new Error(body?.error ?? `Request failed (${res.status})`);
          }
          return body.data;
        };
      },
    },
  ) as {
    [K in keyof T]: (
      args: ApiRequest<T, K>,
    ) => Promise<ApiResponse<T, K>>;
  };
}

export function SafeAreaTopScrim({
  backgroundColor,
}: {
  backgroundColor?: string;
}) {
  return (
    <div
      aria-hidden
      style={{
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor,
      }}
    />
  );
}
