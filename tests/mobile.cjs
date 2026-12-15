// Run from the repository root with playwright-core and Chrome installed.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 375, height: 812 },
    });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
    const tap = (selector) => p.tap(selector);
    const fits = async () =>
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(
              document.querySelectorAll(".dialog-box,.modal-content"),
            ).every((el) => el.scrollWidth <= el.clientWidth),
        ),
      );
    const add = async (text) => {
      await p.fill("#taskInput", text);
      await tap("#taskForm button[type=submit]");
    };
    const rank = async () => {
      for (let i = 0; i < 8 && (await p.isVisible("#choiceModal")); i++) {
        const options = await p.locator(".modalChoice").allTextContents();
        await tap(options[0] < options[1] ? "#choice1" : "#choice2");
      }
      assert(!(await p.isVisible("#choiceModal")));
    };
    await tap("#dateToggle");
    await p.fill("#deadlineInput", "2030-01-01");
    await add("Charlie");
    await add("Alpha");
    await add("Bravo");
    await tap("#sortButton");
    await tap("#closeChoiceModal");
    await tap("#confirmModalOk");
    assert.equal(await p.locator("#unsortedTasks>li").count(), 2);
    await tap("#sortButton");
    await rank();
    assert.deepEqual(
      await p.locator("#sortedTasks .task-text").allTextContents(),
      ["Alpha", "Bravo", "Charlie"],
    );
    assert(await p.isVisible("#priority"));
    await p.locator("#priority .toggle-subtasks-btn").first().tap();
    for (const name of ["Zebra", "Apple"]) {
      await p.fill(".subtask-form input[type=text]", name);
      await tap(".subtask-form button");
    }
    await tap(".sort-subtasks-btn");
    await rank();
    assert.deepEqual(
      await p.locator(".subtasks-container .task-text").allTextContents(),
      ["Apple", "Zebra"],
    );
    for (const width of [320, 390, 768, 1100]) {
      await p.setViewportSize({ width, height: 740 });
      await fits();
      await tap("nav [data-page=focus]");
      await fits();
      await tap("#pomodoroStartPause");
      await tap("#pomodoroStartPause");
      await tap("nav [data-page=settings]");
      await tap("#darkModeToggle");
      await fits();
      await tap("#cloudSyncButton");
      await p.waitForSelector("#cloudLoginView");
      await fits();
      await tap("#cloudSyncClose");
      await tap("nav [data-page=tasks]");
    }
    await tap("#resortButton");
    await tap("#confirmModalOk");
    assert.equal(await p.locator("#unsortedTasks>li").count(), 3);
    await p.locator('#inbox [aria-label="Delete Task"]').first().tap();
    await tap("#confirmModalOk");
    await tap("[data-list=trash]");
    await tap('[aria-label="Restore Task"]');
    assert.equal(await p.locator("#unsortedTasks>li").count(), 3);
    assert.deepEqual(errors, []);
    console.log(
      "Mobile navigation, task and subtask sorting, restore and layout passed.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
