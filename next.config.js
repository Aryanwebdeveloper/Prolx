const withPWA = require("@ducanh2912/next-pwa").default({
  dest: "public",
  cacheOnFrontEndNav: false,
  cacheStartUrl: false,
  reloadOnOnline: true,
  swcMinify: true,
  disable: process.env.NODE_ENV === "development",
  workboxOptions: {
    disableDevLogs: true,
    runtimeCaching: [{urlPattern: /\/_next\/static\//, handler: "CacheFirst", options: {cacheName: "prolx-static-v2"}}],
  },
});

/** @type {import('next').NextConfig} */

const nextConfig = {
    ...(process.env.PROLX_NEXT_DIST_DIR ? { distDir: process.env.PROLX_NEXT_DIST_DIR } : {}),
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'images.unsplash.com',
            },
            {
                protocol: 'https',
                hostname: 'res.cloudinary.com',
            },
            {
                protocol: 'https',
                hostname: 'kwovoytawechpatjfevi.supabase.co',
            },
            {
                protocol: 'https',
                hostname: 'api.dicebear.com',
            }
        ],
    },
    experimental: {
        serverActions: {
            bodySizeLimit: '10mb',
        },
    },
    turbopack: {
        // This silences the conflict between webpack plugins (like next-pwa) and Turbopack
    },
};



module.exports = withPWA(nextConfig);
