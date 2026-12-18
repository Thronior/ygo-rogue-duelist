const readline = require("node:readline");
const { chromium } = require("./require-module.cjs").requireModule(
  "playwright",
);

async function main() {
  const browser = await chromium.launch({
    executablePath: process.argv[2],
    args: [
      "--disable-gpu",
      "--allow-file-access-from-files",
      "--window-size=1600,3000",
    ],
    handleSIGINT: true,
    handleSIGTERM: true,
  });
  try {
    const page = await browser.newPage({ viewport: null });
    const requests = readline.createInterface({ input: process.stdin });
    for await (const line of requests) {
      await page.goto(JSON.parse(line), { waitUntil: "load", timeout: 30000 });
      const measurement = await page
        .locator("#measure")
        .textContent({ timeout: 8000 });
      process.stdout.write(measurement + "\n");
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
