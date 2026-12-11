/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ['playwright', 'playwright-core'],
};

export default nextConfig;
