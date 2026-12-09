const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/ui',
  testMatch: '**/*.spec.cjs',
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  fullyParallel: true,
  workers: 2,
  retries: 0,
  forbidOnly: true,
  reporter: [
    ['list'],
    ['json', { outputFile: 'reports/ui/results.json' }],
    ['html', { outputFolder: 'reports/ui/html', open: 'never' }],
  ],
  outputDir: 'reports/ui/artifacts',
  use: {
    headless: true,
    trace: 'on',
    screenshot: 'only-on-failure',
  },
});
