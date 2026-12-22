import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the floating dev badge sat on top of the sidebar footer
  devIndicators: false,
  serverExternalPackages: ["@anthropic-ai/sdk"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
