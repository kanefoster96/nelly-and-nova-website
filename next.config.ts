import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    /**
     * Placeholder media is SVG, and a future Capacitor static export
     * (`output: "export"`) cannot use the Next image optimizer — so we serve
     * images unoptimized. next/image still lazy-loads by default. When real
     * raster media lands and the site stays server-rendered, you can drop this
     * and configure `remotePatterns` / optimization instead.
     */
    unoptimized: true,
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },

  // Walk & Train is now Full Day Training — old links keep working.
  async redirects() {
    return [
      { source: "/walk-and-train", destination: "/full-day-training", permanent: true },
      // The old Wix area pages, each to its own section of /areas (301, as asked).
      { source: "/dog-training", destination: "/areas", statusCode: 301 },
      ...[
        ["whitley-bay-dog-training", "whitley-bay"],
        ["north-shields-dog-training", "north-shields"],
        ["tynemouth-dog-training", "tynemouth"],
        ["cullercoats-dog-training", "cullercoats"],
        ["wallsend-dog-training", "wallsend"],
        ["shiremoor-dog-training", "shiremoor"],
        ["backworth-dog-training", "backworth"],
        ["holywell", "holywell"],
        ["cramlington-dog-training", "cramlington"],
      ].map(([from, id]) => ({ source: `/dog-training/${from}`, destination: `/areas#${id}`, statusCode: 301 as const })),
    ];
  },

  // When wrapping with Capacitor, add:  output: "export",
};

export default nextConfig;
