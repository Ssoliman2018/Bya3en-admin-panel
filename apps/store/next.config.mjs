/**
 * Bayya3een web store: the product page an affiliate link opens (with the preview WhatsApp shows) and
 * buying without the app. Talks to Supabase with the public (anon) key and the buyer's own session only.
 */

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  transpilePackages: ['@kit/supabase'],
  poweredByHeader: false,
  experimental: {
    /** TypeScript 7 does not expose the compiler API Next.js uses. */
    useTypeScriptCli: true,
  },
  /** Typechecking runs as its own task (pnpm typecheck). */
  typescript: { ignoreBuildErrors: true },
};

export default config;
