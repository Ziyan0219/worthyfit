/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { typedRoutes: true },
  transpilePackages: ["@worthyfit/shared", "@worthyfit/db", "@worthyfit/ai"],
};
export default nextConfig;
