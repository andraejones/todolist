// Run from the repository root with playwright-core and Chrome installed.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ timezoneId: "America/New_York" });
    await page.clock.install({ time: new Date("2026-03-01T05:58:00-05:00") });
    await page.clock.pauseAt(new Date("2026-03-01T05:59:59-05:00"));
    await page.goto(pathToFileURL(process.cwd() + "/index.html").href);
    const hero = page.locator(".hero");
    const scene = () => hero.getAttribute("data-scene");
    let previous = await scene();
    assert.equal(await hero.getAttribute("data-period"), "night");
    await page.clock.fastForward(1000);

    const combinations = new Set();
    const images = new Set();
    for (let day = 0; day < 15; day++) {
      const lineup = [];
      for (const [period, hours] of [
        ["morning", 6], ["afternoon", 5], ["evening", 4], ["night", 3],
      ]) {
        assert.equal(await hero.getAttribute("data-period"), period);
        const current = await scene();
        assert.notEqual(current, previous);
        assert(await hero.locator("." + current).isVisible());
        previous = current;
        images.add(period + current);
        lineup.push(current);
        await page.clock.fastForward(hours * 3600000);
      }
      combinations.add(lineup.join());
      assert.equal(await scene(), previous);
      assert.equal(await hero.getAttribute("data-period"), "night");
      assert((await page.locator("#today").innerText()).endsWith("March " + (day + 2)));
      // Cross the spring daylight saving transition on March 8.
      await page.clock.fastForward((day === 6 ? 5 : 6) * 3600000);
    }
    assert.equal(images.size, 12);
    assert.equal(combinations.size, 15);
    const morning = await scene();
    await page.reload();
    assert.equal(await scene(), morning);
    console.log("Hero rotation, midnight, daylight saving, and reload passed.");
  } finally {
    await browser.close();
  }
})();
