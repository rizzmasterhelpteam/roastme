import { consentRevision, refreshAdConsent } from "./consent";
import { isAndroid } from "./platform";
import { AdMob } from "@capacitor-community/admob";

const testDevice = process.env.NEXT_PUBLIC_ADMOB_TEST_DEVICE;
let initialized: Promise<void> | undefined;
let fullscreen = false;
const MAX_PRELOAD_MS = 25_000;
const NATIVE_LOAD_TIMEOUT_MS = 120_000;

async function withLoadDeadline<T>(task: Promise<T>, timeout = MAX_PRELOAD_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("AdMob load timed out")), timeout);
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

export async function initializeAds() {
  if (!isAndroid() || !(await refreshAdConsent())?.canRequestAds) return false;
  const config = testDevice
    ? { initializeForTesting: true, testingDevices: [testDevice] }
    : {};
  initialized ??= withLoadDeadline(AdMob.initialize(config)).catch(error => {
    initialized = undefined;
    throw error;
  });
  await initialized;
  return true;
}

type Verification = { userId: string; customData: string };

export function adPreload(adId: string | undefined, testId: string, rewarded: boolean) {
  let loaded: { id: string; at: number; intent?: string; revision: number } | undefined;
  let pending: Promise<boolean> | undefined;
  let loadingIntent: string | undefined;

  function ready(intent?: string) {
    if (loaded && loaded.intent === intent && loaded.revision === consentRevision &&
        Date.now() - loaded.at < 55 * 60_000)
      return loaded;
  }

  async function preload(ssv?: Verification): Promise<boolean> {
    if (!isAndroid() || !adId || rewarded !== Boolean(ssv)) return false;
    if (ready(ssv?.customData)) return true;
    if (!pending) {
      loadingIntent = ssv?.customData;
      pending = (async () => {
        const revision = consentRevision;
        if (!(await initializeAds()) || document.visibilityState !== "visible") return false;
        if (revision !== consentRevision) return false;
        const options = { adId, isTesting: adId === testId };
        const request = rewarded
          ? AdMob.prepareRewardVideoAd({ ...options, ssv })
          : AdMob.prepareInterstitial(options);
        // Release the slot if the native bridge loses its completion callback.
        const result = await withLoadDeadline(request, NATIVE_LOAD_TIMEOUT_MS);
        loaded = { id: result.adUnitId || adId, at: Date.now(), intent: ssv?.customData, revision };
        return revision === consentRevision;
      })().catch(error => {
        console.warn("Ad preload failed", { rewarded, error });
        return false;
      }).finally(() => { pending = undefined; });
    }
    // Capacitor stores one native ad per unit. A JS timeout doesn't cancel that load.
    // Keep the original promise so a late match is available on the next attempt.
    if (loadingIntent !== ssv?.customData) return false;
    try {
      return await withLoadDeadline(pending);
    } catch (error) {
      console.warn("Still waiting for AdMob", { rewarded, error });
      return false;
    }
  }

  return {
    preload,
    loading: () => Boolean(pending),
    ready: () => Boolean(ready()),
    take(intent?: string) {
      if (document.visibilityState !== "visible") return;
      const ad = ready(intent);
      if (ad) loaded = undefined;
      return ad?.id;
    },
  };
}

export const rewardedAd = adPreload(
  process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID,
  "ca-app-pub-3940256099942544/5224354917",
  true,
);
