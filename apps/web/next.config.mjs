/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    typedRoutes: true,
    // instrumentationHook is on by default in Next 15.
  },
  transpilePackages: [
    "@worthyfit/shared",
    "@worthyfit/db",
    "@worthyfit/ai",
    "@worthyfit/scoring",
    "@worthyfit/workflows",
  ],
  webpack: (config) => {
    // Workspace packages compile from TS with NodeNext-style `.js` extensions
    // on relative imports (e.g. `./jobs.js`). Webpack does not resolve those
    // to the source `.ts(x)` by default. extensionAlias does the swap.
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};
export default nextConfig;
