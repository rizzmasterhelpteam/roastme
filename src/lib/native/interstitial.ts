import { acquireFullscreenAd, adPreload } from "./ad-preload";
import { isAndroid } from "./platform";
import { AdMob, InterstitialAdPluginEvents } from "@capacitor-community/admob";

const testUnit = "ca-app-pub-3940256099942544/1033173712";
const unit = process.env.NEXT_PUBLIC_ADMOB_INTERSTITIAL_ID;
const interstitialAd = adPreload(unit, testUnit, false);

function schedule(account: string) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `roast-interstitial:${account}`;
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  return {
    current: saved?.day === day
      ? { day, replies: Number(saved.replies) || 0, pending: Number(saved.pending) || 0 }
      : { day, replies: 0, pending: 0 },
    save: (value: object) => localStorage.setItem(key, JSON.stringify(value)),
  };
}

function isMilestone(replies: number) {
  return replies >= 3 && (replies - 3) % 5 === 0;
}

export function preloadPendingInterstitial(account: string, generating = false) {
  if (!isAndroid() || !unit || document.visibilityState !== "visible") return;
  try {
    const { current } = schedule(account);
    if (current.pending > 0 || (generating && isMilestone(current.replies + 1)))
      void interstitialAd.preload();
  } catch { /* Storage availability should never interrupt chat. */ }
}

export function countInterstitialReply(account: string) {
  if (!isAndroid() || !unit) return;
  try {
    const { current, save } = schedule(account);
    current.replies++;
    // Keep one opportunity until a real break. Never queue a burst after a long chat.
    if (isMilestone(current.replies)) current.pending = 1;
    save(current);
    if (current.pending > 0 && document.visibilityState === "visible") void interstitialAd.preload();
  } catch { /* Storage availability should never interrupt chat. */ }
}

export async function showInterstitialAtBreak(account: string) {
  if (!isAndroid() || !unit || document.visibilityState !== "visible") return;
  const release = acquireFullscreenAd();
  if (!release) return;
  try {
    const { current } = schedule(account);
    if (!current.pending) return;
    // Only show a ready ad during this transition, never over the destination later.
    if (!interstitialAd.ready()) return;
    let finish!: () => void;
    const closed = new Promise<void>(resolve => { finish = resolve; });
    const listeners = [];
    try {
      listeners.push(await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, finish));
      listeners.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, error => {
        console.warn("AdMob rejected interstitial display", error);
        finish();
      }));
      listeners.push(await AdMob.addListener(InterstitialAdPluginEvents.Showed, () => {
        const latest = schedule(account);
        if (latest.current.day === current.day)
          latest.save({ ...latest.current, pending: 0 });
      }));
      const loadedAdId = interstitialAd.take();
      if (!loadedAdId) return;
      await AdMob.showInterstitial({ adId: loadedAdId });
      await closed;
    } finally { await Promise.allSettled(listeners.map(listener => listener.remove())); }
  } catch (error) { console.warn("Interstitial ad could not be shown", error); }
  finally { release(); }
}
