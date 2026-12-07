import type { NextConfig } from "next";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Keep Turbopack / tracing rooted on this app so a parent package-lock.json
  // outside the git repo does not trigger the Next.js Issues overlay.
  outputFileTracingRoot: projectRoot,
  turbopack: {
    root: projectRoot,
  },
  // Hide the idle «1 Issue» / Next DevTools badge in local UI testing.
  devIndicators: false,
  // Work-deck admin: import JSON + object style anchor must be on the serverless FS.
  outputFileTracingIncludes: {
    '/api/v2/admin/work-deck/**': [
      './content/v2/plan/pt-PT.deck.everyday-actions.json',
      './content/v2/assets/**',
    ],
  },
};

export default nextConfig;
