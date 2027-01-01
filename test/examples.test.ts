// Run through `npm run verify`, which builds the examples these tests open.
import { expect, test as base } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

import { serveExample } from '../scripts/serve-example.mjs'

import type { Locator, Page } from '@playwright/test'

interface Example {
  // Loads the example, then asserts what it exists to show.
  check: (context: Context) => Promise<void>
  // Problems the example causes on purpose. All of them have to happen.
  expectedProblems?: string[]
  // A problem that depends on timing, so it may happen or not.
  possibleProblem?: string
  // What happens in a second test, where one of its SVGs is missing.
  withMissing?: { file: string; injected: number; reported: number }
}

interface Context {
  logs: string[]
  open: () => Promise<unknown>
  page: Page
  requests: string[]
}

const red = 'rgb(255, 0, 0)'

const notFoundProblems = (file: string) => [
  `404: /${file}`,
  `console error: Failed to load resource: the server responded with a status of 404 (Not Found) /${file}`,
]

const injectedSvg = (parent: Locator | Page) =>
  parent.locator('svg.injected-svg')

// Every SVG on the page was injected, and none of them is empty.
const expectInjected = async (page: Page, count: number) => {
  await expect(injectedSvg(page)).toHaveCount(count)
  await expect(page.locator('svg')).toHaveCount(count)
  for (const svg of await injectedSvg(page).all()) {
    await expect(svg).toBeVisible()
    await expect(svg.locator('> *')).not.toHaveCount(0)
  }
}

// Examples are copied, so their `afterEach` has to report a failure and let the
// rest finish. One that threw instead would cause a page error.
const checkMissing = ({
  file,
  injected,
  reported,
}: NonNullable<Example['withMissing']>): Example => ({
  check: async ({ logs, open, page }) => {
    await page.route(`**/${file}`, (route) => route.fulfill({ status: 404 }))
    await open()
    await expect
      .poll(() => logs)
      .toContain(`injected ${injected + reported} elements`)
    await expectInjected(page, injected)
    await expect(page.locator('div.inject-me')).toHaveCount(reported)
  },
  expectedProblems: [
    ...notFoundProblems(file),
    ...Array.from(
      { length: reported },
      () => `console error: Error: Unable to load SVG file: ${file}`,
    ),
  ],
})

const expectSize = async (locator: Locator, size: number) => {
  await expect
    .poll(() => locator.boundingBox())
    .toMatchObject({ height: size, width: size })
}

