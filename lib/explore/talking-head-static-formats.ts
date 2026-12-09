import type {
  CutoutStyle,
  CutoutTextOverlayBeat,
  ExploreProductFit,
  ExploreWorkflowRecipe,
} from "./workflow-recipes.ts";

export type StaticTalkingHeadBlueprint = {
  hookFormula?: string;
  demoCoachingTip?: string;
  voiceSpeed?: number;
  deliveryStyle?: string;
  recommendedCutoutLayout?:
    | "bottom_right_fixed"
    | "bottom_left_fixed"
    | "center_to_bottom_left"
    | "corner_hop"
    | "bottom_center_fixed";
  avoidCopying?: string;
  cutoutStyle?: CutoutStyle;
  cutoutOutlineDefault?: boolean;
  cutoutGestureCue?: string;
  reactionMotionPrompt?: string;
  reactionDurationSeconds?: number;
  cutoutEndsAtSplit?: boolean;
  overlayHook?: string;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  clarityFrameSeconds?: number;
  hookCaptionStyle?: string;
  defaultDemoAudioMode?: "voiceover" | "original";
};

export type StaticTalkingHeadCutMarker = {
  label: string;
  startSeconds: number;
  endSeconds?: number;
};

export type StaticTalkingHeadFormatProfile = {
  workflowRecipe: Extract<
    ExploreWorkflowRecipe,
    "talking_head_full" | "talking_head_demo" | "talking_head_sandwich"
  >;
  /** Product-fit bucket so static mobile-app examples rank ahead of web-only templates by default. */
  productFit?: ExploreProductFit;
  /**
   * True when the reference video is a short spoken talking-head hook followed
   * by a silent, music-only, or app-audio demo cutaway (no voiceover script
   * needed during the demo — user attaches their silent demo clip in Step 2).
   */
  silentDemo?: true;
  /**
   * Frame- and transcript-verified section splits for static Voiceover Demo and
   * Demo + CTA references so clicking Recreate pre-fills Hook / Demo (/ CTA).
   */
  script?: {
    hook: string;
    demo?: string;
    outro?: string;
  };
  /** Clean visual-only framing & prop guidance (never embeds competitor spoken lines). */
  scenePrompt?: string;
  /** Reusable 6-part viral intelligence for remixing & pacing this reference. */
  blueprint?: StaticTalkingHeadBlueprint;
  /** Verified pacing cut markers derived from source transcript + frame audit. */
  cutMarkers?: StaticTalkingHeadCutMarker[];
};

/**
 * Frame- and full-audio-verified format tags, 6-part Viral Blueprints, cut
 * markers, and clean visual scene prompts for static Talking Head references
 * (audited end-to-end across every contact sheet + extracted MP3 audio track
 * on 2026-11-25). Keeps `talking-head-reference-catalog.json` hashes and
 * legacy IDs unchanged.
 */
export const STATIC_TALKING_HEAD_FORMATS: Readonly<
  Record<string, StaticTalkingHeadFormatProfile>
