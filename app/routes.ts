import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  // API resource routes (no UI)
  route("api/conversations/:conversationId/messages", "routes/api.messages.ts"),
  route("api/images/*", "routes/api.images.ts"),
  route("api/conversations/:conversationId/summarize", "routes/api.summarize.ts"),

  // App routes
  layout("routes/layout.tsx", [
    index("routes/chat.tsx", { id: "chat-new-index" }),
    route("chat", "routes/chat.tsx", { id: "chat-new" }),
    route("chat/:id", "routes/chat.$id.tsx"),
    route("customize", "routes/customize.tsx"),
    route("admin", "routes/admin.tsx"),
    route("admin/settings", "routes/admin.settings.tsx"),
    route("admin/users", "routes/admin.users.tsx"),
  ]),
] satisfies RouteConfig;
