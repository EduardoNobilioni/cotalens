import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // DuckDB-WASM é carregado só no cliente, por import dinâmico, com o worker
  // e o .wasm servidos de /public/duckdb. Nada especial de bundler é preciso.
  turbopack: {},
};

export default nextConfig;
