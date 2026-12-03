import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@psicolaria/shared'],
  reactStrictMode: true,
};

export default nextConfig;