const examples: Record<string, Example> = {
  // `cacheRequests`, `evalScripts` and `httpRequestWithCredentials` leave no
  // trace on this page, so only the library suite covers them.
  'api-usage': {
    check: async ({ logs, open, page }) => {
      await open()
      await expectInjected(page, 2)
      for (const svg of await injectedSvg(page).all()) {
        await expect(svg).toHaveAttribute('stroke', 'red')
        await expect(svg).toHaveCSS('stroke', red)
      }
      // Unsuffixed, because `renumerateIRIElements` is off.
      await expect(page.locator('mask')).toHaveId('b')
      await expect.poll(() => logs).toContain('injected 2 elements')
    },
    withMissing: { file: 'icon-one.svg', injected: 1, reported: 1 },
  },
  'basic-usage': {
    check: async ({ open, page }) => {
      await open()
      await expectInjected(page, 1)
      await expectSize(injectedSvg(page), 40)
      await expect(injectedSvg(page).locator('rect')).toBeVisible()
    },
  },
  'data-url-usage': {
    check: async ({ logs, open, page }) => {
      // Playwright does not report a request for a data URL, so watch for one
      // being made.
      await page.addInitScript(() => {
        const { send } = XMLHttpRequest.prototype
        XMLHttpRequest.prototype.send = function (body) {
          console.log('XMLHttpRequest sent')
          send.call(this, body)
        }
      })
      await open()
      await expectInjected(page, 6)
      for (const icon of await page.locator('svg.icon').all()) {
        await expectSize(icon, 48)
      }
      await expect(page.locator('svg.label text')).toHaveText('café 🎉')

      // Whatever Vite resolved an SVG import to, so this checks the parser
      // against the bundler's own output, not a hand-written copy of it.
      const inlined = page.locator('svg#inlined-by-vite')
      await expect(inlined).toHaveAttribute(
        'data-src',
        /^data:image\/svg\+xml[,;]/,
      )
      await expect(inlined.locator('path')).toHaveCount(1)
      expect(logs).toEqual([])
    },
  },
  // The failures come from a real server here, not from a mocked response. Both
  // messages are asserted verbatim, so a change to either shows up here as well
  // as in the library suite.
  'error-handling': {
    check: async ({ open, page }) => {
      await open()
      // Sorted, because the requests fail in whichever order they finish.
      await expect
        .poll(async () =>
          (await page.locator('#reported li').allTextContents()).sort(),
        )
        .toEqual([
          'Invalid content type: text/html',
          'Unable to load SVG file: missing.svg',
        ])
      await expect(page.locator('.fallback')).toHaveText([
        'Could not load missing.svg',
        'Could not load markup.html',
      ])
      // The count covers processed elements, failures included.
      await expect(page.locator('#processed')).toHaveText(
        'afterAll(3): 1 injected, 2 failed',
      )
      await expectInjected(page, 1)
    },
    expectedProblems: notFoundProblems('missing.svg'),
    // The library aborts this request once it has seen the content type, which
    // does nothing if the body has already arrived.
    possibleProblem: 'request failed: /markup.html net::ERR_ABORTED',
  },
  // The SVGs' own scripts write the counters, so those only move if the library
  // really evaluated them.
  'eval-scripts': {
    check: async ({ open, page }) => {
      const expectRuns = async (counts: {
        always: string
        injections: string
        once: string
      }) => {
        await expectInjected(page, 2)
        await expect(page.locator('#injection-count')).toHaveText(
          counts.injections,
        )
        await expect(page.locator('#once-runs')).toHaveText(counts.once)
        await expect(page.locator('#always-runs')).toHaveText(counts.always)

        await expect(page.locator('#scripts-remaining')).toHaveText('0')
        await expect(injectedSvg(page).locator('script')).toHaveCount(0)
        // The nested script's sibling, which its removal has to leave alone.
        await expect(page.locator('#always-slot svg g rect')).toHaveCount(1)
      }

      await open()
      await expectRuns({ always: '1', injections: '1', once: '1' })
      const reinject = page.getByRole('button', { name: 'Inject both again' })
      await reinject.click()
      await expectRuns({ always: '2', injections: '2', once: '1' })
      await reinject.click()
      await expectRuns({ always: '3', injections: '3', once: '1' })
    },
  },
  'iri-renumeration': {
    check: async ({ logs, open, page }) => {
      await open()
      await expectInjected(page, 3)
      await expect.poll(() => logs).toContain('injected 3 elements')

      const ids = await page
        .locator('svg [id]')
        .evaluateAll((elements) => elements.map(({ id }) => id))
      expect(ids).toHaveLength(12)
      expect(new Set(ids).size).toBe(12)
      // Each instance refers to its own gradient, clip path, arrow and mask.
      for (const svg of await injectedSvg(page).all()) {
        const { own, referenced } = await svg.evaluate((element) => ({
          own: [...element.querySelectorAll('[id]')].map(({ id }) => id),
          referenced: [
            ...element.innerHTML.matchAll(/(?:url\(#|href="#)([^")]+)/g),
          ].map(([, id]) => id),
        }))
        expect(referenced).toHaveLength(5)
        expect([...new Set(referenced)].sort()).toEqual(own.sort())
      }
    },
    withMissing: { file: 'icon.svg', injected: 0, reported: 3 },
  },
  // Nothing in the built page may need a bundler. Every other example loads a
  // chunk from `assets/` that Vite made, so the absence of one here, plus a
  // request for the `.mjs`, says that the browser resolved the library by URL.
  'no-bundler': {
    check: async ({ open, page, requests }) => {
      await open()
      await expectInjected(page, 1)
      await expectSize(injectedSvg(page), 40)
      await expect(page.locator('#status')).toHaveText(
        'Injected from ./svg-injector.mjs',
      )
      await expect(page.locator('#global')).toHaveText(
        "typeof window.SVGInjector === 'undefined'",
      )
      expect(requests).toContain('/svg-injector.mjs')
      expect(requests.filter((url) => url.includes('/assets/'))).toEqual([])
    },
  },
  'sprite-usage': {
    check: async ({ open, page, requests }) => {
      await open()
      await expectInjected(page, 3)
      const icons = injectedSvg(page)
      await expect(icons.nth(0).locator('polygon')).toBeVisible()
      await expect(icons.nth(1).locator('path')).toHaveAttribute('d', /^M12 4/)
      await expect(icons.nth(2).locator('path')).toHaveAttribute('d', /^M1 21/)
      for (const icon of await icons.all()) {
        await expectSize(icon, 48)
      }
      // One request, shared by every symbol.
      expect(requests.filter((url) => url.endsWith('.svg'))).toHaveLength(1)

      // Styled from the page, which an `<img>` would not allow.
      await icons.nth(0).hover()
      await expect(icons.nth(0).locator('polygon')).toHaveCSS(
        'fill',
        'rgb(231, 76, 60)',
      )
    },
  },
}

const preparedDir = process.env.VERIFY_EXAMPLES_DIR
if (!preparedDir) {
  throw new Error('Run these with `npm run verify`, which builds the examples')
}

const test = base.extend<{ server: Awaited<ReturnType<typeof serveExample>> }>({
  // A fixture, so that the server is also stopped when a test times out. Each
  // test's title starts with the name of its example.
  server: async ({}, provide, { title }) => {
    const server = await serveExample(
      path.join(preparedDir, title.split(' ')[0]!),
    )
    await provide(server)
    await server.stop()
  },
})

test('every example has a check', () => {
  const directories = fs
    .readdirSync(path.join(__dirname, '..', 'examples'), {
      withFileTypes: true,
    })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  expect(Object.keys(examples).sort()).toEqual(directories.sort())
})

const testExample = (
  title: string,
  { check, expectedProblems = [], possibleProblem }: Example,
) => {
  test(title, async ({ page, server }, testInfo) => {
    const pathOf = (url: string) => url.replace(server.url, '/')
    const logs: string[] = []
    const problems: string[] = []
    const requests: string[] = []

    page.on('console', (message) => {
      if (message.type() === 'error') {
        // A logged `Error` is cut to its message, because its stack and source
        // name a built file, and that name changes. The trace has them.
        const [text, stack] = message.text().split('\n')
        const source = stack ? '' : ` ${pathOf(message.location().url)}`
        problems.push(`console error: ${text}${source}`)
      } else if (message.type() === 'log') {
        logs.push(message.text())
      }
    })
    page.on('pageerror', (error) => problems.push(`page error: ${error}`))
    page.on('request', (request) => requests.push(pathOf(request.url())))
    page.on('requestfailed', (request) => {
      const reason = request.failure()?.errorText
      problems.push(`request failed: ${pathOf(request.url())} ${reason}`)
    })
    page.on('response', (response) => {
      if (response.status() >= 400) {
        problems.push(`${response.status()}: ${pathOf(response.url())}`)
      }
    })

    try {
      await check({ logs, open: () => page.goto(server.url), page, requests })
      await page.waitForLoadState('networkidle')
    } finally {
      // Soft, so that a failed check is reported along with these, which often
      // explain it.
      expect
        .soft(problems.filter((problem) => problem !== possibleProblem).sort())
        .toEqual([...expectedProblems].sort())
      const name = title.replace(/ /g, '-')
      const screenshot = `verify-results/screenshots/${name}.png`
      await testInfo.attach(name, {
        body: await page.screenshot({ fullPage: true, path: screenshot }),
        contentType: 'image/png',
      })
    }
  })
}

for (const name of fs.readdirSync(preparedDir)) {
  const example = examples[name]
  if (!example) {
    continue
  }
  test.describe(() => {
    // In turn, because Vite serves a folder from one process at a time.
    test.describe.configure({ mode: 'default' })
    testExample(name, example)
    if (example.withMissing) {
      testExample(
        `${name} without ${example.withMissing.file}`,
        checkMissing(example.withMissing),
      )
    }
  })
}
