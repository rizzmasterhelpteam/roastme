import { refreshAdConsent } from "./consent";
import { isAndroid } from "./platform";
import { AdMob } from "@capacitor-community/admob";

const testDevice = process.env.NEXT_PUBLIC_ADMOB_TEST_DEVICE;
let initialized: Promise<void> | undefined;
let fullscreen = false;
const MAX_PRELOAD_MS = 25_000;

async function withLoadDeadline<T>(task: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("AdMob load timed out")), MAX_PRELOAD_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function acquireFullscreenAd() {
  if (fullscreen) return;
  fullscreen = true;
  return () => { fullscreen = false; };
}

export function adPreload(adId: string | undefined, testId: string, rewarded: boolean) {
  let loaded: { id: string; at: number } | undefined;
  let pending: Promise<boolean> | undefined;
  const ready = () => loaded && Date.now() - loaded.at < 55 * 60_000 ? loaded : undefined;
  function preload(ssv?: { userId: string; customData: string }): Promise<boolean> {
    if (!isAndroid() || !adId || (rewarded && !ssv)) return Promise.resolve(false);
    if (!rewarded && ready()) return Promise.resolve(true);
    return pending ??= (async () => {
      if (!(await refreshAdConsent())?.canRequestAds) {
        console.warn("Ad request blocked by consent status", { rewarded });
        return false;
      }
      const config = testDevice
        ? { initializeForTesting: true, testingDevices: [testDevice] }
        : {};
      initialized ??= withLoadDeadline(AdMob.initialize(config)).catch(error => {
        initialized = undefined;
        throw error;
      });
      await initialized;
      const options = { adId, isTesting: adId === testId };
      const result = await withLoadDeadline(rewarded
        ? AdMob.prepareRewardVideoAd({ ...options, ssv })
        : AdMob.prepareInterstitial(options));
      loaded = { id: result.adUnitId || adId, at: Date.now() };
      return true;
    })().catch(error => {
      console.warn("Ad preload failed", { rewarded, error });
      return false;
    }).finally(() => { pending = undefined; });
  }
  return {
    preload,
    take() {
      const ad = ready();
      loaded = undefined;
      return ad?.id;
    },
  };
}

export const rewardedAd = adPreload(
  process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID,
  "ca-app-pub-3940256099942544/5224354917",
  true,
);
