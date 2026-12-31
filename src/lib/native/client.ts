import { appInstanceId } from "@/lib/app-instance";
import { apiOrigin, SecureSession } from "./platform";
import { nativeDemo } from "./demo";

import { acquireFullscreenAd, rewardedAd } from "./ad-preload";
import { AdMob, RewardAdPluginEvents } from "@capacitor-community/admob";

import { registerPlugin } from "@capacitor/core";
import { browserSupabase } from "@/lib/supabase";
type Plan = {
  plan: string;
  productId: string;
  basePlanId: string;
  offerToken: string;
  priceString: string;
  period: string;
};
type Receipt = { signedData: string; signature: string };
const PlayBilling = registerPlugin<{
  products(options: { products: unknown[] }): Promise<{ products: Plan[] }>;
  purchase(options: {
    productId: string;
    offerToken: string;
    accountId: string;
  }): Promise<{ purchases: Receipt[] }>;
  restore(): Promise<{ purchases: Receipt[] }>;
}>("PlayBilling");
async function loadPlayPlans(products: unknown[]) {
  const found = await PlayBilling.products({ products });
  const wrap = (plan: string) => {
    const product = found.products.find((p) => p.plan === plan);
    return product ? { product } : undefined;
  };
  return { weekly: wrap("weekly"), monthly: wrap("monthly") };
}
export async function nativePlans(userId: string) {
  const session = (await browserSupabase()?.auth.getSession())?.data.session;
  if (!session || session.user.id !== userId)
    throw new Error("Sign in to view subscription prices.");
  const status = await nativeRequest(
    "billing/status",
    undefined,
    session.access_token,
    userId,
  );
  if (status.status !== 200)
    throw new Error(status.data.error || "Unable to load subscription plans.");
  return {
    ...(await loadPlayPlans(status.data.products)),
    configured: status.data.configured === true,
  };
}
// The backend intent expires after ten minutes. Reuse it briefly across failed
// loads so retries can pick up a late match without creating a second intent.
let rewardIntent: {
  userId: string;
  intentId: string;
  verification?: string;
  expiresAt: number;
} | undefined;

