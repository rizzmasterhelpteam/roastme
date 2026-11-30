import { refreshAdConsent } from "./consent";
import { isAndroid } from "./platform";

const adMob = () => import("@capacitor-community/admob").then(({ AdMob }) => AdMob);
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
  function preload(): Promise<boolean> {
    if (!isAndroid() || !adId) return Promise.resolve(false);
    if (ready()) return Promise.resolve(true);
    return pending ??= (async () => {
      if (!(await refreshAdConsent())?.canRequestAds) {
        console.warn("Ad request blocked by consent status", { rewarded });
        return false;
      }
      const sdk = await adMob();
      initialized ??= withLoadDeadline(sdk.initialize()).catch(error => {
        initialized = undefined;
        throw error;
      });
      await initialized;
      const options = { adId, isTesting: adId === testId };
      const result = await withLoadDeadline(rewarded
        ? sdk.prepareRewardVideoAd(options)
        : sdk.prepareInterstitial(options));
      loaded = { id: result.adUnitId || adId, at: Date.now() };
      return true;
    })().catch(error => {
      console.warn("Ad preload failed", { rewarded, error });
      return false;
    }).finally(() => { pending = undefined; });
  }
  return {
    preload,
    async waitForAd(timeoutMs = 15_000) {
      const deadline = Date.now() + timeoutMs;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<false>(resolve => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      });
      try {
        while (Date.now() < deadline) {
          if (await Promise.race([preload(), timeout])) return true;
          const remaining = deadline - Date.now();
          if (remaining <= 0) return false;
          await new Promise(resolve => setTimeout(resolve, Math.min(2000, remaining)));
        }
        return false;
      } finally { clearTimeout(timer); }
    },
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
