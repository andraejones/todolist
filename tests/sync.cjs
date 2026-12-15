// From the repository root, run node tests/sync.cjs with playwright-core and Chrome installed.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    let duringUpload;
    let data,
      version = 0,
      requests = [],
      fail = false,
      errors = [];
    async function device() {
      const p = await browser.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("https://api.github.com/**", async (r) => {
        const req = r.request(),
          method = req.method();
        requests.push(method);
        if (method === "PATCH" && duringUpload) {
          const edit = duringUpload;
          duringUpload = null;
          await edit();
        }
        if (fail) return r.fulfill({ status: 503 });
        if (
          method === "GET" &&
          req.headers()["if-none-match"] === '"' + version + '"'
        )
          return r.fulfill({ status: 304 });
        if (method !== "GET") {
          data = JSON.parse(
            req.postDataJSON().files["todolist_data.json"].content,
          );
          version++;
        }
        await r.fulfill({
          headers: { etag: '"' + version + '"' },
          json: {
            id: "demo",
            files: { "todolist_data.json": { content: JSON.stringify(data) } },
          },
        });
      });
      await p.goto(
        require("node:url").pathToFileURL(process.cwd() + "/index.html").href,
      );
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      return p;
    }
    const a = await device();
    const add = (p, text) =>
      p.evaluate((text) => {
        taskInput.value = text;
        taskForm.requestSubmit();
      }, text);
    const sync = (p) => p.evaluate(() => todoCloudSync.syncOnResume());
    const state = () => Object.values(data.profileData)[0].taskState;
    assert(await a.evaluate(() => todoCloudSync.connect("fake", "", true)));
    const b = await device();
    assert(await b.evaluate(() => todoCloudSync.connect("fake", "demo", true)));
    await add(a, "first");
    await add(a, "second");
    await a.waitForFunction(
      () =>
        todoCloudSync._status === "synced" &&
        !hasPendingTaskSave &&
        !todoCloudSync.hasPendingCloudSave(),
      null,
      { timeout: 5000 },
    );
    assert.equal(state().unsorted.length, 2);
    const prev = requests.length;
    assert(await sync(b));
    assert.equal(requests.length, prev + 1);
    assert.equal(await b.evaluate(() => tasks.length), 2);
    // Rendering a pull should never schedule a new upload.
    assert.equal(await b.evaluate(() => hasPendingTaskSave), false);
    await b.evaluate(() => {
      sortTasks();
      flushPendingTaskSave();
    });
    assert(await sync(b));
    assert.equal(state().unsorted.length, 1);
    assert.equal(state().sorted.length, 1);
    await sync(a);
    assert.equal(await a.evaluate(() => tasks[0].text), "second");
    await a.evaluate(() => {
      document.querySelector(".toggle-subtasks-btn").click();
      const f = document.querySelector(".subtask-form");
      f.querySelector("input").value = "child";
      f.requestSubmit();
    });
    await sync(a);
    assert.equal(
      state().unsorted[0].subtasks.unsorted.length +
        state().sorted[0].subtasks.unsorted.length,
      1,
    );
    await a.evaluate(() => {
      addProfile("extra");
      taskInput.value = "fast";
      taskForm.requestSubmit();
      setSelectedProfile("extra");
    });
    await sync(a);
    assert(state().unsorted.some((t) => t.text === "fast"));
    fail = true;
    await add(a, "offline");
    assert.equal(await sync(a), false);
    assert(await a.evaluate(() => todoCloudSync.hasPendingCloudSave()));
    fail = false;
    await a.reload();
    await a.waitForFunction(
      () =>
        todoCloudSync._status === "synced" &&
        !todoCloudSync.hasPendingCloudSave(),
      null,
      { timeout: 5000 },
    );
    assert.equal(data.profileData.extra.taskState.unsorted[0].text, "offline");
    // A second edit arriving during PATCH must remain queued.
    await add(a, "before upload");
    duringUpload = () => add(a, "during upload");
    await sync(a);
    assert(await a.evaluate(() => todoCloudSync.hasPendingCloudSave()));
    await a.waitForFunction(() => !todoCloudSync.hasPendingCloudSave(), null, {
      timeout: 5000,
    });
    assert.equal(
      data.profileData.extra.taskState.unsorted.at(-1).text,
      "during upload",
    );

    // Resume without completing the priority comparison, then draft a subtask.
    await b.reload();
    await b.waitForFunction(() => profiles.includes("extra"));
    await b.evaluate(() => {
      document.querySelector(".toggle-subtasks-btn").click();
      document.querySelector(".subtask-form input").value = "draft";
    });
    await add(a, "remote");
    await sync(a);
    assert.equal(await sync(b), false);
    assert.equal(await b.inputValue(".subtask-form input"), "draft");
    await b.evaluate(
      () => (document.querySelector(".subtask-form input").value = ""),
    );
    assert(await sync(b));
    assert.equal(await b.locator(".subtask-form").count(), 1);
    assert.equal(
      await b.evaluate(
        () =>
          todoCloudSync
            .exportAllData()
            .profileData.extra.taskState.unsorted.at(-1).text,
      ),
      "remote",
    );
    const count = requests.length;
    await b.evaluate(() => todoCloudSync.setAutoSync(false));
    await add(b, "paused");
    await sync(b);
    assert.equal(requests.length, count);
    await b.evaluate(() => todoCloudSync.syncPendingOrLoad());
    assert(state().unsorted.some((t) => t.text === "paused"));
    assert.deepEqual(errors, []);
    console.log("passed", requests);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
