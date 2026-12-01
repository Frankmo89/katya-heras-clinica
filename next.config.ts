import type { NextConfig } from "next";

// This project's Supabase host. next/image only optimizes images from hosts
// listed in remotePatterns, so only public Storage objects of our own
// project are allowed (not any URL someone could pass in).
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

const nextConfig: NextConfig = {
  images: {
    remotePatterns: supabaseHost
      ? [
          {
            protocol: "https",
            hostname: supabaseHost,
            pathname: "/storage/v1/object/public/**",
          },
        ]
      : [],
    qualities: [75],
    // Keep optimized copies for 31 days. Each new copy counts against the
    // Vercel image-transformation quota, and the default 4 h would redo
    // every photo several times a day. Photos uploaded under a fixed name
    // (hero, Nosotros) get a ?v=<timestamp> on upload, so a replaced photo
    // has a new URL and shows at once (see admin/configuracion).
    minimumCacheTTL: 2678400,
  },
};

export default nextConfig;
