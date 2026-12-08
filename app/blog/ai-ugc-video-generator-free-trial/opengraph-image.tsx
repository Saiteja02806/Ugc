import { marketingOgImage, ogContentType, ogSize } from "@/lib/marketing/og-card";

export const alt = "AI UGC Video Generator (No Free Trial): What to Test Before You Pay";
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return marketingOgImage({
    kicker: "Vidmake · Paid-Only",
    title: "No free trial — test before you pay.",
    subtitle: "Vidmake plans start at $29/mo. Five tests to evaluate any AI UGC video generator.",
  });
}