> = {
  // ── 1. Pure Talking Head (2 active videos — person stays on camera, no full-screen demo cutaway) ──
  "talking-car-explainer": {
    workflowRecipe: "talking_head_full",
    productFit: "mobile_app",
    scenePrompt:
      "Seated inside a parked car in natural daylight with the steering wheel visible at lower left; fixed handheld phone selfie framing, no held props, direct conversational eye contact.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 4.1 },
      { label: "Story", startSeconds: 4.1, endSeconds: 43.5 },
      { label: "CTA", startSeconds: 43.5, endSeconds: 46.4 },
    ],
    script: {
      hook: "Negative side effects of vaping that I didn't realize were because of vaping until I quit. Number one is brain fog and trouble concentrating. I literally cannot hold a single thought to save my life. I had trouble concentrating on literally anything, and now that I've stopped vaping, the mental clarity is insane. Okay, the next one is crazy because I literally went to the doctor for this: digestive issues, stomach pain constantly, nicotine is affecting your stomach. Since I've stopped vaping, I haven't had any stomach pain this week. I'm still tracking my journey on Vape Quitter, which is helping me a lot as well. But one last thing I noticed was also anger, constant anger which was tied in with anxiety, so just being angry all the time and having to find my vape to calm my stress, calm my anger, which just made it worse. If you're looking to quit, here is your sign.",
    },
    blueprint: {
      hookFormula:
        "Unexpected hidden-pain listicle opening ('things I didn't realize until I stopped/switched') -> 3 relatable symptom beats with casual product tracking mention -> crisp direct-to-camera sign-off.",
      demoCoachingTip:
        "Pure direct-to-camera story — keep it conversational with 2–3 clear pain-to-relief beats.",
      voiceSpeed: 1.04,
      deliveryStyle: "Candid, matter-of-fact car confession straight to the lens",
      avoidCopying:
        "Do not mention vaping, nicotine, Vape Quitter, medical claims, or fake personal testimonials.",
    },
  },
  "talking-warm-story": {
    workflowRecipe: "talking_head_full",
    productFit: "mobile_app",
    scenePrompt:
      "Indoor bedroom/living room in warm lamp light; low steady handheld selfie angle, no held props, earnest open-hand gestures at chest height.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 24.8 },
      { label: "App Pop-up", startSeconds: 24.8, endSeconds: 31.2 },
      { label: "CTA", startSeconds: 31.2, endSeconds: 35.3 },
    ],
    script: {
      hook: "Universe, send the girl on the other side of this screen so much money that she has more money than is physically possible to spend. Make the girl on the other side of the screen earn 10k a week. Bless the girl on the other side of the screen so that she can go to Pilates whenever she wants, drive her Porsche to get her matcha, she lives in the penthouse, she makes the millions. Give her all of it. Let her spoil whoever she wants, whenever she wants, travel wherever. I've been listening to these audio visualizations on the Stella app and I've been having 10k weeks back to back. Try it for yourself, see what happens, and may the universe bless you with abundance, diva.",
    },
    blueprint: {
      hookFormula:
        "Direct-to-viewer warm aspirational hook ('wishing the person watching this...') -> vivid lifestyle beats -> natural product mention (with optional floating right-side app pop-up) & warm close.",
      demoCoachingTip:
        "Continuous on-camera story — paint the desired outcome first, then weave your product in naturally (optionally add a floating phone clip/screenshot on the right in Edit → Media pop-ups).",
      voiceSpeed: 1.02,
      deliveryStyle: "Warm, earnest storyteller with soft chest-level hand emphasis",
      avoidCopying:
        "Do not copy Stella app, 10k/week income claims, Porsche/penthouse guarantees, or manifestation promises.",
    },
  },
  "talking-sidghst": {
    workflowRecipe: "talking_head_full",
  },

  // ── 2. Talk + Silent Demo (4 active videos — short spoken hook → silent/music/app-audio demo) ──
  "talking-discovery-hook-v2": {
    workflowRecipe: "talking_head_full",
    silentDemo: true,
    scenePrompt:
      "Close indoor handheld selfie in natural room light; no held props, slight drift closer on the punchline word with brief raised-finger emphasis.",
    cutMarkers: [{ label: "Hook", startSeconds: 0, endSeconds: 2.2 }],
    blueprint: {
      hookFormula:
        "Ultra-short 2-second stunned discovery reaction (3–6 words) that makes the viewer curious before cutting straight into a visual app demo.",
      demoCoachingTip:
        "Cut immediately into your sharpest visual aha-moment right after the 2s hook — keep the demo punchy with music or app audio.",
      voiceSpeed: 1.0,
      deliveryStyle: "Amazed, disbelieving discovery reaction with raised-finger beat",
      avoidCopying:
        "Do not mention Trader Joe's, grocery overlays, or write a long paragraph — keep this hook under 6 words.",
    },
  },
  "talking-bittenbyaturtle-hook-v2": {
    workflowRecipe: "talking_head_full",
    silentDemo: true,
    scenePrompt:
      "Close low-angle indoor selfie; subtle movement closer into a tight frame near the end, brief fingertips near cheek/glasses, excited stunned smile.",
    cutMarkers: [{ label: "Hook", startSeconds: 0, endSeconds: 2.9 }],
    blueprint: {
      hookFormula:
        "3-second genuine disbelief hook (6–10 words) reacting as if discovering an unbelievable product result for the first time.",
      demoCoachingTip:
        "Jump straight into a fast visual screen demo showing the payoff in the first 3 seconds.",
      voiceSpeed: 1.04,
      deliveryStyle: "Excited, stunned disbelief with quick smile and close-in energy",
      avoidCopying:
        "Do not write a multi-sentence speech or copy competitor text overlays — keep it to one punchy 6–10 word reaction.",
    },
  },
  "talking-kamile-kitchen-discovery": {
    workflowRecipe: "talking_head_full",
    silentDemo: true,
    scenePrompt:
      "Indoor kitchen handheld selfie in soft daylight; steady distance with natural handheld drift, hands relaxed below frame, wide-eyed incredulous disbelief.",
    cutMarkers: [{ label: "Hook", startSeconds: 0, endSeconds: 3.7 }],
    script: {
      hook: "Are you joking?",
    },
    blueprint: {
      hookFormula:
        "Short 3–4 second wide-eyed incredulous reaction (3–7 words) paired with an immediate visual product reveal.",
      demoCoachingTip:
        "Pair this short hook with a visual product demo where the result is obvious without voiceover.",
      voiceSpeed: 1.0,
      deliveryStyle: "Wide-eyed incredulous disbelief softening into a surprised smile",
      avoidCopying:
        "Do not read burned-in captions aloud or expand past 1 short sentence.",
    },
  },
  "talking-nicki-kitchen-reaction": {
    workflowRecipe: "talking_head_full",
    silentDemo: true,
    scenePrompt:
      "Indoor kitchen handheld selfie; starts eyes slightly lowered with fingertips briefly near temple, then lifts wide-eyed to camera in astonishment.",
    cutMarkers: [{ label: "Hook", startSeconds: 0, endSeconds: 3.6 }],
    blueprint: {
      hookFormula:
        "3–4 second astonished double-take reaction (5–9 words) setting up an instant visual proof clip.",
      demoCoachingTip:
        "Follow this reaction directly with your strongest visual before/after or instant-result demo clip.",
      voiceSpeed: 1.02,
      deliveryStyle: "Astonished discovery reaction lifting wide-eyed to the lens",
      avoidCopying:
        "Do not copy supermarket captions or exceed one short reaction line.",
    },
  },

  // ── 3. Talk + Voice Demo (0 active static videos + 2 archived — spoken hook → continuous voiceover over demo) ──
  "talking-car-story-full": {
    workflowRecipe: "talking_head_demo",
    script: {
      hook: "If I lost everything and I needed to make $20,000 by the end of the month, this is exactly what I would do. All you need for this is your phone and preferably a brain smarter than a five-year-old, but that part is optional.",
      demo: "You'll go to YouTube and find a baby show with a lot of views. On average YouTube pays one to fifteen thousand dollars per million views. So once you pick a video to use as inspiration, go down to the description to find the transcripts. Copy the transcript and then go to swaga.ai and go to the chat tab. Then paste the transcripts and ask it to make you a prompt for a similar video using this inspiration. If you want the exact more detailed prompt I use, comment prompt. And then take the prompt it gave you and go up to the video tab. This is where it's going to generate the video for you. Make sure it's on Sora, 9:16 aspect ratio, and 12 seconds. A couple minutes later this is the video you're going to post.",
    },
  },
  "talking-websites-explainer": {
    workflowRecipe: "talking_head_demo",
    // Restored 2026-12-09: 2.7s on-camera hook verified frame by frame; the rest is the user's demo.
    scenePrompt:
      "Close indoor handheld selfie in warm room light; long blonde hair, one raised index finger beside the face on the opening words, then an open flat hand at chest height, wide-eyed insider-secret expression, direct eye contact.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 2.7 },
      { label: "Demo", startSeconds: 2.7, endSeconds: 27.0 },
    ],
    blueprint: {
      hookFormula:
        "Forbidden-list hook ('Top 3 [things] nobody wants you to know about') in under 3 seconds -> rapid voiceover listicle walking through each item on screen -> one-word comment CTA.",
      demoCoachingTip:
        "Cut to your screen within 3 seconds and show one clear feature per list item, changing the screen every 5–8 seconds.",
      voiceSpeed: 1.08,
      deliveryStyle: "Hushed, conspiratorial insider-tip energy with a raised-finger beat",
      avoidCopying:
        "Do not copy Doolo, ron.ai, free streaming, piracy or 'government doesn't want you to know' claims; adapt the listicle to the user's real product.",
    },
    script: {
      hook: "Top 3 websites the government doesn't want you knowing about.",
      demo: "The first one is called Doolo. It'll give you access to streaming services for free, including the new Spider-Man movie and the Odyssey. Go to ron.ai, click on App Builder, paste in your app idea, and click build. Give it a couple minutes, and just like that, you can build unlimited apps using ron.ai. Go to this website. It'll give you access to every single premium version of any AI that's out there. Comment app for the full breakdown.",
    },
  },

  // ── 4. Talk + Voice Demo (5 active static videos — spoken hook → continuous voiceover over app demo; Talk -> Demo -> Talk hidden for now) ──
  "talking-tessam-bible": {
    workflowRecipe: "talking_head_demo",
    productFit: "mobile_app",
    scenePrompt:
      "Close indoor handheld selfie with plain handled tumbler held low in foreground; gentle head tilts, lifted brows, enthusiastic storytelling smile.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 4.9 },
      { label: "Demo", startSeconds: 4.9, endSeconds: 15.8 },
    ],
    script: {
      hook: "God bless the girl who read through the entire Bible, but made it sound like tea. Listen to this.",
      demo: "Holy trust fall. And Jesus says, 'Come.' So Peter steps out of the boat and starts walking on water with his eyes locked in on Jesus. Wait until you hear what happens next — you have to try this.",
    },
    blueprint: {
      hookFormula:
        "Enthusiastic 5-second friend-discovery hook ('whoever made X deserves an award — listen/watch this') -> 10-second live product proof demo and punchy CTA.",
      demoCoachingTip:
        "Show the live app experience or result right after 'listen/watch this' and finish with a crisp voiceover CTA over your app screen.",
      voiceSpeed: 1.05,
      deliveryStyle: "Enthusiastic, upbeat friend-recommendation tone with lifted brows",
      avoidCopying:
        "Do not mention the Bible, Bible bff, Peter walking on water, or 'Holy trust fall' — adapt the enthusiastic friend-discovery hook and live proof demo to the user's product.",
    },
  },
  "talking-studyfetchlauren": {
    workflowRecipe: "talking_head_demo",
    productFit: "mobile_app",
    scenePrompt:
      "Seated indoors at a warm desk with a plain tablet resting against the chest; steady low desk framing, upbeat proud creator energy, direct eye contact.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 11.2 },
      { label: "Demo", startSeconds: 11.2, endSeconds: 61.9 },
    ],
    script: {
      hook: "I studied for one day and I got a 92 on my exam, and this is not just like a regular smegular GE. This is genetics. Let me show you.",
      demo: "You want to go into StudyFetch, and then you just want to go into YouTube and look up whatever your subject is. You want to copy this YouTube video, load the material set. You can get either really detailed notes or summarized notes, flashcard sets, or practice tests. All of my classmates spent so much time manually creating these genetics flashcards, and there we go — they transcribed the entire video and gave me high-level overviews of each section. Okay, so here they generated my practice quiz. Best part is they have a live lecture function as well, so you can actually have the AI take notes for you and you can pay attention in class instead of focus on writing things down. If you guys give it a try, let me know what you guys think. Good night, I'm actually going to get some sleep now.",
    },
    blueprint: {
      hookFormula:
        "Specific surprising result/time-saved hook (8–11s) ending with 'Let me show you' -> step-by-step screen walkthrough hitting 3 clear features -> casual friendly voiceover CTA and relaxed sign-off.",
      demoCoachingTip:
        "Show 2–3 clear steps on screen (input → magic output → favorite feature) and keep each screen moving every 4–6s, then close with a warm personal sign-off line in the voiceover.",
      voiceSpeed: 1.05,
      deliveryStyle: "Proud, upbeat peer walkthrough with relaxed conversational pauses",
      avoidCopying:
        "Do not copy StudyFetch, '92 on genetics exam', midnight clock shot, or fabricated exam-score promises.",
    },
  },
  "talking-mug-story": {
    workflowRecipe: "talking_head_demo",
    productFit: "mobile_app",
    scenePrompt:
      "Seated indoors at a tabletop holding a plain ceramic mug that lowers naturally to chest height; fixed tabletop framing, warm relatable storytelling with a gentle lean-in.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 27.8 },
      { label: "Demo", startSeconds: 27.8, endSeconds: 49.8 },
    ],
    script: {
      hook: "I didn't procrastinate for exams because I was dumb, I procrastinated because I was overwhelmed and afraid of failure, but this is how I went from being a complete mess to having my life together academically. During my freshman year, I could not force myself to study, like I knew that I had to, I just didn't know where to start, what to focus on, or if I was even studying the right stuff so I would just avoid it altogether. But one night when I was up at 3am cramming, my roommate showed me this way of studying that actually made me feel calm instead of panicked and ever since then, I've gotten straight A's and 8 hours of sleep.",
      demo: "The week before every exam, I take a ton of practice tests, 15 minutes a day. It's actually kind of fun. There's no stress and this website I use is free and it automatically generates the practice questions for me, and they're just like the ones that show up on my tests. I upload my notes and my lecture slides and then it just makes the questions for me. And if I get something wrong, it explains why and I actually learn the right answer instead of just getting lost. If exams give you anxiety, this is going to save your life.",
    },
    blueprint: {
      hookFormula:
        "Vulnerable emotional reframe ('I didn't fail because I was lazy, I was overwhelmed...') -> turning-point story -> clear 15–20s product demo showing the calm simple workflow and empathetic CTA.",
      demoCoachingTip:
        "Show the simple 3-step relief workflow (upload/start → instant output → why it feels effortless) within 15–20s and close with a warm voiceover CTA.",
      voiceSpeed: 1.12,
      deliveryStyle: "Intimate, relatable storytelling energy with a gentle forward lean",
      avoidCopying:
        "Do not copy college exam cramming, 'straight A's and 8 hours of sleep', or claim the user's product is free unless stated in businessContext.",
    },
  },
  "talking-room-explainer-full": {
    workflowRecipe: "talking_head_demo",
    scenePrompt:
      "Bright indoor room setting; slightly low handheld selfie angle with natural drift, helpful creator explainer posture with casual counting/pointing hand beats.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 7.8 },
      { label: "Demo", startSeconds: 7.8, endSeconds: 42.0 },
    ],
    script: {
      hook: "Okay, if you're going to nursing, pharmacy, radiology, or pre-med, or really any other healthcare profession, you're going to need these websites. Trust me.",
      demo: "First is anatomylearning.com. It gives you detailed 3D models of any anatomical structure, so you never have to worry about anatomy again. Anatomy and physiology is one of the hardest courses you'll ever take, so this will save your life. Second is turbo.ai. You can take any YouTube video, paste in the link, and it'll generate a detailed lesson plan, just like Duolingo. My favorite part is the quiz section, and I like to spam these in order to prepare for my exams. This website literally helped me ace all of my classes. The last one is Anna's Archive. It has all the textbooks you could ever need completely for free. Those things are so expensive, and it saved me so much money. Follow for more pre-med advice.",
    },
    blueprint: {
      hookFormula:
        "Direct audience callout ('If you're in [target audience], you need this — trust me') -> rapid value-packed screen walkthrough of 2–3 key capabilities ending with a crisp payoff & CTA.",
      demoCoachingTip:
        "Walk through 2–3 distinct screens or features quickly — show a fresh screen every 5–8 seconds to match the reference's fast listicle rhythm.",
      voiceSpeed: 1.06,
      deliveryStyle: "Direct, helpful creator explainer with crisp counting hand beats",
      avoidCopying:
        "Do not copy anatomylearning.com, turbo.ai, Anna's Archive, Duolingo, or healthcare/pre-med niches unless that is the user's business.",
    },
  },
  "talking-sophia-designsthings": {
    workflowRecipe: "talking_head_demo",
    // Restored 2026-12-09 as 2-part Talk + Voice Demo (sandwich stays hidden): on camera 0–17.3s (speech to
    // 16.7s, all in `hook`), laptop demo 17.3–32.9s, on-camera sign-off 32.9–40.4s merged into the demo voiceover
    // (scene cuts verified frame by frame; the quick cuts inside the hook are same-room jump cuts).
    scenePrompt:
      "Dim warm indoor bedroom in evening light; close handheld selfie, long wavy brown hair, light grey lettered T-shirt, animated open-hand and finger-counting gestures near the face, quick same-spot jump cuts.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 17.3 },
      { label: "Demo", startSeconds: 17.3, endSeconds: 40.4 },
    ],
    blueprint: {
      hookFormula:
        "Provocative 'side hustle even a beginner can do' hook with a 'let me show you' promise -> step-by-step screen walkthrough of the tool -> payoff line and comment/follow CTA over the demo.",
      demoCoachingTip:
        "Show the 3 core steps on screen in order (idea -> build -> result) and keep each screen up for 4–6 seconds, ending on the payoff screen.",
      voiceSpeed: 1.08,
      deliveryStyle: "Fast, playful big-sister explainer with animated hand counting",
      avoidCopying:
        "Do not copy natively.dev, ChatGPT app ideas, App Store paywall income claims or '13 year olds' framing unless relevant to the user's product.",
    },
    script: {
      hook: "I just found a side hustle that 13 year olds are doing and printing. Even if you're a complete idiot, you can do this. Let me show you how they're doing it because it's ridiculously easy. First, make sure you save this video because I know you're not going to remember. Basically, you're going to make an app. And I know that sounds complicated, but there's an AI that will do it for you. So you just have to have the idea and that you can get from ChatGPT.",
      demo: "So go to ChatGPT, get it to give you a list of app ideas. Pick the one that you like the best. Go to natively.dev. Just describe the app idea that you got from ChatGPT. Literally just wait like five minutes and it makes the entire app for you. You can test it and you can even put it on your phone with the QR code to actually use it for real. And then you can publish it to the App Store. Then if you add a paywall, you'll be able to make money every time someone downloads your app and then you're done. If you want me to show you how to add the paywall, comment, follow. And I'll do that in the next one.",
    },
  },
  "talking-emmgr4c3": {
    workflowRecipe: "talking_head_demo",
    productFit: "mobile_app",
    scenePrompt:
      "Seated indoors in natural room light; low steady framing, leaning slightly forward with engaging insider-tip open-hand gestures.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 12.8 },
      { label: "Demo", startSeconds: 12.8, endSeconds: 33.9 },
    ],
    script: {
      hook: "If you cruise at least once per year and you're not doing this, then you're basically leaving money on the table. As an avid cruiser, there are only a couple of things I do before a trip that are like mandatory now, but this is one of them and I'll show you.",
      demo: "I will always go to this app and put my booking code in there and watch the price drop because you can file a claim for more money back. So when I get this money back, a lot of times I'll put that toward my next cruise and I'll have multiple booked at once and just continue to get money back when the price is dropping and they're trying to like get rid of the cabins really quick.",
    },
    blueprint: {
      hookFormula:
        "Specific habit callout + FOMO ('If you do [activity] and aren't doing this, you're missing out — I'll show you') -> practical 15–20s insider walkthrough and payoff wrap-up.",
      demoCoachingTip:
        "Show the exact 1-step input and the payoff screen right away (within the first 5s of the demo) so the value feels instant.",
      voiceSpeed: 1.08,
      deliveryStyle: "Engaging insider-tip explainer leaning slightly forward",
      avoidCopying:
        "Do not copy cruises, CruiseSignal, cabin price drops, refund claims, or guaranteed money-back claims unless real for the business.",
    },
  },
  "talking-katiemeidt8": {
    workflowRecipe: "talking_head_demo",
    scenePrompt:
      "Seated at an indoor desk with a clear water cup and blue flavor squeeze bottle resting on the desk; steady desk-height framing, candid hot-take explainer energy with natural chest-height open-palm gestures.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 26.3 },
      { label: "Demo", startSeconds: 26.3, endSeconds: 65.5 },
    ],
    script: {
      hook: "Hot take, but kids are only using ChatGPT because the system has made school more about getting grades than actually learning. And that's why the education system is fricked. So if you're interested in learning, please ditch ChatGPT and switch it for something that doesn't actually give you brain rot. One that professors actually support because it builds your critical thinking instead of replacing it. So let me show you.",
      demo: "Just go to this website and you're just going to upload your lecture slides right here. And this website is going to create beautiful organized notes for you to read. It has so many ways to test your knowledge. My personal favorite being multiple choice because if you get an answer wrong, you can go down here to correct answer explain and it explains to you the correct answer. If you're still having trouble, you can go up here to live chat box and put in any further questions that you have. Up here, it tells you what you don't know to what you do know. Tutor lessons is also great because when you go through it, basically just gives you a more in-depth explanation and asks you like to apply your knowledge. So save this video for later and follow me for more study tips.",
    },
    blueprint: {
      hookFormula:
        "Contrarian 'Hot take, but...' opinion contrasting the broken old way vs. the smarter alternative -> 'So let me show you' -> thorough guided demo tour pointing out 3–4 favorite screens -> crisp 4s save/follow CTA line in the voiceover.",
      demoCoachingTip:
        "Walk the viewer smoothly through 3–4 standout features in order — show each screen as you name it so a 25–35s demo stays engaging.",
      voiceSpeed: 1.04,
      deliveryStyle: "Candid hot-take explainer with expressive chest-height open-palm beats",
      avoidCopying:
        "Do not copy Studley, ChatGPT bashing, school/professor endorsements, or 'brain rot' unless appropriate to the user's real product positioning.",
    },
  },
  "talking-studywithsawyer": {
    workflowRecipe: "talking_head_demo",
    scenePrompt:
      "Indoor room with wall decor behind; low handheld selfie angle with slight natural side-to-side drift, urgent news-update delivery with expressive brows and centered lens gaze.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 14.3 },
      { label: "Demo", startSeconds: 14.3, endSeconds: 47.0 },
    ],
    script: {
      hook: "So they just made it pretty much impossible to use ChatGPT or any kind of AI in college, because now whenever I pull up my paper, there's a new button.",
      demo: "You go down here, you press it, and then watch writing report. And what this basically does is you press play and it'll show exactly what you started with and then what you wrote to like change the text. And then it'll say who did what, how natural it sounds — this one's a bit iffy, but it has pauses, errors, and proof of effort — and then it shows you how long it took to write the edits and pastes. You can't even just paste in AI and then edit it anymore.",
    },
    blueprint: {
      hookFormula:
        "Urgent breaking-news / big-shift hook ('So they just changed X — now whenever I open Y there's a new feature...') in 10–14s -> live screen proof clicking the key button and walking through the output.",
      demoCoachingTip:
        "Start your demo right on the exact button click or feature reveal within the first 5s and let the screen prove the hook.",
      voiceSpeed: 1.05,
      deliveryStyle: "Casual, urgent creator news-update delivery with expressive brows",
      avoidCopying:
        "Do not copy GPTZero, college AI-detection claims, ChatGPT cheating, or Writing Report UI unless relevant to the user's product.",
    },
  },
  "talking-studywithsab": {
    workflowRecipe: "talking_head_demo",
    // Restored 2026-12-09 (was hidden with no replacement): kitchen-table talk 0–44.6s, then the
    // demo voiceover from the selfie line through the tablet walkthrough to 60.8s. Script from the
    // cross-checked whisper transcript in talking-head-transcripts.json.
    scenePrompt:
      "Seated at a kitchen table in bright indoor light with a low fixed tabletop phone angle; casual sweatshirt, hands working on a cutting board below the face, earnest motivational delivery to the lens.",
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 44.6 },
      { label: "Demo", startSeconds: 44.6, endSeconds: 60.8 },
    ],
    script: {
      hook: "Aw, you're too tired to study? That's okay, totally fine. Just imagine in the future your ops become your boss. Imagine your kids looking at the menu prices in the restaurant. Just imagine the we regret to inform you email from your dream school. Imagine staying in your hometown forever because you couldn't afford to leave. Imagine wanting to buy something nice for your parents and never being able to, or even worse, your parents working every single day for the rest of their lives. Imagine all the countries you want to visit that you'll never be able to see in person. Imagine your kids showing up empty handed to their friend's birthday party just because you couldn't afford to buy a gift. Imagine all the people who supported you, believed in you, invested in you, watch you give up. If you don't want to lock in, that's fine, but you know who is? The ops. The ops are locking in. I get it, studying is difficult and time consuming, but you do not want to have regrets later in life. We're all going to be successful, so here's how I study in the most efficient way.",
      demo: "Whenever I have an exam coming up, I go to this app, and then I just upload all my content that I need. It makes a study guide with whatever you upload, but I like to practice with active recall using the quizzes. And I basically just spam them until I've learned everything. You can customize the quizzes by topic or also by the way you're going to be tested. If you make it big one day, just remember this video.",
    },
    blueprint: {
      hookFormula:
        "Tough-love 'imagine if you don't' motivational montage (a run of vivid regret scenarios) while doing a simple everyday task -> 'so here's how I do it' pivot -> fast voiceover app walkthrough and a memorable sign-off line.",
      demoCoachingTip:
        "Start the demo on the upload or input step, then show the single feature you would use every day; keep the demo to about 15 seconds.",
      voiceSpeed: 1.06,
      deliveryStyle: "Earnest tough-love motivator, steady and direct while busy with a task",
      avoidCopying:
        "Do not copy the exam/'ops' regret lines, dream-school rejection or poverty scenarios word for word, or any study-app branding; adapt the motivational pattern to the user's audience.",
    },
  },
  "talking-mumtipswithginny": {
    workflowRecipe: "talking_head_sandwich",
    script: {
      hook: "How tall will your teenager be? I wanted a clearer answer than just guessing.",
      demo: "So we started using an app called GoTall that gives a really realistic prediction of height by looking at current height, parent's height, height of grandparents, development stage and things like activity and sleep.",
      outro: "And it puts it all together and it gives you a realistic height prediction and honestly it just made everything feel clearer and gave my teenager such reassurance. If you want to give this a try then comment height and I'll send you the link.",
    },
  },
};

export function getStaticTalkingHeadFormat(
  referenceId: string | null | undefined,
): StaticTalkingHeadFormatProfile | null {
  if (!referenceId) return null;
  return STATIC_TALKING_HEAD_FORMATS[referenceId] ?? null;
}
