import { acquireFullscreenAd, adPreload } from "./ad-preload";
import { isAndroid } from "./platform";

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

export function preloadInterstitialOnOpen(account: string) {
  if (!isAndroid() || !unit) return;
  try {
    const { current } = schedule(account);
    const nextMilestone = current.replies < 3
      ? 3
      : 3 + (Math.floor((current.replies - 3) / 5) + 1) * 5;
    if (current.replies < 3 || current.pending > 0 || nextMilestone - current.replies <= 2)
      void interstitialAd.preload();
  } catch { /* Storage availability should never interrupt chat. */ }
}

export function countInterstitialReply(account: string) {
  if (!isAndroid() || !unit) return;
  try {
    const { current, save } = schedule(account);
    current.replies++;
    const offset = current.replies - 3;
    if (offset >= 0 && offset % 5 === 0) current.pending++;
    save(current);
    if (current.replies <= 3 || offset % 5 === 3 || offset % 5 === 4)
      void interstitialAd.preload();
  } catch { /* Storage availability should never interrupt chat. */ }
}

export async function showInterstitialAtBreak(account: string) {
  if (!isAndroid() || !unit || document.visibilityState !== "visible") return;
  const release = acquireFullscreenAd();
  if (!release) return;
  try {
    const { current, save } = schedule(account);
    if (!current.pending) return;
    if (!interstitialAd.take()) {
      void interstitialAd.preload();
      return;
    }
    const { AdMob, InterstitialAdPluginEvents } = await import("@capacitor-community/admob");
    let finish!: () => void;
    const closed = new Promise<void>(resolve => { finish = resolve; });
    const dismissed = await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, finish);
    try {
      const failed = await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, finish);
      try {
        await AdMob.showInterstitial({ adId: unit });
        const latest = schedule(account);
        if (latest.current.day === current.day)
          latest.save({ ...latest.current, pending: Math.max(0, latest.current.pending - 1) });
        await closed;
      } finally { await failed.remove(); }
    } finally { await dismissed.remove(); }
  } catch (error) { console.warn("Interstitial ad could not be shown", error); }
  finally { release(); }
}
