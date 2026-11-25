import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("app/explore/create-hook/page.tsx");
const workspace = read("components/explore/hook-workflow-preview.tsx");
const composer = read("components/explore/workflow-creation-form.tsx");
const panel = read("components/explore/workflow-creation-panel.tsx");
const controls = read("components/explore/hook-workflow-media-controls.tsx");
const media = read("components/explore/use-local-workflow-media.ts");
const composition = read("components/explore/workflow-composition-panel.tsx");
const audioReference = read("components/explore/workflow-audio-reference.tsx");
const frontend = workspace + composer + panel + controls + media + composition + audioReference;

test("Talking Head + Demo connects in production while explicit layout previews stay non-spending", async () => {
  assert.doesNotMatch(page, /notFound\(\)/);
  assert.match(read("lib/explore/workflows.ts"), /destination: "\/explore\/create-hook"/);
  assert.match(workspace, /HookWorkflowPreview/);
  const compiled = ts.transpileModule(page, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  let query = new URLSearchParams();
  const entry = {};
  new Function("require", "exports", ts.transpileModule(read("components/explore/hook-workflow-entry.tsx"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText)(name => {
    if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) };
    if (name === "next/navigation") return { useSearchParams: () => query };
    if (name === "@/components/explore/workflow-draft-entry") return { WorkflowDraftEntryBoundary: "draft-entry" };
    return { HookWorkflowPreview: "HookWorkflowPreview" };
  }, entry);
  const exports = {};
  new Function("require", "exports", compiled)(name => {
    if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) };
    if (name === "react") return { Suspense: "Suspense" };
    if (name === "@/components/layout/workspace-content-loading") return { WorkspaceContentLoading: "Loading" };
    assert.equal(name, "@/components/explore/hook-workflow-entry");
    return entry;
  }, exports);
  const flags = ["EXPLORE_GENERATION_ENABLED", "EXPLORE_DEMO_FRAMING_ENABLED"];
  const previous = flags.map(key => process.env[key]);
  try {
    process.env.EXPLORE_DEMO_FRAMING_ENABLED = "true";
    for (const enabled of ["true", "false"]) {
      process.env.EXPLORE_GENERATION_ENABLED = enabled;
      for (const preview of [undefined, "1"]) {
        query = new URLSearchParams(preview ? { preview } : {});
        const shell = exports.default();
        assert.equal(shell instanceof Promise, false);
        const result = shell.props.children.type(shell.props.children.props);
        const rendered = result.type === "draft-entry" ? result.props.children({ id: "test-draft", createNew: true }) : result;
        assert.equal(rendered.type, "HookWorkflowPreview");
        assert.equal(rendered.props.generationEnabled, enabled === "true" && preview !== "1");
        assert.equal(rendered.props.demoFramingEnabled, true);
      }
    }
  } finally {
    flags.forEach((key, index) => previous[index] === undefined ? delete process.env[key] : process.env[key] = previous[index]);
  }
});

