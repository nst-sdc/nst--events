import type { NextConfig } from "next";

const apiInternalUrl =
  process.env.API_INTERNAL_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'http://nst-api-service'
    : 'http://localhost:3001');

const nextConfig: NextConfig = {
  output: 'standalone',
  devIndicators: false,
  images: {
    dangerouslyAllowSVG: false,
  },
  async redirects() {
    return [
      { source: '/tekron-hub', destination: '/tekron', permanent: false },
      { source: '/tekron-hub/login', destination: '/tekron/sign-in', permanent: false },
      { source: '/tekron-hub/admin', destination: '/tekron/staff/events', permanent: false },
      { source: '/tekron-hub/profile', destination: '/tekron/me', permanent: false },
      { source: '/tekron-hub/:path*', destination: '/tekron', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'" },
        ],
      },
      {
        source: '/tekron/staff/checkin',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/clubs',
          has: [{ type: 'header', key: 'x-client-platform' }],
          destination: `${apiInternalUrl}/clubs`,
        },
        {
          source: '/clubs/:path*',
          has: [{ type: 'header', key: 'x-client-platform' }],
          destination: `${apiInternalUrl}/clubs/:path*`,
        },
        {
          source: '/users',
          has: [{ type: 'header', key: 'x-client-platform' }],
          destination: `${apiInternalUrl}/users`,
        },
        {
          source: '/users/:path*',
          has: [{ type: 'header', key: 'x-client-platform' }],
          destination: `${apiInternalUrl}/users/:path*`,
        },
        {
          source: '/v1/:path*',
          destination: `${apiInternalUrl}/v1/:path*`,
        },
        {
          source: '/auth/:path*',
          destination: `${apiInternalUrl}/auth/:path*`,
        },
      ],
      fallback: [
        {
          source: '/clubs',
          destination: `${apiInternalUrl}/clubs`,
        },
        {
          source: '/clubs/:path*',
          destination: `${apiInternalUrl}/clubs/:path*`,
        },
        {
          source: '/users',
          destination: `${apiInternalUrl}/users`,
        },
        {
          source: '/users/:path*',
          destination: `${apiInternalUrl}/users/:path*`,
        },
        {
          source: '/v1/:path*',
          destination: `${apiInternalUrl}/v1/:path*`,
        },
        {
          source: '/auth/:path*',
          destination: `${apiInternalUrl}/auth/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
