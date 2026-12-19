import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Превью ссылки-вызова читает шрифт и котов с диска (src/app/c/[id]/opengraph-image.tsx) — кладём их в функцию на Vercel.
  outputFileTracingIncludes: {
    "/c/**": ["src/assets/fonts/*.ttf", "src/assets/og-types/*.png"],
  },
  partialPrefetching: true,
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
