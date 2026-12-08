export type ExploreWorkflow = {
  id: string;
  title: string;
  description: string;
  destination: string | null;
  status: "available" | "coming_soon";
  coverVideo: string | null;
  coverPoster?: string | null;
};

export const EXPLORE_WORKFLOWS: readonly ExploreWorkflow[] = [
  {
    id: "talking-head-demo", title: "Talking Head + Demo", description: "Create a creator hook and cut straight to your iPhone or Android app demo.",
    destination: "/explore/create-hook", status: "available", coverVideo: "/explore/covers/talking-head-demo-promo-a4aa6e943cf2.mp4", coverPoster: "/explore/covers/talking-head-demo-promo-opening-c51c9e41d21c.webp",
  },
  {
    id: "cutout-explainer", title: "Cutout explainer", description: "Put a talking cutout presenter over your mobile app screen recording.",
    destination: "/explore/cutout", status: "available", coverVideo: "/explore/covers/cutout-explainer-promo-5d716eecd63a.mp4", coverPoster: "/explore/covers/cutout-explainer-promo-opening-e464c1ef413a.webp",
  },
  {
    id: "hook-video", title: "Hook video", description: "Pick a viral mobile app hook and cut straight into your app screen.",
    destination: "/explore/hook-video", status: "available", coverVideo: "/explore/covers/hook-video-promo-31c869823edc.mp4", coverPoster: "/explore/covers/hook-video-promo-opening-5ac8b093365d.webp",
  },
  { id: "wall-of-text", title: "Text on screen", description: "Pair a relatable mobile clip with bold on-screen text for TikTok and Reels.", destination: "/explore/wall-of-text", status: "available", coverVideo: "/explore/covers/wall-of-text-promo-e3d92b47d085.mp4", coverPoster: "/explore/covers/wall-of-text-promo-opening-fe608c4b40a0.webp" },
  { id: "slideshows", title: "Slideshows", description: "Recreate viral TikTok and Instagram photo slideshows for your app.", destination: "/explore/slideshows", status: "available", coverVideo: "/explore/covers/slideshow-promo-19a41bb41632.mp4", coverPoster: "/explore/covers/slideshow-promo-opening-5fdb2507fcf3.webp" },
];

// Creator Shows App on Phone remains hidden, including in development review.
export const LOCAL_PREVIEW_WORKFLOWS: readonly ExploreWorkflow[] = [
];

export const LOCAL_PREVIEW_WORKFLOW_ORDER: readonly string[] = ["talking-head-demo", "cutout-explainer", "hook-video", "wall-of-text", "slideshows"];

// Former cover overrides are retained as an empty compatibility export.
export const LOCAL_PREVIEW_WORKFLOW_COVERS: Readonly<Record<string, Pick<ExploreWorkflow, "coverVideo" | "coverPoster">>> = {
};
