// One place that starts the browser for every test script.
// CHROME=/path/to/chrome uses an installed browser; without it Playwright's own Chromium is used
// (npx playwright install chromium). The sandbox is switched off only when the tests run as root,
// which is the case in containers and CI images.
const { chromium } = require("playwright");

module.exports = function launch() {
  const root = typeof process.getuid === "function" && process.getuid() === 0;
  return chromium.launch({ executablePath: process.env.CHROME || undefined, args: root ? ["--no-sandbox"] : [] });
};
