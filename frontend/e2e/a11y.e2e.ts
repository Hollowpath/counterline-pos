import { scanForAccessibility } from './axe'
import { expect, test } from './fixtures'
import { signInToDashboard, startTill } from './helpers'
import type { Page } from '@playwright/test'

// Accessibility scans of three rendered states of the packaged app. Each scan attaches its findings to
// the report and then fails the test on any axe violation; axe's "incomplete" results are attached for
// manual review and do not fail it. The behaviour assertions around the scans block as well. The till
// is one per outlet, so these tests run one after another.
test.describe.configure({ mode: 'serial' })

/** The till with a sale in the cart: the White Stand Pouch folder, WSP Caramel. */
async function fillCart(page: Page) {
  await page.getByRole('button', { name: /White Stand Pouch/ }).click()
  await page.getByRole('region', { name: 'Products' }).getByRole('button', { name: /WSP Caramel/ }).click()
  const sale = page.getByRole('complementary', { name: 'Current sale' })
  await expect(sale.getByTestId('cart-total')).toHaveText('RM16.00')
  return sale
}

test('accessibility: the till with a populated cart', async ({ page, browser, baseURL }, testInfo) => {
  await startTill(page, browser, baseURL)
  const sale = await fillCart(page)
  await expect(sale.getByRole('button', { name: 'Remove WSP Caramel' })).toBeVisible()

  await scanForAccessibility(page, testInfo, 'Till with populated cart')
})

test('accessibility: the payment dialog after submitting Visa with an empty Reference', async ({ page, browser, baseURL }, testInfo) => {
  await startTill(page, browser, baseURL)
  const sale = await fillCart(page)
  await sale.getByRole('button', { name: 'Pay', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Payment' })
  await dialog.getByRole('button', { name: 'Visa', exact: true }).click()
  await dialog.getByRole('button', { name: 'Confirm payment' }).click()

  // The error is tied to Reference, and only to Reference.
  const reference = dialog.getByLabel('Reference')
  const amount = dialog.getByLabel('Amount (RM)')
  await expect(dialog.getByText('Enter the Visa reference from the terminal')).toBeVisible()
  await expect(reference).toHaveAttribute('aria-invalid', 'true')
  await expect(reference).toHaveAccessibleDescription('Enter the Visa reference from the terminal')
  await expect(amount).toHaveAttribute('aria-invalid', 'false')
  await expect(amount).toHaveAccessibleDescription('')
  await expect(amount).toHaveValue('16.00')
  // Keyboard focus is still inside the dialog, and nothing was recorded.
  await expect(dialog.locator(':focus')).toHaveCount(1)
  await expect(dialog).toBeVisible()

  await scanForAccessibility(page, testInfo, 'Payment dialog, Visa with empty Reference')
})

test('accessibility: the Head Office overview with sales in it', async ({ page, browser, baseURL }, testInfo) => {
  // Put a sale on the books, so the overview has figures to show, with the till as the other tests do.
  await startTill(page, browser, baseURL)
  const sale = await fillCart(page)
  await sale.getByRole('button', { name: 'Pay', exact: true }).click()
  await page.getByRole('button', { name: 'Cash', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm payment' }).click()
  await expect(page.getByRole('dialog', { name: 'Sale complete' })).toBeVisible()

  const office = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  try {
    const dashboard = await office.newPage()
    await signInToDashboard(dashboard)
    const overview = dashboard.getByRole('region', { name: 'Sales overview' })
    await expect(overview).toBeVisible()
    // Populated: the day's payments and top items are listed, not the empty-state texts.
    await expect(overview.getByText('No payments yet.')).toHaveCount(0)
    await expect(overview.getByText(/\d+ sold/).first()).toBeVisible()

    await scanForAccessibility(dashboard, testInfo, 'Head Office Overview')
  } finally {
    await office.close()
  }
})
