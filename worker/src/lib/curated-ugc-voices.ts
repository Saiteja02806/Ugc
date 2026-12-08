import type { AudioVoice } from "./audio-contract.ts";

/**
 * Curated, verified ElevenLabs Voice Library social-media & UGC creator voices.
 * Every entry is verified standard 1x billing (`rate: 1`, `free_users_allowed: true`),
 * callable directly via `/v1/text-to-speech/{voice_id}/with-timestamps` on `eleven_v4`
 * without consuming custom account voice slots, and backed by a permanent
 * `storage.googleapis.com/eleven-public-prod` sample preview URL.
 */
export const CURATED_UGC_VOICES: readonly AudioVoice[] = [
  {
    id: "eXpIbVcVbLo8ZJQDlDnl",
    name: "Siren - Natural Conversational Creator",
    description: "Natural, realistic young American female creator voice ideal for UGC hooks, explainers, and social reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/cbfaa74d559547979fa92c07eae49b0f/voices/eXpIbVcVbLo8ZJQDlDnl/nvbKCMRoZnwNqgIhVjJE.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "natural", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "6u6JbqKdaQy89ENzLSju",
    name: "Brielle - Gen-Z Social & Podcast Creator",
    description: "Warm, unfiltered Gen-Z American female creator with organic cadence for TikTok, Reels, and founder stories.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/UtY8SzQcynWj6pnllKYZlJLRAaI3/voices/6u6JbqKdaQy89ENzLSju/3xgkujlukdHHhcsdsQsY.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "conversational", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "kPzsL2i3teMYv0FxEYQ6",
    name: "Brittney - Fun & Youthful Social Media",
    description: "Vibrant, upbeat young American female voice for energetic product reveals, hot takes, and viral hooks.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/custom/voices/kPzsL2i3teMYv0FxEYQ6/4sLh92VdgT3Hppimhb4W.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "jqcCZkN6Knx8BJ5TBdYR",
    name: "Zara - Warm Confident Founder",
    description: "Warm, clear, confident 20s-30s American female creator voice for SaaS walkthroughs and brand storytelling.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/XKwEw9ihVRMYSZkGwKydUfpES0B3/voices/jqcCZkN6Knx8BJ5TBdYR/JKHbp9CMKBoqcDFfzWIf.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "confident", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "tnSpp4vdxKPjI9w0GnoV",
    name: "Hope - Upbeat & Clear Creator",
    description: "Bright, expressive young American female voice great for app demos, tutorials, and high-retention reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/custom/voices/tnSpp4vdxKPjI9w0GnoV/LiIyxRT1qFJ1QJPr8sWl.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "bxiObU1YDrf7lrFAyV99",
    name: "Ashley - Energetic TikTok Creator",
    description: "Young, lively American female voice tailored for fast-paced TikTok, YouTube Shorts, and trend hooks.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/15682eb6c1c24fbbafbaf263d560dcff/voices/bxiObU1YDrf7lrFAyV99/53MTM7dRlSHo8IsE5F9z.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "energetic", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "lcMyyd2HUfFzxdCaC4Ta",
    name: "Lucy - Fresh & Casual British",
    description: "Youthful, engaging British female creator voice for natural storytelling and crisp app explainers.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/On0pjHuDnweq0BS7b0qVjhIq37i1/voices/lcMyyd2HUfFzxdCaC4Ta/iutd7IQOhAGGiTAJT0X8.mp3",
    labels: { gender: "female", accent: "british", age: "young", descriptive: "casual", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "llsUsrN3CKAHdUcqg2c6",
    name: "Kalpana G - Casual Gen-Z Creator",
    description: "Unfiltered, relatable young Indian English creator voice built for vlogs, reels, and everyday product tips.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/ed9b05e6324c457685490352e9a1ec90/voices/llsUsrN3CKAHdUcqg2c6/uyYh7yr60JSvIPFUlyqL.mp3",
    labels: { gender: "female", accent: "indian", age: "young", descriptive: "casual", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "vChnJZ1Cu89g2XXumPfT",
    name: "Lara - Natural & Relatable Creator",
    description: "Easygoing, relatable young American female creator for everyday storytelling, founder clips, and product walkthroughs.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/66d4b7385fb547d4ac4ac9a74e0088a2/voices/vChnJZ1Cu89g2XXumPfT/5XY4H832Mhg0j83oFGRj.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "casual", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "K7W7zLWeGoxU9YqWoB7A",
    name: "Rachel - Clear Social Narrator",
    description: "Warm, clear American female voice tailored for SaaS explainers, lifestyle ads, and brand storytelling.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/ASpWtpoIb8QO6ihmDnPl9KOrd4s1/voices/K7W7zLWeGoxU9YqWoB7A/JyYCTsdVf8ikvvri5CTU.mp3",
    labels: { gender: "female", accent: "american", age: "middle_aged", descriptive: "warm", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "19STyYD15bswVz51nqLf",
    name: "Samara - Smooth Calm British",
    description: "Trustworthy, relaxed British female voice with smooth conversational delivery for calm explainers and stories.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/65ce3d25b2034bf0b490a868052eff08/voices/19STyYD15bswVz51nqLf/zl9HbPmiEEiOdhvLunad.mp3",
    labels: { gender: "female", accent: "british", age: "middle_aged", descriptive: "calm", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "S9NKLs1GeSTKzXd9D0Lf",
    name: "Haley - Dynamic Social Bestie",
    description: "Dynamic, attention-grabbing young American female creator built to stop the scroll on TikTok and Reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/rWKQlZ0WUUMlWJcsSkUfZvyTXW02/voices/S9NKLs1GeSTKzXd9D0Lf/KAsJklE9Nwv1hnkTqhAV.mp3",
    labels: { gender: "female", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "rPMkKgdwgIwqv4fXgR6N",
    name: "Tyler - Clear US YouTube Creator",
    description: "Authentic young American male creator talking straight to camera with upbeat YouTube and Shorts energy.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/xwEHmhRNEkVoScLi7xXIjrEFik13/voices/rPMkKgdwgIwqv4fXgR6N/E7k618SwZ4QYQr8ncO4w.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "ERYeNqTplW8htIcCth1H",
    name: "Jacob L. - Authentic UGC & Demos",
    description: "Natural American male voice crafted for conversational UGC ads, SaaS product demos, and founder clips.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/dfc85ff9a8d641938ae0bcc9d59f4a11/voices/ERYeNqTplW8htIcCth1H/NY9SZtVF3MsLVlPUl9KE.mp3",
    labels: { gender: "male", accent: "american", age: "middle_aged", descriptive: "casual", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "VlUmeC1Uzj3NnwiVR9K9",
    name: "Julius - Relaxed Confident Creator",
    description: "Conversational, authentic young American male voice with a relaxed, confident social storytelling cadence.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/8lgUsXj2nMWOHUuXEXzt2gWNQRu1/voices/VlUmeC1Uzj3NnwiVR9K9/4MMWFp3YCpBtPu9hQLcQ.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "chill", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "x8xv0H8Ako6Iw3cKXLoC",
    name: "Haven Sands - Energetic Millennial",
    description: "Youthful, energetic American male creator voice with punchy delivery for short-form social reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/custom/voices/x8xv0H8Ako6Iw3cKXLoC/b4tgcLJA57sIBjGGKshB.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "8CjmkufHc22WbMZEBHbm",
    name: "Nathaniel C - Expressive British Creator",
    description: "Energetic, expressive British male voice built for fast-paced social media explainers and hooks.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/ed9b05e6324c457685490352e9a1ec90/voices/8CjmkufHc22WbMZEBHbm/5jyRde4sqaGOeJDrLFkc.mp3",
    labels: { gender: "male", accent: "british", age: "middle_aged", descriptive: "expressive", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "Q0Co3mt4NHZCSmKqCMMo",
    name: "Sanchit K - Raw Young Energetic",
    description: "Youthful, unscripted Indian English male creator energy built for high-retention reels and founder demos.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/ed9b05e6324c457685490352e9a1ec90/voices/Q0Co3mt4NHZCSmKqCMMo/V07PeCiChWrHmej8QFmH.mp3",
    labels: { gender: "male", accent: "indian", age: "young", descriptive: "excited", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "q0IMILNRPxOgtBTS4taI",
    name: "Drew - Casual & Curious Explainer",
    description: "Curious, approachable young American male creator built for tips, tutorials, and rapid SaaS walkthroughs.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/b2109416c7514449a5f06540d10f0e73/voices/q0IMILNRPxOgtBTS4taI/jKxasnssCutKQDSwe1bV.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "curious", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "y0s2ExEMuum3muUnA6Zd",
    name: "Marcus - Bright & Clear Hook",
    description: "Bright, upbeat young American male creator with crisp delivery that hooks viewers in the first two seconds.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/user_7801kf3bd6neey8vehqngkcb0r4c/voices/y0s2ExEMuum3muUnA6Zd/5TXfB5O5rQnIoAihDhsi.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "upbeat", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "6OzrBCQf8cjERkYgzSg8",
    name: "Jamal - Chill Conversational",
    description: "Laid-back, natural young American male creator voice with effortless cadence for casual social storytelling.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/custom/voices/6OzrBCQf8cjERkYgzSg8/YmWdAA5ju6tNyK5Zl104.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "chill", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "UaYTS0wayjmO9KD1LR4R",
    name: "Asher - Charismatic British Creator",
    description: "Smooth, charismatic young British male creator voice with confident energy for product hacks and demos.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/workspace/f1affe425a5841d88b0c1f6aa4666fc0/voices/UaYTS0wayjmO9KD1LR4R/EKm8pgubX31EKqlrFvpE.mp3",
    labels: { gender: "male", accent: "british", age: "young", descriptive: "confident", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "PGoKnSD4gKn2aS99wOR2",
    name: "Brian S. - Calm Founder Storyteller",
    description: "Calm, trustworthy American male voice ideal for founder insights, SaaS case studies, and narrative reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/bgpBE6gSOyTdn8Y2GyApxwoSwUw1/voices/PGoKnSD4gKn2aS99wOR2/NsWL2zUTSOa1f67T3uO8.mp3",
    labels: { gender: "male", accent: "american", age: "middle_aged", descriptive: "calm", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
  {
    id: "mhgBlD8CmCSdwLDOIJpA",
    name: "Pulse - Fast Viral Headlines",
    description: "Sharp, modern, high-energy American male creator built for urgent hooks, viral updates, and launch reels.",
    previewUrl: "https://storage.googleapis.com/eleven-public-prod/database/user/Rpsyy5oJ1nMlsjotn23vpSaxrqp1/voices/mhgBlD8CmCSdwLDOIJpA/vQeSUJ6pfP31qame8JdD.mp3",
    labels: { gender: "male", accent: "american", age: "young", descriptive: "hyped", use_case: "social_media" },
    category: "ugc",
    private: false,
    available: true,
  },
];

export const DEFAULT_CURATED_UGC_VOICE_ID = CURATED_UGC_VOICES[0]!.id;

/**
 * Merges curated social-media UGC creator voices ahead of the account's default
 * ElevenLabs voices while preserving user private clones (`private: true`) first
 * or cleanly deduplicated by voice ID and honoring account generation availability.
 */
export function mergeTalkingHeadVoiceCatalogue(
  accountVoices: readonly AudioVoice[],
  options: { canGenerate: boolean; catalogueSource: "account" | "public-preview" | null },
): AudioVoice[] {
  const accountCanGenerate =
    options.canGenerate &&
    options.catalogueSource !== "public-preview" &&
    accountVoices.some((voice) => voice.available);

  const privateVoices: AudioVoice[] = [];
  const otherVoices: AudioVoice[] = [];
  const seen = new Set<string>();

  for (const voice of accountVoices) {
    if (!voice || typeof voice.id !== "string" || !voice.id.trim()) continue;
    if (voice.private) {
      privateVoices.push(voice);
      seen.add(voice.id);
    }
  }

  const curated: AudioVoice[] = [];
  for (const voice of CURATED_UGC_VOICES) {
    if (seen.has(voice.id)) continue;
    seen.add(voice.id);
    curated.push({
      ...voice,
      available: accountCanGenerate,
    });
  }

  for (const voice of accountVoices) {
    if (!voice || typeof voice.id !== "string" || !voice.id.trim() || voice.private) continue;
    if (seen.has(voice.id)) continue;
    seen.add(voice.id);
    otherVoices.push(voice);
  }

  return [...privateVoices, ...curated, ...otherVoices];
}
