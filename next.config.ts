import type { NextConfig } from "next";

const empty = { browser: "./lib/telegram/shims/empty.js" };

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
    // GramJS ships Node-flavoured requires; map them to browser equivalents.
    resolveAlias: {
      crypto: { browser: "telegram/crypto/crypto" },
      util: { browser: "./lib/telegram/shims/util.js" },
      path: { browser: "path-browserify" },
      os: { browser: "./lib/telegram/shims/os.js" },
      net: empty,
      fs: empty,
      socks: empty,
      "node-localstorage": empty,
    },
  },
};

export default nextConfig;
