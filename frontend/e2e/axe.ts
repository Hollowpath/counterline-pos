import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type TestInfo } from '@playwright/test'

/**
 * Lets a rendered state come to rest before it is scanned: fonts loaded, no "Loading…" left, every
 * finite animation (the dialogs fade and pop in) finished, and two frames painted. Colour contrast
 * measured mid-fade would report colours that are never on screen.
 */
export async function settle(page: Page) {
  // Strings, not functions: this project's e2e code is compiled without the browser's types.
  await page.evaluate(`document.fonts.ready.then(() => undefined)`)
  await page.getByText('Loading…').waitFor({ state: 'hidden' })
  await page.evaluate(`Promise.all(
    document.getAnimations()
      .filter((animation) => animation.effect && animation.effect.getComputedTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined))
  ).then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))`)
}

/**
 * Scans the whole page with every axe rule at its defaults (no exclusions, no rule turned off) and
 * attaches what it found to the test, and so to the Playwright report, then fails the test if axe
 * reported any violation. The attachments come first, so a failing run still carries its evidence.
 * Only `violations` block: axe's `incomplete` results (things it cannot decide on its own, such as
 * text over a gradient) are attached for manual review and never fail the run.
 */
export async function scanForAccessibility(page: Page, testInfo: TestInfo, screen: string) {
  await settle(page)
  const results = await new AxeBuilder({ page }).analyze()

  const lines = [`Screen: ${screen}`, `URL: ${results.url}`, `axe-core ${results.testEngine.version}`, `${results.violations.length} violating rule(s), ${results.incomplete.length} needing manual review`]
  for (const violation of results.violations) {
    lines.push('', `[${violation.impact ?? 'n/a'}] ${violation.id}: ${violation.help} (${violation.nodes.length} element(s))`)
    for (const node of violation.nodes) lines.push(`  - ${node.target.join(' >> ')}`)
  }
  if (results.incomplete.length > 0) {
    lines.push('', 'Needs manual review (not failures):')
    for (const item of results.incomplete) lines.push(`  - ${item.id}: ${item.nodes.length} element(s)`)
  }
  const slug = screen.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  await testInfo.attach(`axe-${slug}-summary`, { body: lines.join('\n'), contentType: 'text/plain' })
  await testInfo.attach(`axe-${slug}-results`, {
    body: JSON.stringify({ screen, url: results.url, violations: results.violations, incomplete: results.incomplete }, null, 2),
    contentType: 'application/json',
  })

  const violations = results.violations.map(
    (violation) => `${violation.id} [${violation.impact ?? 'n/a'}]: ${violation.nodes.map((node) => node.target.join(' >> ')).join(' | ')}`,
  )
  expect(violations, `axe violations on "${screen}" (summary and full JSON are attached to this test)`).toEqual([])
  return results
}
