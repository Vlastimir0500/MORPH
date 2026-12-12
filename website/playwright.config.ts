import {defineConfig} from '@playwright/test'
import {existsSync} from 'node:fs'

const port = 43729
const origin = process.env.MORPH_TEST_ORIGIN || `http://127.0.0.1:${port}`
const windowsChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (process.platform === 'win32' && existsSync(windowsChrome) ? windowsChrome : undefined)

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    actionTimeout: 20_000,
    baseURL: origin + '/MORPH/',
    viewport: {width: 1440, height: 900},
    contextOptions: {reducedMotion: 'reduce'},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {executablePath, args: ['--enable-unsafe-swiftshader']},
  },
  webServer: process.env.MORPH_TEST_ORIGIN ? undefined : {
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin + '/MORPH/',
    reuseExistingServer: true,
  },
})
