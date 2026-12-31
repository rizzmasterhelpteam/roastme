import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

// Exercise the real Capacitor proxy with a fake native bridge. Never contact AdMob.
const storage = new Map<string, string>();
const listeners = new Map<string, () => void>();
const calls: string[] = [];
const page = { visibilityState: "visible" };
let finishLoad: () => void;
let allowAds = false;
const methods = ["requestConsentInfo", "initialize", "prepareInterstitial",
  "showInterstitial", "prepareRewardVideoAd"];
process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID = "reward";
process.env.NEXT_PUBLIC_ADMOB_INTERSTITIAL_ID = "interstitial";
Object.assign(globalThis, {
  androidBridge: {},
  document: page,
  localStorage: {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  },
  Capacitor: {
    PluginHeaders: [{ name: "AdMob", methods: [
      ...methods.map(name => ({ name, rtype: "promise" })),
      { name: "addListener" }, { name: "removeListener" },
    ] }],
    nativeCallback(_: string, method: string, options: { eventName: string }, listener: () => void) {
      if (method === "addListener") listeners.set(options.eventName, listener);
      else listeners.delete(options.eventName);
    },
    async nativePromise(_: string, method: string) {
      calls.push(method);
      if (method === "requestConsentInfo") return { canRequestAds: allowAds };
      if (method.startsWith("prepare")) {
        await new Promise<void>(resolve => { finishLoad = resolve; });
        return { adUnitId: method === "prepareInterstitial" ? "interstitial" : "reward" };
      }
      if (method === "showInterstitial") {
        listeners.get("interstitialAdShowed")!();
        listeners.get("interstitialAdDismissed")!();
      }
    },
  },
});
const count = (name: string) => calls.filter(call => call === name).length;

test("interstitials load only when due, survive a missed break and reset daily", async () => {
  const { countInterstitialReply, preloadPendingInterstitial, showInterstitialAtBreak } =
    await import("../src/lib/native/interstitial");
  const reply = () => countInterstitialReply("free");
  const leave = () => showInterstitialAtBreak("free");
  preloadPendingInterstitial("free");
  reply();
  reply();
  await flush();
  assert.equal(calls.length, 0);
  reply();
  await flush();
  assert.equal(count("requestConsentInfo"), 1);
  assert.equal(count("prepareInterstitial"), 0);
  allowAds = true;
  preloadPendingInterstitial("free");
  preloadPendingInterstitial("free");
  await flush();
  await leave();
  finishLoad();
  await flush();
  assert.equal(count("prepareInterstitial"), 1);
  assert.equal(count("showInterstitial"), 0);
  await showInterstitialAtBreak("another-account");
  page.visibilityState = "hidden";
  await leave();
  assert.equal(count("showInterstitial"), 0);
  page.visibilityState = "visible";
  await Promise.all([leave(), leave()]);
  await leave();
  assert.equal(count("showInterstitial"), 1);
  assert.equal(listeners.size, 0);
  for (let i = 4; i <= 7; i++) reply();
  await flush();
  assert.equal(count("prepareInterstitial"), 1);
  preloadPendingInterstitial("free", true);
  await flush();
  assert.equal(count("prepareInterstitial"), 2);
  finishLoad();
  await flush();
  await leave();
  assert.equal(count("showInterstitial"), 1);
  reply();
  await flush();
  assert.equal(count("prepareInterstitial"), 2);
  storage.set("roast-interstitial:free", JSON.stringify({ day: "2000-01-01", pending: 1, replies: 8 }));
  await leave();
  assert.equal(count("showInterstitial"), 1);
});

test("late rewarded load can be used once by the original intent on retry", async t => {
  const { rewardedAd } = await import("../src/lib/native/ad-preload");
  allowAds = true;
  const ssv = { userId: "free", customData: "intent" };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = rewardedAd.preload(ssv);
  await flush();
  t.mock.timers.tick(25_001);
  assert.equal(await first, false);
  const retry = rewardedAd.preload(ssv);
  finishLoad();
  assert.equal(await retry, true);
  assert.equal(await rewardedAd.preload(ssv), true);
  assert.equal(count("prepareRewardVideoAd"), 1);
  assert.equal(rewardedAd.take("different-intent"), undefined);
  page.visibilityState = "hidden";
  assert.equal(rewardedAd.take("intent"), undefined);
  page.visibilityState = "visible";
  assert.equal(rewardedAd.take("intent"), "reward");
  assert.equal(rewardedAd.take("intent"), undefined);
});
