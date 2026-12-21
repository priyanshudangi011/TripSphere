/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (process.env.NEXT_PUBLIC_API_URL !== '/api/v1') return [];
    const api = process.env.API_INTERNAL_URL ?? 'http://api:4100/api/v1';
    return [{ source: '/api/v1/:path*', destination: `${api}/:path*` }];
  },
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
  },
};
export default nextConfig;
