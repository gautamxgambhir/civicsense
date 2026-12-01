/** @type {import('next').NextConfig} */
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').host;
  } catch {
    return '';
  }
})();

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''),
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org ${process.env.NEXT_PUBLIC_MAP_TILE_URL ? new URL(process.env.NEXT_PUBLIC_MAP_TILE_URL.replace(/{[a-z]}/g, 'a')).origin : ''} ${supabaseHost ? `https://${supabaseHost}` : ''}`,
      `connect-src 'self' ${supabaseHost ? `https://${supabaseHost} wss://${supabaseHost}` : ''}`,
      "font-src 'self' data:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { instrumentationHook: true, serverComponentsExternalPackages: ['undici'] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async redirects() {
    return [
      { source: '/auth/login', destination: '/login', permanent: true },
      { source: '/auth/signup', destination: '/signup', permanent: true },
      { source: '/report', destination: '/issues/create', permanent: false },
      { source: '/issues/report', destination: '/issues/create', permanent: false },
      { source: '/authority', destination: '/authorities', permanent: false },
      { source: '/authority/:path*', destination: '/authorities', permanent: false },
      { source: '/admin/moderation', destination: '/admin', permanent: false },
    ];
  },
};

module.exports = nextConfig;