export async function nativeRequest(
  path: string,
  body?: Record<string, unknown>,
  token?: string,
  userId?: string,
): Promise<{ status: number; data: any }> {
  const origin = apiOrigin();
  if (!origin) {
    const result = await nativeDemo(path, body);
    if (path === "account/delete" && result.status === 200) {
      const { clearNotificationData } = await import("./notifications");
      await clearNotificationData().catch(() => {});
    }
    return result;
  }
  if (!origin.startsWith("https://"))
    throw new Error("Android requires a secure HTTPS API URL.");
  const cacheKey = `roast-history:${userId || "guest"}`;
  const request = async (route: string, data?: Record<string, unknown>) => {
    try {
      const res = await fetch(`${origin}/api/${route}`, {
        method: data ? "POST" : "GET",
        headers: {
          "X-Roast-Instance": appInstanceId(),
          ...(data ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
        signal: AbortSignal.timeout(90000),
      });
      const payload = await res.json();
      if (res.ok && (route === "state" || payload.state)) {
        const state = route === "state" ? payload : payload.state;
        await SecureSession.set({
          key: cacheKey,
          value: JSON.stringify(state),
        }).catch(() => {});
      }
      if (res.ok && route === "account/delete") {
        await SecureSession.remove({ key: cacheKey });
        const { clearNotificationData } = await import("./notifications");
        await clearNotificationData().catch(() => {});
      }
      return { status: res.status, data: payload };
    } catch (error) {
      if (route === "state" && userId) {
        const cached = await SecureSession.get({ key: cacheKey });
        if (cached.value)
          return { status: 200, data: JSON.parse(cached.value) };
      }
      throw error;
    }
  };
  if (path === "billing/checkout" || path === "billing/restore") {
    if (!token || !userId) throw new Error("Sign in before making a purchase.");
    const available = await request("billing/status");
    if (available.status !== 200) return available;
    if (!available.data.configured)
      throw new Error(
        "Google Play verification is not configured yet. No payment has been taken.",
      );
    let result: { purchases: Receipt[] };
    if (path === "billing/checkout") {
      const plans = await loadPlayPlans(available.data.products);
      const selected = body?.plan === "weekly" ? plans.weekly : plans.monthly;
      if (!selected)
        throw new Error(
          "This subscription is not available in Google Play yet.",
        );
      result = await PlayBilling.purchase({
        productId: selected.product.productId,
        offerToken: selected.product.offerToken,
        accountId: available.data.accountId,
      });
    } else result = await PlayBilling.restore();
    return request("billing/sync", { purchases: result.purchases });
  }

  if (path === "billing/manage") {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({
      url: "https://play.google.com/store/account/subscriptions?package=com.roastmeai.vantalum",
    });
    return request("state");
  }
  if (path === "rewards/ad") {
    const adId = process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID;
    if (!adId || !userId)
      throw new Error(
        "Rewarded ads are not configured yet. Your free credits reset at 00:00 UTC.",
      );
    let release = acquireFullscreenAd();
    if (!release) throw new Error("An ad is already open. Try again shortly.");
    const placement = location.href;
    try {
      const now = Date.now();
      if (!rewardIntent || rewardIntent.userId !== userId || now >= rewardIntent.expiresAt) {
        const intent = await request("rewards/intent", { verification: "ssv" });
        if (intent.status !== 200) return intent;
        const { intentId, verification } = intent.data;
        if (!intentId) throw new Error("Couldn’t start the reward. Please try again.");
        const midnightUtc = (Math.floor(now / 86400000) + 1) * 86400000;
        const expiresAt = Math.min(now + 5 * 60_000, midnightUtc);
        rewardIntent = { userId, intentId, verification, expiresAt };
      }
      const { intentId, verification } = rewardIntent;
      // The SDK binds verification metadata at load time, before the ad is shown.
      if (!(await rewardedAd.preload({ userId, customData: intentId }))) {
        if (rewardedAd.loading()) throw new Error("The ad is still loading. Tap Watch an ad again in a moment.");
        throw new Error("No rewarded ad is available right now. Try again shortly.");
      }
      let close!: (result: "dismissed" | "failed") => void;
      const closed = new Promise<"dismissed" | "failed">(resolve => { close = resolve; });
      const dismissed = await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => close("dismissed"));
      try {
        const failed = await AdMob.addListener(RewardAdPluginEvents.FailedToShow, error => {
          console.warn("Rewarded ad could not be shown", error);
          close("failed");
        });
        try {
          const session = (await browserSupabase()?.auth.getSession())?.data.session;
          if (session?.user.id !== userId || placement !== location.href || Date.now() >= rewardIntent.expiresAt)
            throw new Error("Tap Watch an ad again to continue.");
          const loadedAdId = rewardedAd.take(intentId);
          if (!loadedAdId) throw new Error("Return to the app and tap Watch an ad again.");
          const result = await Promise.race([
            AdMob.showRewardVideoAd({ adId: loadedAdId }).then(() => "earned" as const),
            closed,
          ]);
          if (result === "failed") throw new Error("The ad couldn’t open. Tap Watch an ad to retry.");
          rewardIntent = undefined;
          if (result === "dismissed") throw new Error("Finish watching the ad to earn credits.");
          await closed;
          // Verification can take several seconds after the native ad has closed.
          release();
          release = undefined;
          // Compatibility with the previous API during the staged server rollout.
          if (verification === undefined) {
            const claimed = await request("rewards/claim", { intentId });
            if (claimed.status === 200) return claimed;
            // A signed callback may already have fulfilled this intent.
          }
          for (const delay of [0, 1000, 2000, 3000, 5000]) {
            if (delay) await new Promise(resolve => setTimeout(resolve, delay));
            const result = await request("rewards/status?intent=" + encodeURIComponent(intentId));
            if (result.data.verified) {
              const refreshed = await request("state");
              if (refreshed.status !== 200) return refreshed;
              return { status: 200, data: { state: refreshed.data } };
            }
          }
          throw new Error("Reward verification is pending. Reopen the app to refresh your credits.");
        } finally { await failed.remove(); }
      } finally { await dismissed.remove(); }
    } finally { release?.(); }
  }
  return request(path, body);
}
