import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// UGC-UI-20261120-HOOK-UPLOAD-SIZE-WARNING
// An over-limit upload (for example a demo larger than 100 MB) must surface the
// size-specific validation message at the point of upload instead of a generic
// failure (or nothing at all, which was the case on the Your videos overview).

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const demoSection = read("../components/explore/format-demo-section.tsx");
const formatWorkspace = read("../components/explore/format-workspace.tsx");
const hookPreview = read("../components/explore/hook-workflow-preview.tsx");
const sourceVideo = read("../components/explore/use-workflow-source-video.ts");
const sourceSection = read("../components/explore/workflow-video-source-section.tsx");
const localMedia = read("../components/explore/use-local-workflow-media.ts");
const demoUpload = read("../lib/demo/demo-upload.ts");
const hookClientUpload = read("../lib/trending/hook-video-client-upload.ts");
const slideshowEditor = read("../components/explore/format-slideshow-editor.tsx");

const sizeLimitLine = /Choose an MP4, MOV or WebM video up to \$\{maxMB\} MB\./;

test("the client still enforces the 100 MB demo and 250 MB source video limits with size-specific messages", () => {
  assert.match(sourceVideo, /const maxMB = library === "content" \? 100 : 250;/);
  assert.match(sourceVideo, sizeLimitLine, "useWorkflowSourceVideo must name the size limit in MB");
  assert.match(demoUpload, /MAX_DEMO_UPLOAD_BYTES = 100 \* 1024 \* 1024/);
  assert.match(hookClientUpload, /Demo video is too large\. Maximum size is 100 MB\./);
  assert.match(localMedia, /file\.size > maxBytes/, "local media still rejects oversize files before preview");
  assert.match(localMedia, /smaller than \$\{maxMB\} MB\./);
});

test("Demo chooseVideo keeps the specific validation reason instead of clearing it", () => {
  assert.ok(!/if \(preview\) selection\.clearUploadError\(\);/.test(demoSection),
    "the replacement failure path must not clear the size-specific selection error");
  assert.match(demoSection, /selection\.chooseUpload\(file, reason => \{ rejectedReason = reason; \}\)/,
    "chooseVideo captures the rejection reason synchronously before restoring previous state");
  assert.match(demoSection, /setVideoError\(rejectedReason \?\? \(previous\?\.preview \? "The replacement could not be added\. Your previous demo is kept\. Try another video\." : "This video could not be added\. Try another MP4, MOV or WebM clip\."\)\);/,
    "a kept previous demo still reports the real rejection reason");
});

test("the Demo tab empty card and the Your videos overview demo card both prefer the size-specific error", () => {
  const emptyCard = /selection\.error \|\| videoError \? <p role="alert" className="col-span-full text-xs text-destructive">\{selection\.error \?\? videoError\}<\/p>/;
  assert.match(demoSection, emptyCard, "empty demo card names the size limit first");
  const overviewCard = /\{!selection\.busy && \(videoError \|\| selection\.error\) \? <p role="alert" className="w-full text-xs text-destructive">\{selection\.error \?\? videoError\}<\/p> : null\}/;
  assert.match(demoSection, overviewCard,
    "the Your videos overview demo card must render the upload warning where the Change control lives");
});

test("hook opening replacement failures name the real rejection reason", () => {
  assert.match(formatWorkspace, /videoSelection\.chooseUpload\(file, reason => \{ rejectedReason = reason; \}\)/);
  assert.match(formatWorkspace, /setInlineOpeningError\(rejectedReason \?\? "This video could not be added\. Try another MP4, MOV or WebM clip\."\)/);
  assert.match(hookPreview, /setReplacementError\(rejectedReason \?\? "The replacement could not be added\. Your previous hook is kept\. Try another video\."\)/);
});

test("useWorkflowSourceVideo reports rejection reasons synchronously to failure handlers", () => {
  assert.match(sourceVideo, /async function chooseUpload\(file: File, onReject\?: \(reason: string \| null\) => void\)/);
  assert.match(sourceVideo, /const reject = \(reason: string \| null\) => \{ if \(onReject\) onReject\(reason\); \};/);
  assert.match(sourceVideo, /setError\(message\); setBusy\(false\); reject\(message\); return false;/,
    "the size-limit rejection is reported synchronously, not only through later state");
  assert.match(sourceVideo, /setError\(message\); reject\(message\);/,
    "upload failures also report their reason synchronously");
});

test("the Create Upload tab still renders the specific selection error in every workflow", () => {
  assert.match(sourceSection, /\{selection\.error \? <p role="alert" className="text-xs text-destructive">\{selection\.error\}<\/p> : null\}/);
});

test("slideshow image uploads keep their size-specific warning", () => {
  assert.match(slideshowEditor, /Choose JPG, PNG or WebP images, up to 25 MB each\./);
});
