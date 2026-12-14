import type { NextConfig } from "next";

const isProd =
  process.env.NODE_ENV === "production";

// Start in report-only mode.
// Change to "Content-Security-Policy" after testing
// the live website, Cloudflare Turnstile and Razorpay payments.

const CSP_HEADER =
  "Content-Security-Policy-Report-Only";

const csp = [
  "default-src 'self'",

  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://challenges.cloudflare.com",

  "style-src 'self' 'unsafe-inline'",

  "img-src 'self' data: blob: https:",

  "font-src 'self' data:",

  "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://challenges.cloudflare.com",

  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com",

  "frame-ancestors 'none'",

  "base-uri 'self'",

  "form-action 'self'",

  "object-src 'none'",

].join("; ");

const securityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },

  {
    key: "X-Frame-Options",
    value: "DENY",
  },

  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },

  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=()",
  },

  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,

  partialPrefetching: true,

  serverExternalPackages: [
    "pdfkit",
  ],

  turbopack: {
    rules: {
      "*.css": {
        loaders: [
          "@tailwindcss/turbopack",
        ],

        as: "*.css",
      },
    },
  },

  async headers() {
    return [
      {
        source: "/:path*",

        headers: [
          ...securityHeaders,

          // Apply CSP only in production.

          ...(isProd
            ? [
                {
                  key: CSP_HEADER,
                  value: csp,
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;