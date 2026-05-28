/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    typedRoutes: true,
    instrumentationHook: true,
  },
  transpilePackages: [
    "@worthyfit/shared",
    "@worthyfit/db",
    "@worthyfit/ai",
    "@worthyfit/scoring",
    "@worthyfit/workflows",
  ],
};
export default nextConfig;
