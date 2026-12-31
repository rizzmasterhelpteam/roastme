import { isNative } from "./platform";
import { AdMob, AdmobConsentStatus, type AdmobConsentInfo } from "@capacitor-community/admob";

let pending: Promise<AdmobConsentInfo> | undefined;
let allowed: { info: AdmobConsentInfo; at: number } | undefined;
export let consentRevision = 0;

async function requestConsentInfo() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      AdMob.requestConsentInfo(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Ad consent check timed out")), 8_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// UMP determines the applicable geography; never infer consent from app terms.
export function refreshAdConsent() {
  if (!isNative() || !process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID) return Promise.resolve(null);
  if (allowed && Date.now() - allowed.at < 5 * 60_000) return Promise.resolve(allowed.info);
  if (!pending) {
    pending = (async () => {
      let info = await requestConsentInfo();
      if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable)
        info = await AdMob.showConsentForm();
      if (info.canRequestAds) allowed = { info, at: Date.now() };
      return info;
    })().finally(() => { pending = undefined; });
  }
  return pending;
}
export async function openAdPrivacyChoices() {
  consentRevision++;
  allowed = undefined;
  const info = await requestConsentInfo();
  try {
    if (info.privacyOptionsRequirementStatus === "REQUIRED") await AdMob.showPrivacyOptionsForm();
    else if (info.isConsentFormAvailable && info.status === "REQUIRED") await AdMob.showConsentForm();
    else throw new Error("No additional ad consent choices are required in your region right now.");
  } finally {
    allowed = undefined;
  }
}
