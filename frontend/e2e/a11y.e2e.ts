import { scanForAccessibility } from './axe'
import { expect, test } from './fixtures'
import { BUSINESS_TIME_ZONE, OUTLET, signInToDashboard, startTill } from './helpers'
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

/** Sen as the dashboard shows it (formatRM in src/lib/money.ts). */
const rm = (sen: number) => `RM${(sen / 100).toFixed(2)}`

/** The calendar date in `zone` at this moment, as YYYY-MM-DD. */
const dateIn = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())

/** A browser time zone whose calendar date is not the business's at this moment: one of these two always is. */
const zoneOnAnotherDate = () => (dateIn('Etc/GMT+12') === dateIn(BUSINESS_TIME_ZONE) ? 'Pacific/Kiritimati' : 'Etc/GMT+12')

/**
 * Selects the outlet and then the period in Overview, checks that the screen shows what the server
 * answered for that selection, and returns it. Call it with another period selected.
 */
async function figuresFor(dashboard: Page, period: 'Today' | 'Yesterday') {
  const overview = dashboard.getByRole('region', { name: 'Sales overview' })
  await overview.getByRole('combobox', { name: 'Outlet' }).selectOption({ label: OUTLET.name })
  const answered = dashboard.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === '/api/v1/dashboard/overview' && url.searchParams.has('outletId')
      && url.searchParams.get('period') === period.toLowerCase()
  })
  await overview.getByRole('tab', { name: period }).click()
  const response = await answered
  expect(response.ok(), `Overview request: HTTP ${response.status()}`).toBe(true)
  const { from, current } = (await response.json()) as { from: string; current: { orders: number; netSales: number } }
  const figures = { day: from, orders: current.orders, netSen: Math.round(current.netSales * 100) }

  // The heading takes its date from the answer, so this also says the new figures are the ones up.
  const date = new Date(`${from}T00:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })
  await expect(overview.getByText(`${date} · ${OUTLET.name}`)).toBeVisible()
  await expect(headline(dashboard, 'Orders')).toHaveText(String(figures.orders))
  await expect(headline(dashboard, 'Net sales')).toHaveText(rm(figures.netSen))
  return figures
}

/** The headline value under a figure's label (the comparison note beneath it left out). */
function headline(dashboard: Page, label: string) {
  return dashboard.getByRole('region', { name: 'Sales overview' }).locator(`dt:text-is("${label}") + dd > span:first-child`)
}

test('accessibility: the Head Office overview with sales in it', async ({ page, browser, baseURL }, testInfo) => {
  await startTill(page, browser, baseURL)

  // Head office looks from somewhere the calendar date differs: Today must still be the business's.
  const browserZone = zoneOnAnotherDate()
  const office = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, timezoneId: browserZone })
  try {
    const dashboard = await office.newPage()
    await signInToDashboard(dashboard)

    // What Today already holds for the outlet: earlier runs may have sold on this database.
    const dateBefore = dateIn(BUSINESS_TIME_ZONE)
    const before = await figuresFor(dashboard, 'Today')
    // The business date (either one, should midnight pass during the request). The browser's was another
    // when its zone was picked; it is not compared again, since either date may have turned over since.
    expect([dateBefore, dateIn(BUSINESS_TIME_ZONE)]).toContain(before.day)

    // The cashier takes RM16.00 in cash.
    const sale = await fillCart(page)
    await sale.getByRole('button', { name: 'Pay', exact: true }).click()
    await page.getByRole('button', { name: 'Cash', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm payment' }).click()
    await expect(page.getByRole('dialog', { name: 'Sale complete' }).getByText('RM16.00 paid')).toBeVisible()

    // Head office comes back to the Overview as it first opens: seven days, all outlets.
    await dashboard.reload()
    const overview = dashboard.getByRole('region', { name: 'Sales overview' })
    // Populated: top items and payments are listed, not the empty-state texts.
    await expect(overview.getByText(/\d+ sold/).first()).toBeVisible()
    await expect(overview.getByText('No payments yet.')).toHaveCount(0)

    await scanForAccessibility(dashboard, testInfo, 'Head Office Overview')

    const after = await figuresFor(dashboard, 'Today')
    let { orders, netSen } = after
    if (after.day !== before.day) {
      // Midnight passed in the business zone. The day the baseline was read on is now Yesterday, and
      // the sale is in it or in the new Today: what was added is the two together, less the baseline.
      const yesterday = await figuresFor(dashboard, 'Yesterday')
      expect(yesterday.day).toBe(before.day)
      orders += yesterday.orders
      netSen += yesterday.netSen
    }
    expect(orders - before.orders, 'orders added').toBe(1)
    expect(netSen - before.netSen, 'net sales added, in sen').toBe(1600)
  } finally {
    await office.close()
  }
})
