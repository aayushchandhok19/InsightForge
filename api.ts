/**
 * Resolves backend API URLs cleanly across:
 * - Same-origin Vercel Serverless deployments (VITE_API_URL empty or "/api" -> "/api/...")
 * - Local Vite + Express dev server (VITE_API_URL empty -> "/api/...")
 * - Split deployments calling an external backend (VITE_API_URL="https://api.example.com")
 */
const RAW_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
// Strip trailing "/api" so callers passing apiUrl('/api/...') never produce "/api/api/..."
const NORMALIZED_BASE = RAW_BASE.replace(/\/api$/i, '');

export const API_BASE_URL = NORMALIZED_BASE;

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!NORMALIZED_BASE) return normalizedPath;
  return `${NORMALIZED_BASE}${normalizedPath}`;
}

export async function readJsonSafe<T = any>(res: Response): Promise<T | null> {
  const text = await res.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
