import {createHash} from "node:crypto";
const labDigest = "5b8f8ec5c54f1a24e3ab8856f07b2327d975731f0c828c8166789457061c99b2";
export function config(env: NodeJS.ProcessEnv) {
  const url=env.PANOKIT_J10D_LAB_URL??"", key=env.PANOKIT_J10D_PUBLIC_KEY??"", host=env.VERCEL_URL??"";
  if(env.VERCEL_ENV!=="preview"||env.VERCEL_GIT_COMMIT_REF!=="preview/j10d-native-auth-20261207"||env.PANOKIT_J10D_ENABLED!=="1")return null;
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||createHash("sha256").update(url).digest("hex")!==labDigest||!/^sb_publishable_[A-Za-z0-9_-]{10,200}$/.test(key)||!/^panokit-[a-z0-9-]+\.vercel\.app$/.test(host))return null;
  return {url,publishableKey:key,origin:"https://"+host};
}
