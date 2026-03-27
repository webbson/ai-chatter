import type { Route } from "./+types/api.images";

// Resource route for serving images from R2
export async function loader({ request, context, params }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const key = url.pathname.replace("/api/images/", "");
  const object = await context.cloudflare.env.IMAGES.get(key);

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
