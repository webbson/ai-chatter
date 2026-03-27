import type { Route } from "./+types/api.messages";
import { handleMessageStream } from "../../server/lib/messages.server";

// Resource route — no UI component, just handles the SSE POST
export async function action({ request, context }: Route.ActionArgs) {
  return handleMessageStream(request, context.cloudflare.env);
}
