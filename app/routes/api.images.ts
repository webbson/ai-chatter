import type { Route } from "./+types/api.images";
import { getUser } from "../../server/lib/auth.server";
import { getConversationById } from "../../server/db/queries";

// Validate image key format: {ULID}/{ULID}/{filename}.{ext}
const IMAGE_KEY_PATTERN = /^[A-Z0-9]{26}\/[A-Z0-9]{26}\/[a-z0-9]+\.[a-z]+$/;

// Resource route for serving images from R2
export async function loader({ request, context }: Route.LoaderArgs) {
  const { DB, ADMIN_EMAILS, IMAGES } = context.cloudflare.env;
  const user = await getUser(DB, ADMIN_EMAILS, request, !!context.cloudflare.env.DEV_MODE);

  const url = new URL(request.url);
  const key = url.pathname.replace("/api/images/", "");

  if (!IMAGE_KEY_PATTERN.test(key)) {
    throw new Response("Invalid image key", { status: 400 });
  }

  // Verify the requesting user owns the conversation this image belongs to
  const conversationId = key.split("/")[0];
  const conversation = await getConversationById(DB, conversationId, user.id);
  if (!conversation) {
    throw new Response("Not found", { status: 404 });
  }

  const object = await IMAGES.get(key);
  if (!object) {
    throw new Response("Not found", { status: 404 });
  }

  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
