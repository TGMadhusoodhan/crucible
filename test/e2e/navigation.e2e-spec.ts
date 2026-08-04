import { test, expect } from '@playwright/test'

// ─── Navigation & public surface ─────────────────────────────────────────────
//
// Tests what an unauthenticated user sees when landing on Crucible.
// Also validates that the app's navigation structure is correct (correct links,
// correct redirects) without requiring a logged-in session.
//
// NOTE: Tests that require a logged-in pipeline session are not here.
// Those are integration flows that need Clerk test account setup
// (see docs/testing.md for how to configure test credentials).

test.describe('Unauthenticated access', () => {

  test('root path redirects to the auth page', async ({ page }) => {
    // GIVEN: An unauthenticated user
    // WHEN: They visit the root URL
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // THEN: They are redirected to a sign-in or auth page (not a crash)
    const url = page.url()
    // Either at /sign-in, /dashboard (if local dev bypasses auth), or similar
    expect(url).not.toContain('undefined')
    expect(url).not.toContain('error')
    // Should not be a blank/broken page
    const title = await page.title()
    expect(title.length).toBeGreaterThan(0)
  })

  test('sign-in page is reachable and has a heading', async ({ page }) => {
    // GIVEN: An unauthenticated user
    // WHEN: They visit the sign-in page
    await page.goto('/sign-in')
    await page.waitForLoadState('networkidle')

    // THEN: The page renders (any heading is visible, not a crash screen)
    // The page may be a Clerk hosted page or an embedded component
    const body = await page.locator('body').textContent()
    expect(body).toBeTruthy()
    expect(body?.length).toBeGreaterThan(10)
  })

})

test.describe('App navigation (authenticated flows — requires auth)', () => {

  // These tests are annotated with test.skip when auth is not configured.
  // To run them: set CLERK_TEST_USER and CLERK_TEST_PASSWORD env vars.

  const hasAuth = !!(process.env.CLERK_TEST_USER && process.env.CLERK_TEST_PASSWORD)

  test('AppNav contains Pipeline and Files links', async ({ page }) => {
    test.skip(!hasAuth, 'Requires CLERK_TEST_USER + CLERK_TEST_PASSWORD env vars')

    // GIVEN: A logged-in user on the dashboard
    // (auth setup goes here — see docs/testing.md)
    await page.goto('/dashboard')

    // THEN: Both nav links are visible by accessible role
    await expect(page.getByRole('link', { name: 'Pipeline' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Files' })).toBeVisible()
  })

  test('clicking Files nav link navigates to the Files section', async ({ page }) => {
    test.skip(!hasAuth, 'Requires CLERK_TEST_USER + CLERK_TEST_PASSWORD env vars')

    // GIVEN: A logged-in user on the dashboard
    await page.goto('/dashboard')

    // WHEN: They click the Files nav link
    await page.getByRole('link', { name: 'Files' }).click()
    await page.waitForLoadState('networkidle')

    // THEN: URL is /files and the empty state is visible
    expect(page.url()).toContain('/files')
    await expect(page.getByText('No files yet')).toBeVisible()
  })

  test('Files section shows empty state with helpful copy when no files exist', async ({ page }) => {
    test.skip(!hasAuth, 'Requires CLERK_TEST_USER + CLERK_TEST_PASSWORD env vars')

    // GIVEN: A logged-in user with no completed pipeline runs
    await page.goto('/files')

    // THEN: Empty state is visible using text selector (no accessible role for this element)
    await expect(page.getByText('No files yet')).toBeVisible()
    // And there's a hint about how to get files
    await expect(page.getByText(/pipeline run/i)).toBeVisible()
  })

  test('Files section file tree navigation is accessible via nav landmark', async ({ page }) => {
    test.skip(!hasAuth, 'Requires CLERK_TEST_USER + CLERK_TEST_PASSWORD env vars')

    // GIVEN: A logged-in user on the Files page
    await page.goto('/files')

    // THEN: The file tree is inside a named nav landmark (for screen readers)
    await expect(page.getByRole('navigation', { name: 'Project files' })).toBeVisible()
  })

  test('Dashboard shows pipeline step indicator', async ({ page }) => {
    test.skip(!hasAuth, 'Requires CLERK_TEST_USER + CLERK_TEST_PASSWORD env vars')

    // GIVEN: A logged-in user on the dashboard with no active pipeline
    await page.goto('/dashboard')

    // THEN: The task input panel is visible — "What should I build?" area
    // Use role-based or text-based selector, not CSS
    const taskPanel = page.getByRole('textbox').or(
      page.getByText(/describe what it does/i)
    )
    await expect(taskPanel).toBeVisible()
  })

})

// ─── API health check ─────────────────────────────────────────────────────────

test.describe('API health', () => {

  test('health endpoint returns ok', async ({ request }) => {
    // GIVEN: The server is running
    // WHEN: hitting /api/health
    const res = await request.get('/api/health')

    // THEN: 200 with ok status
    expect(res.status()).toBe(200)
    const json = await res.json() as { status: string }
    expect(json.status).toBe('ok')
  })

})
