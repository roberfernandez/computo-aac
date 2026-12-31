// Keep Worker globals out of the browser's fetch and Response types.
declare module "cloudflare:workers" {
  export const env: { DB?: import("@cloudflare/workers-types").D1Database };
}
