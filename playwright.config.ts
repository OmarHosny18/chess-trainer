import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:4174', ...devices['Desktop Chrome'] },
  webServer: { command: 'npm run build && npm run preview -- --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: false },
})
