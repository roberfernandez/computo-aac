import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/computo-aac",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
