import { type Page, type APIRequestContext } from '@playwright/test'

// ─── Base URL ─────────────────────────────────────────────────────────────────

export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'

// ─── Navigation helpers ───────────────────────────────────────────────────────

export async function gotoAndWait(page: Page, path: string): Promise<void> {
  await page.goto(path)
  // Wait for network to settle after any auth redirects
  await page.waitForLoadState('networkidle')
}

// ─── API helpers ──────────────────────────────────────────────────────────────

export async function apiPost(
  request: APIRequestContext,
  path: string,
  body: unknown,
): Promise<{ status: number; json: unknown }> {
  const res  = await request.post(path, { data: body })
  const json = await res.json()
  return { status: res.status(), json }
}

export async function apiGet(
  request: APIRequestContext,
  path: string,
): Promise<{ status: number; json: unknown }> {
  const res  = await request.get(path)
  const json = await res.json()
  return { status: res.status(), json }
}

// ─── Test data ────────────────────────────────────────────────────────────────

// Unique project ID per test to prevent cross-test pollution in the filesystem
export function makeProjectId(): string {
  return `e2e-proj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
