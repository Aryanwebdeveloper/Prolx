// Isolated Chromium test. All HTTP calls are intercepted, including the document.
const { chromium } = require("playwright"),
  esbuild = require("esbuild"),
  assert = require("node:assert/strict");
async function run() {
  const result = await esbuild.build({
    stdin: {
      contents: `
import {createRoot} from 'react-dom/client'
import {ShiftActions} from './src/components/prolx-os/shift-actions'
createRoot(document.getElementById('test')).render(<ShiftActions org="00000000-0000-4000-8000-000000000001" review={(d,t)=>document.title=d+" "+t}/>)
`,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "navigation",
        setup(api) {
          api.onResolve({ filter: /^next\/navigation$/ }, () => ({
            path: "router",
            namespace: "stub",
          }));
          api.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: "export function useRouter(){return {refresh(){}}}",
          }));
        },
      },
    ],
  });
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 360, height: 800 } });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.log("JS", e.message));
    let active = null,
      writes = 0,
      mode = "denied",
      allow = true;
    await p.route("**/*", async (route) => {
      const req = route.request();
      if (req.url() === "https://local.invalid/")
        return route.fulfill({
          contentType: "text/html",
          body: '<div id="test"></div><script src="/test.js"></script>',
        });
      if (req.url().endsWith("test.js"))
        return route.fulfill({
          contentType: "text/javascript",
          body: result.outputFiles[0].text,
        });
      if (!req.url().includes("/api/attendance/event")) return route.abort();
      if (req.method() === "GET")
        return route.fulfill({
          status: allow ? 200 : 503,
          json: {
            session: active,
            actor: "test",
            started: active ? "2026-12-17T04:12:00Z" : null,
            office: "Synthetic",
            required: true,
            timezone: "Asia/Karachi",
            date: "2026-12-18",
            shiftDate: active ? "2026-12-17" : null,
          },
        });
      const action = req.postDataJSON();
      writes++;
      if (action.eventType === "check_in") {
        assert.equal(action.accuracy, 8);
        active = action.eventId;
        return route.abort();
      }
      assert.equal(action.metadata.session, active);
      active = null;
      return route.fulfill({ json: { ok: true } });
    });
    await p.addInitScript(() => {
      window.stopped = 0;
      Object.defineProperty(navigator, "geolocation", {
        value: {
          watchPosition(ok, err, options) {
            if (options.maximumAge !== 0 || !options.enableHighAccuracy)
              throw Error("bad options");
            setTimeout(() => {
              if (window.mode === "denied") return err({ code: 1 });
              for (const a of [15, 8, 12])
                ok({
                  timestamp: Date.now(),
                  coords: {
                    latitude: window.mode === "conflict" && a === 12 ? 1 : 0,
                    longitude: 0,
                    accuracy: a,
                  },
                });
            }, 10);
            return 1;
          },
          clearWatch() {
            window.stopped++;
          },
        },
      });
    });
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto("https://local.invalid/");
    for (const item of ["denied", "conflict", "inside"]) {
      await p.evaluate((x) => (window.mode = x), item);
      await click(item === "denied" ? "Check in" : "Retry location");
      if (item !== "inside") {
        await p
          .getByText(
            item === "denied" ? /permission denied/ : /confirm your location/,
          )
          .waitFor();
        assert.equal(writes, 0);
        await click("Request review");
        assert.match(await p.title(), /2026-12-18 /);
      }
    }
    await p.getByText(/Checked in at 9:12 AM/).waitFor();
    assert.equal(writes, 1);
    assert.equal(await p.evaluate(() => stopped), 3);
    await p.reload();
    await p.getByText(/2026-12-17/).waitFor();
    assert.equal(
      await p.getByRole("button", { name: "Check in", exact: true }).count(),
      0,
    );
    await click("Check out");
    await p.getByRole("button", { name: "Check in", exact: true }).waitFor();
    assert.equal(writes, 2);
    assert.equal(active, null);
    allow = false;
    await p.reload();
    await p.getByText(/Status unavailable/).waitFor();
    assert.equal(
      await p.getByRole("button", { name: "Check in", exact: true }).count(),
      0,
    );
    console.log(
      "PASS denial, conflicting fixes, cleanup, review timestamp, dropped response recovery, overnight reload at 9:12 AM Karachi, targeted checkout, status failure locks check-in",
    );
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