test("layout review cannot generate, render, upload or spend credits", () => {
  assert.doesNotMatch(frontend, /\bfetch\(|localStorage|sessionStorage|getCurrentUserIdToken|\.trigger\(/);
  assert.match(panel, /<Button type="button" disabled aria-label=\{kind === "hook" \? "Generate talking-head video" : "Generate phone video"\}/);
  assert.match(media, /URL\.createObjectURL/);
  assert.match(media, /URL\.revokeObjectURL/);
});

test("user-owned references and audio intent are separate from demo background audio", () => {
  assert.match(composer, /Upload creator/);
  assert.match(composer, /Attach video reference/);
  assert.match(audioReference, /<PopoverTitle>Audio reference<\/PopoverTitle>/);
  assert.match(audioReference, /Seedance 2\.5 accepts 5\u201330 seconds; WAN 3\.0 accepts 1\u201315/);
  assert.match(workspace, /audioReference: hookAudio\.asset/);
  assert.match(workspace, /demoAudio=\{demoAudio\.asset\}/);
  assert.doesNotMatch(audioReference, />Exact recording<\/Button>/);
  assert.match(composition, /Your demo’s original sound is kept/);
  assert.match(composition, /Uploaded audio is mixed underneath it as background audio during the demo only/);
  assert.match(workspace, /demoAudioPlayback=\{demoAudioPlayback\}/);
  assert.match(composition, /Longer audio fades out at the demo’s end/);
});

test("the workflow keeps user instructions authoritative and removes test-hook controls", () => {
  assert.match(composer, /Nothing is prefilled or rewritten/);
  assert.match(composer, /onInstructionsChange\(event\.target\.value\)/);
  assert.match(workspace, /onInstructionsChange=\{setInstructions\}/);
  assert.match(workspace, /useState\(recovery\.session\.instructions\)/);
  assert.doesNotMatch(workspace, /Reference library/);
  assert.match(workspace, /WorkflowCompositionPanel/);
  assert.doesNotMatch(workspace, /Try with a hook video|Use this hook|Hook selected|Build your video/);
});

test("Talking Head uses the requested compact panel without heading, preview toggle or empty library", () => {
  assert.match(workspace, /data-hook-first-screen/);
  assert.match(workspace, /const previewVisible = true/);
  assert.doesNotMatch(workspace, /WorkflowSectionHeading|onTogglePreview|setPreviewOpen|LibrarySection|libraryShortcut|hook-reference-library/);
  assert.match(workspace, /WorkflowSectionNavigation presentation="panel"/);
});

test("the creation form has visible labels and reflows without remounting settings", () => {
  for (const label of ["Model", "Duration", "Quality", "Versions", "Ratio"]) {
    assert.ok(composer.includes(`<SettingField label="${label}"`));
  }
  assert.match(composer, /className=\{cn\(creation\.prompt, startingFrameSoundControl && creation\.promptWithAttachments\)\}/);
  assert.match(composer, /aria-label=\{`\$\{prefix\} generation settings`\} className=\{creation\.settingsGrid\}/);
  assert.match(composer, /One mounted form at every size/);
  assert.doesNotMatch(composer, /ResizeObserver|SettingsStrip/);
});

test("demo changes clear a historical separate voiceover through the saved media handlers", () => {
  assert.match(workspace, /<WorkflowCreationPanel kind="hook"/);
  assert.ok(workspace.indexOf("<HookWorkflowComposer") < workspace.indexOf('aria-label="Hook creation workspace"'));
  assert.doesNotMatch(workspace, /demoOpen|audioOpen|Dialog|Attached demo|Attach audio/);
  assert.doesNotMatch(workspace, /<WorkflowCompositionPanel[^>]*key=/);
  assert.match(workspace, /function removeDemo\(\) \{\s*demoRevision\.current\+\+;\s*setDemoFraming\(null\);\s*localDemo\.remove\(\);\s*recovery\.clearMedia\("demo"\)/);
  assert.match(workspace, /recovery\.acceptAsset\("demo", result\.asset\)[\s\S]*?setDemoAudioPlayback\("once"\); setDemoFraming\(null\); accepted = true; return true/);
});

test("local media is detached before cleanup and Creator selection adds no prompts", () => {
  assert.match(controls, /current\.current\.pause\(\)/);
  assert.match(controls, /current\.current\.removeAttribute\("src"\)/);
  assert.match(controls, /player\.setAttribute\("src", asset\.url\)/);
  assert.match(media, /asset\?\.url\.startsWith\("blob:"\)/);
  assert.match(media, /function chooseLibraryImage/);
  assert.doesNotMatch(media, /setInstructions/);
});

test("Talking Head Your videos empty clip uploads use the quiet outline tone", () => {
  const overview = workspace.slice(workspace.indexOf('id="hook-workflow-preview"'));
  assert.equal((overview.match(/<WorkflowClipSourceActions tone="neutral"/g) ?? []).length, 2);
  assert.match(overview, /<WorkflowClipSourceActions tone="neutral" label="hook video"/);
  assert.match(overview, /<WorkflowClipSourceActions tone="neutral" library="content" label="demo video"/);
  assert.ok(workspace.includes('demoSourceActions={<WorkflowClipSourceActions tone="neutral" library="content" label="demo video" triggerLabel={demo.asset ? "Change" : undefined}'), "the Edit-tab empty demo upload uses the same quiet tone");
  assert.ok(workspace.includes('<Link href="/explore/create-hook?drafts=1" className="ml-auto text-sm text-muted'), "Saved drafts is a neutral link, not the blue action color");
});

test("browser reference state stays local while durable recovery is behind its session hook", () => {
  assert.match(workspace, /const localDemo = useLocalWorkflowMedia\("video"\)/);
  assert.match(workspace, /const localDemoAudio = useLocalWorkflowMedia\("audio"\)/);
  assert.match(workspace, /const videoReference = references.videoReference/);
  assert.match(read("components/explore/use-talking-head-reference.ts"), /useLocalWorkflowMedia\("video"\)/);
  assert.match(workspace, /const recovery = useWorkflowSession\(/);
  assert.doesNotMatch(workspace, /\bfetch\(|localStorage|sessionStorage/);
});

test("Talking Head Schedule prepares from the Schedule tab when no final output exists", () => {
  assert.match(workspace, /<TalkingHeadScheduleActions action=\{finish\.schedule\} preparation=\{finish\.output \? undefined : finish\.edit\} outputReady=\{Boolean\(finish\.output\)\} prepareDisabled=\{Boolean\(scheduleAccountError\) \|\| !clips\.source\}/);
  assert.match(workspace, /const scheduleAccountError = workflowAccountSelectionError\(scheduleDraft\)/);
});
