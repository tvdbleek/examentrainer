/** @type {import('next').NextConfig} */
const isGithubPages = process.env.GITHUB_PAGES === 'true';
const basePath = isGithubPages ? '/examentrainer' : '';

const nextConfig = {
  ...(isGithubPages
    ? {
        output: 'export',
        basePath,
        assetPrefix: basePath,
        trailingSlash: true,
      }
    : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_STATIC_EXPORT: isGithubPages ? 'true' : 'false',
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ['playwright', 'playwright-core'],
};

export default nextConfig;
