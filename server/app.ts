import { createRequestHandler } from "react-router";

declare module "react-router" {
  export interface AppLoadContext {
    cloudflare: {
      env: {
        DB: D1Database;
        IMAGES: R2Bucket;
        OPENROUTER_API_KEY: string;
        ADMIN_EMAILS: string;
        DEV_MODE?: string;
      };
      ctx: ExecutionContext;
    };
  }
}

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async scheduled(event, env, ctx) {
    const { syncModelsFromOpenRouter } = await import("./lib/sync-models");
    ctx.waitUntil(syncModelsFromOpenRouter(env.DB, env.OPENROUTER_API_KEY));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Handle SSE streaming for messages (not through React Router)
    if (
      url.pathname.match(/^\/api\/conversations\/[^/]+\/messages$/) &&
      request.method === "POST"
    ) {
      const { handleMessageStream } = await import("./lib/messages.server");
      return handleMessageStream(request, env);
    }

    return requestHandler(request, {
      cloudflare: { env, ctx },
    });
  },
} satisfies ExportedHandler<{
  DB: D1Database;
  IMAGES: R2Bucket;
  OPENROUTER_API_KEY: string;
  ADMIN_EMAILS: string;
  DEV_MODE?: string;
}>;
