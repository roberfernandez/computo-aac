import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Còmput AAC",
    short_name: "Còmput AAC",
    description: "Previsió i seguiment del còmput laboral AAC.",
    start_url: "/computo-aac/",
    display: "standalone",
    background_color: "#07151b",
    theme_color: "#07151b",
    lang: "ca",
    icons: [
      {
        src: "/computo-aac/computo-aac-v3-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/computo-aac/computo-aac-v3-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}

