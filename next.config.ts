import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Only affects `next dev`: it keeps security-upgrade notes for coding agents in AGENTS.md.
    agentUpgrade: "security",
  },
};

export default nextConfig;
