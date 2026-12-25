/**
 * Resolves backend API URLs cleanly across:
 * - Same-origin Vercel Serverless deployments (VITE_API_URL empty -> "/api/...")
 * - Local Vite + Express dev server (VITE_API_URL empty -> "/api/...")
 * - Split deployments calling an external backend (VITE_API_URL="https://api.example.com")
 */
const RAW_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = RAW_BASE;

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RAW_BASE ? `${RAW_BASE}${normalizedPath}` : normalizedPath;
}
