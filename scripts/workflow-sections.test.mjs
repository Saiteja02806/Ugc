import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as schedulingDraft from "../lib/explore/workflow-scheduling-draft.ts";

const read = (path) => readFileSync(new URL(`../components/explore/${path}`, import.meta.url), "utf8");
const panel = read("workflow-creation-panel.tsx");
const navigation = read("workflow-section-navigation.tsx");
const schedule = read("workflow-scheduling-panel.tsx");
const edit = read("workflow-composition-panel.tsx");
const workspace = read("workflow-edit-workspace.tsx");
const element = (type, props = {}) => typeof type === "function" ? type(props) : ({ type, props });
function load(source, extraImports = {}) {
  const imports = {
    "./workflow-feedback": { WorkflowFeedback: "workflow-feedback" },
    "@/components/scheduling/schedule-quick-actions": { ScheduleQuickActions: "quick-actions" },
    react: { useId: () => "schedule-test" },
    "react-dom": { createPortal: children => children },
    "@base-ui/react/tabs": { Tabs: { List: "tablist", Tab: "tab" } },
    "lucide-react": { Sparkles: "sparkles", Check: "check", Eye: "eye", EyeOff: "eye-off" },
    "@/components/ui/blocks-spinner": { BlocksSpinner: "spinner" },
    "@/components/social/platform-icon": { SocialPlatformIcon: "platform-icon" },
    "@/components/ui/button": { Button: "button" },
    "@/components/scheduling/workflow-time-picker": { WorkflowTimePicker: "time-picker" },
    "@/components/ui/input": { Input: "input" },
    "@/components/scheduling/post-caption-field": { PostCaptionField: "post-caption-field" },
    "@/lib/social/platform-visibility": { isSocialPlatformVisible: (platform) => platform !== "tiktok" },
    "@/lib/explore/workflow-scheduling-draft": schedulingDraft,
    "@/components/generation/ai-studio-composer": { AiStudioSettingSelect: "select" },
    "@/components/explore/workflow-creation.module.css": { default: {} },
    "@/components/explore/workflow-schedule-review.module.css": { default: {} },
    "@/components/explore/workflow-section-layout.module.css": { default: {} },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    ...extraImports,
  };
  const exported = {};
  vm.runInNewContext(ts.transpileModule(source, { fileName: "sections.tsx", compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: exported, require(name) { assert.ok(name in imports, `Unexpected import ${name}`); return imports[name]; } });
  return exported;
}
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...nodes(node.props?.children)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join(" ").replace(/\s+/g, " ").trim();
  if (!node || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  return text(node.props?.children);
}
function visibleText(node) {
  if (Array.isArray(node)) return node.map(visibleText).join(" ").replace(/\s+/g, " ").trim();
  if (!node || typeof node !== "object") return text(node);
  if (node.props?.className?.split(" ").includes("sr-only")) return "";
  return visibleText(node.props?.children);
}

test("both workflows have three accessible, permanently mounted section panels", () => {
  for (const kind of ["hook", "phone"]) {
    const source = read(`${kind}-workflow-preview.tsx`);
    if (kind === "hook") {
      assert.match(source, /requestedSection === "create" \|\| requestedSection === "edit" \|\| requestedSection === "schedule" \? requestedSection : recovery\.session\.section/);
      assert.match(source, /useState<WorkflowSection>\(initialSection\)/);
      assert.match(source, /<ExploreStudioShell/);
      for (const id of ["step-create", "step-edit", "step-schedule"]) assert.match(source, new RegExp(`<WorkflowStepCard[\\s\\S]*?id="${id}"`));
      const create = source.slice(source.indexOf('id="step-create"'), source.indexOf('id="step-edit"'));
      const editing = source.slice(source.indexOf('id="step-edit"'), source.indexOf('id="step-schedule"'));
      const scheduling = source.slice(source.indexOf('id="step-schedule"'), source.indexOf("</ExploreStudioShell>"));
      assert.match(create, /<HookWorkflowComposer/);
      assert.doesNotMatch(create, /WorkflowCompositionPanel|WorkflowSchedulingPanel/);
      assert.match(editing, /<WorkflowCompositionPanel/);
      assert.doesNotMatch(editing, /WorkflowSchedulingPanel|WorkflowComposer/);
      assert.match(scheduling, /<WorkflowSchedulingPanel/);
      assert.equal((source.match(/<WorkflowEditWorkspace\b/g) ?? []).length, 1, "Create and Demo keep one shared overview");
    } else {
      assert.match(source, /useState<WorkflowSection>\("create"\)/);
      assert.match(source, /<Tabs.Root[^>]*value=\{section\}/);
      for (const value of ["create", "edit", "schedule"]) assert.match(source, new RegExp(`<Tabs.Panel value="${value}" keepMounted`));
      const create = source.slice(source.indexOf('<Tabs.Panel value="create"'), source.indexOf('<Tabs.Panel value="edit"'));
      const editing = source.slice(source.indexOf('<Tabs.Panel value="edit"'), source.indexOf('<Tabs.Panel value="schedule"'));
      const scheduling = source.slice(source.indexOf('<Tabs.Panel value="schedule"'), source.indexOf("</WorkflowCreationPanel>"));
      assert.match(create, /<PhoneWorkflowComposer/);
      assert.doesNotMatch(create, /WorkflowCompositionPanel|WorkflowSchedulingPanel/);
      assert.match(editing, /<WorkflowCompositionPanel/);
      assert.doesNotMatch(editing, /WorkflowSchedulingPanel|WorkflowComposer/);
      assert.match(scheduling, /<WorkflowSchedulingPanel/);
      assert.match(source, /section === "edit" \? [\s\S]*?<Workflow(?:Edit|Schedule)Workspace/);
    }
    assert.match(source, /Object.values\(scheduleDraft\)\.some\(Boolean\)/);
    assert.match(source, /Your local changes are not saved/);
    assert.match(source, /<WorkflowScheduleWorkspace[\s\S]*?draft=\{scheduleDraft\}/);
  }
});

test("each section shows only its own primary action and supports keyboard tab activation", () => {
  const { WorkflowCreationPanel } = load(panel);
  const { WorkflowSectionNavigation } = load(navigation);
  const nav = WorkflowSectionNavigation();
  const tabs = nodes(nav).filter((node) => node.type === "tab");
  assert.deepEqual(tabs.map((node) => node.props.value), ["create", "edit", "schedule"]);
  for (const [index, label] of ["Create", "Edit", "Schedule"].entries()) assert.equal(text(tabs[index]), label);
  assert.equal(nav.props.activateOnFocus, undefined, "Focusing a tab must not start preparation or change stages");
  for (const section of ["create", "edit", "schedule"]) {
    const tree = WorkflowCreationPanel({ kind: "hook", section, children: "content" });
    assert.equal(nodes(tree).filter((node) => node.type === "tab").length, 0);
    const actions = nodes(tree).filter((node) => node.type === "button");
    assert.equal(actions.length, 1);
    assert.equal(actions[0].props.disabled, true);
    assert.equal(tree.props["data-section"], section);
    assert.match(text(actions[0]), new RegExp(section === "create" ? "Generate video" : section === "edit" ? "Prepare final video" : "Schedule post"));
  }
});

test("panel navigation remains outside scrolling settings and leaves retained content and actions intact", () => {
  const { WorkflowCreationPanel } = load(panel);
  const { WorkflowSectionNavigation } = load(navigation);
  const stageNavigation = WorkflowSectionNavigation({ presentation: "panel" });
  const retainedContent = element("textarea", { value: "Keep the existing prompt" });
  let continued = 0;
  const tree = WorkflowCreationPanel({ kind: "hook", section: "create", navigation: stageNavigation, children: retainedContent,
    create: { disabled: false, busy: false, message: "Selected video is ready", onAction() { continued++; } } });
  const settings = nodes(tree).find(node => node.props?.["data-workflow-section-content"] !== undefined);
  assert.ok(nodes(settings).includes(retainedContent));
  assert.equal(nodes(settings).includes(stageNavigation), false, "Stage navigation must stay reachable above the scrolling form");
  assert.equal(tree.props.children[0], stageNavigation);
  assert.deepEqual(nodes(stageNavigation).filter(node => node.type === "tab").map(node => node.props.value), ["create", "edit", "schedule"]);
  assert.equal(stageNavigation.props.activateOnFocus, undefined);
  nodes(tree).find(node => node.type === "button").props.onClick();
  assert.equal(continued, 1);
});

test("focused clip actions stay above scrollable tools without a separate bottom footer", () => {
  const { WorkflowCreationPanel } = load(panel);
  let saved = 0;
  const actions = element("button", { children: "Save edits", onClick: () => saved++ });
  const content = element("textarea", { value: "Keep text" });
  const tree = WorkflowCreationPanel({ kind: "hook", section: "edit", children: content, actionContent: actions });
  const toolbar = nodes(tree).find(n => n.props?.["data-workflow-edit-actions"] !== undefined);
  const settings = nodes(tree).find(n => n.props?.["data-workflow-section-content"] !== undefined);
  assert.equal(toolbar.props.children, actions); assert.ok(nodes(settings).includes(content));
  assert.equal(nodes(tree).some(n => n.type === "footer"), false);
  assert.equal(nodes(settings).includes(actions), false);
  toolbar.props.children.props.onClick(); assert.equal(saved, 1);
  assert.ok(nodes(tree).indexOf(toolbar) < nodes(tree).indexOf(settings));
});

test("connected Prepare final video and Schedule post forward real actions and render guarded progress/errors", () => {
  const { WorkflowCreationPanel } = load(panel);
  for (const kind of ["hook", "phone"]) for (const section of ["edit", "schedule"]) {
    let calls = 0, refreshes = 0;
    const action = { disabled: false, busy: false, message: "Ready to confirm.", error: "A response was lost.", onAction() { calls++; }, refresh() { refreshes++; } };
    const tree = WorkflowCreationPanel({ kind, section, [section]: action, children: "settings" });
    const buttons = nodes(tree).filter(n => n.type === "button");
    const primary = buttons.find(n => text(n) === (section === "edit" ? "Prepare final video" : "Schedule post"));
    assert.equal(primary.props.disabled, false); primary.props.onClick(); assert.equal(calls, 1);
    assert.doesNotMatch(visibleText(tree), /Ready to confirm/); assert.match(text(tree), /Ready to confirm/, "routine readiness remains accessible without a visible card"); assert.match(text(nodes(tree).find(n => n.props.role === "alert")), /response was lost/);
    buttons.find(n => text(n) === "Refresh status").props.onClick(); assert.equal(refreshes, 1);
    const busy = WorkflowCreationPanel({ kind, section, [section]: { ...action, busy: true, disabled: true }, children: "settings" });
    assert.equal(nodes(busy).filter(n => n.type === "button").every(n => n.props.disabled), true);
  }
});

test("a default caption and an account selection compose in either order", () => {
  const base = { platform: "instagram", caption: "", date: "", time: "", connectionId: "" };
  const caption = current => ({ ...current, caption: "Default line", captionInitialized: true });
  const account = current => schedulingDraft.selectWorkflowAccount(current, "instagram", "00000000-0000-4000-8000-000000000001");
  const captionFirst = schedulingDraft.resolveWorkflowScheduleDraft(schedulingDraft.resolveWorkflowScheduleDraft(base, caption), account);
  const accountFirst = schedulingDraft.resolveWorkflowScheduleDraft(schedulingDraft.resolveWorkflowScheduleDraft(base, account), caption);
  assert.equal(captionFirst.caption, "Default line");
  assert.equal(accountFirst.caption, "Default line");
  assert.deepEqual(captionFirst.accountIds, accountFirst.accountIds);
});

test("Schedule uses enabled named platform icons and forwards draft fields verbatim", () => {
  const { WorkflowSchedulingPanel } = load(schedule);
  const original = { platform: "", caption: "", date: "", time: "" };
  const changes = [];
  const tree = WorkflowSchedulingPanel({ draft: original, onChange: (update) => changes.push(schedulingDraft.resolveWorkflowScheduleDraft(original, update)) });
  const platforms = nodes(tree).filter((node) => node.type === "button" && node.props["data-platform"]);
  assert.deepEqual(platforms.map((node) => [node.props["aria-label"], node.props["aria-pressed"]]), [["Instagram", false], ["YouTube", false]]);
  assert.equal(nodes(tree).find((node) => node.props.role === "group").props["aria-label"], "Posting platforms");
  assert.deepEqual(nodes(tree).filter((node) => node.type === "platform-icon").map((node) => node.props.platform), ["instagram", "youtube"]);
  platforms[0].props.onClick();
  nodes(tree).find((node) => node.type === "post-caption-field").props.onChange("  My caption\nunchanged  ");
  nodes(tree).find((node) => node.props.type === "date").props.onChange({ target: { value: "2026-10-20" } });
  nodes(tree).find((node) => node.type === "time-picker").props.onChange("14:30");
  assert.deepEqual(changes.map((draft) => [draft.platform, draft.caption, draft.date, draft.time]), [["instagram", "", "", ""], ["", "  My caption\nunchanged  ", "", ""], ["", "", "2026-10-20", ""], ["", "", "", "14:30"]]);
  assert.equal(nodes(tree).filter((node) => node.type === "input").length, 1);
  assert.doesNotMatch(visibleText(tree), /Account|Select platform|Local draft only|no post will be scheduled/);
  assert.equal(nodes(tree).find(node => node.type === "post-caption-field").props.value, "");
  assert.equal(changes[1].captionInitialized, true);
  assert.equal(nodes(tree).find((node) => node.props.type === "date").props["aria-describedby"], "schedule-test-timezone");
  assert.match(text(nodes(tree).find((node) => node.props.id === "schedule-test-timezone")), /Time zone:/);
  assert.equal(original.caption, "");
  for (const platform of ["instagram", "youtube"]) {
    const selected = WorkflowSchedulingPanel({ draft: { ...original, platform }, onChange() {} });
    const pressed = nodes(selected).filter((node) => node.props["aria-pressed"] === true && node.props["data-platform"]);
    assert.equal(pressed.length, 1);
    assert.equal(pressed[0].props["data-platform"], platform);
  }
});

test("named schedule time edits preserve other draft fields and support canonical edge values", () => {
  const { WorkflowSchedulingPanel } = load(schedule);
  const draft = { platform: "instagram", caption: "Keep this caption", date: "2026-10-30", time: "21:30", connectionId: "owned-account", captionInitialized: true };
  const original = structuredClone(draft), changes = [];
  const tree = WorkflowSchedulingPanel({ draft, timezone: "Asia/Kolkata", onChange: value => changes.push(schedulingDraft.resolveWorkflowScheduleDraft(draft, value)) });
  assert.equal(changes.length, 0, "Rendering must not submit or modify a draft");
  const timeField = nodes(tree).find(node => node.type === "time-picker");
  assert.equal(timeField.props.value, "21:30");
  for (const time of ["00:00", "09:30", "21:30", "23:59", ""]) {
    timeField.props.onChange(time);
    assert.deepEqual({ ...changes.at(-1) }, { ...original, time, publishMode: "scheduled", fiveMinutesFromSubmit: undefined });
  }
  assert.deepEqual(draft, original, "Controlled field must not mutate the accepted draft");
  const restored = WorkflowSchedulingPanel({ draft: changes[2], timezone: "Asia/Kolkata", onChange() {} });
  assert.equal(nodes(restored).find(node => node.type === "time-picker").props.value, "21:30");
  assert.match(text(restored), /Asia\/Kolkata/);
});

test("Schedule footer stays clean without implying publishing is connected", () => {
  const { WorkflowCreationPanel } = load(panel);
  for (const kind of ["hook", "phone"]) {
    const tree = WorkflowCreationPanel({ kind, section: "schedule", children: "settings" });
    const footer = nodes(tree).find((node) => node.type === "footer");
    assert.equal(visibleText(footer), "Schedule post");
    const action = nodes(footer).find((node) => node.type === "button");
    assert.equal(action.props.disabled, true);
    assert.equal(action.props["aria-describedby"], `${kind}-preview-limits`);
    assert.match(action.props.title, /Scheduling is not connected/);
    assert.match(text(nodes(tree).find(node => node.props?.["data-workflow-section-content"] !== undefined)), /scheduling are not connected/);
    assert.doesNotMatch(text(footer), /scheduling are not connected/);
  }
});

test("desktop panels share a stretching row and bottom actions without independent sticky height", () => {
  const styles = read("workflow-creation.module.css");
  const desktop = styles.slice(styles.indexOf("@media (min-width: 1024px) {"), styles.indexOf("@media (min-width: 1024px) and"));
  assert.match(desktop, /\.layout[^}]*align-items: stretch/);
  assert.match(desktop, /\.controls, \.main\s*\{\s*align-self: stretch/);
  assert.match(styles, /\.actionFooter[^}]*margin-top: auto/);
  assert.doesNotMatch(desktop, /position: sticky|position: fixed|overflow(?:-y)?:\s*(auto|scroll|hidden)/);
});

test("spare desktop Create space goes to the instructions field without stretching other inputs", () => {
  const form = read("workflow-creation-form.tsx");
  const styles = read("workflow-creation.module.css");
  const desktop = styles.slice(styles.indexOf("@media (min-width: 1024px) {"), styles.indexOf("@media (min-width: 1024px) and"));
  assert.match(form, /<div className=\{creation.instructionsField\}>/);
  assert.match(desktop, /\.controls\[data-section="create"\] \.controlContent/);
  assert.match(desktop, /\.controls\[data-section="create"\] \.sectionPanel:not\(\[hidden\]\):not\(\[data-ending-style\]\)/);
  assert.match(desktop, /\.controls\[data-section="create"\] \.instructionsField\s*\{ flex: 1/);
  assert.match(desktop, /\.instructionsField \.prompt\s*\{ flex: 1; height: auto; min-height: 72px/);
  assert.doesNotMatch(desktop, /\.scheduling \.prompt|ResizeObserver|overflow(?:-y)?:\s*(auto|scroll|hidden)/);
});

test("editing excludes scheduling and explains shared subtitle scope", () => {
  const creationCanvas = read("workflow-preview-canvas.tsx");
  assert.doesNotMatch(creationCanvas, /WorkflowCompositionPanel|WorkflowSchedulingPanel/);
  assert.match(creationCanvas, /Selected source video preview/);
  assert.match(creationCanvas, /Continue to edit/);
  assert.match(creationCanvas, /Add your app screen and instructions in Create/);
  assert.doesNotMatch(edit, /aria-label="Scheduling"|Schedule<\/Button>/);
  assert.match(edit, /Demo sound/);
  assert.match(edit, /Demo audio/);
  assert.match(edit, /EXPLORE_SUBTITLE_SCOPE_LABEL/);
  assert.match(edit, /including both segments/);
  assert.match(edit, /Nothing is trimmed automatically/);
  assert.match(workspace, /demo.asset \? <>\{demoFraming \? <WorkflowDemoPreview/);
  assert.match(workspace, /: <WorkflowMediaPlayer asset=\{demoPreview \?\? demo.asset\}/);
  assert.match(workspace, /className=\{creation.demoPlayer\}/);
  assert.doesNotMatch(workspace, /autoPlay|\.mp4|setInstructions|onInstructionsChange/);
  assert.match(workspace, /draft.caption \|\|/);
});

test("Schedule video is a white primary action on the videos overviews of Hook, Talking Head and Text on screen", () => {
  const demoSection = read("format-demo-section.tsx");
  assert.match(demoSection, /const overviewScheduleButton = <Button type="button" variant="neutral" className="h-11 font-semibold shadow-sm hover:shadow transition-shadow" disabled=\{scheduleDisabled\} onClick=\{onContinue\}>Schedule video<\/Button>/);
  assert.doesNotMatch(demoSection, /const overviewScheduleButton = <Button type="button" variant="outline"/);
  const editor = read("format-video-editor.tsx");
  assert.match(editor, /variant=\{format === "wall_text" \? "neutral" : "outline"\}/, "Text on screen's schedule CTA is white; Hook/Talking Head keep their outline return affordance");
  const preview = read("hook-workflow-preview.tsx");
  // UGC-UI-20261209-STEP2-POLISH-TOP5: one guarded white button. UGC-UI-20261209-STEP2-EDITOR-LAYOUT:
  // Talking Head renders it once at the bottom of the clip panel on every size; Cutout keeps its title slot (hidden).
  assert.match(preview, /const renderTalkingHeadScheduleButton = \(sizing: string\) => \(\s*<Button type="button" variant="neutral" className=\{cn\(sizing, "font-semibold shadow-sm hover:shadow transition-shadow"\)\} disabled=\{!generationEnabled \|\| \(!clips\.source && !finish\.output\) \|\| finish\.edit\.busy \|\| finish\.edit\.processing\} onClick=\{triggerPrepareAndSchedule\}>\{finish\.edit\.busy \|\| finish\.edit\.processing \? "Preparing video…" : "Schedule video"\}<\/Button>/);
  assert.match(preview, /if \(!isCutoutWorkflow\) return editWorkspace\(\{[\s\S]*?data-inspector-schedule-footer className="border-t border-border\/60 px-5 py-4">\{renderTalkingHeadScheduleButton\("h-11 w-full"\)\}/);
  assert.equal((preview.match(/renderTalkingHeadScheduleButton\("h-11 w-full"\)/g) ?? []).length, 1);
  const { WorkflowEditWorkspace } = load(workspace, {
    react: { useState(initial) { return [initial, () => {}]; }, useEffect() {}, useMemo: fn => fn },
    "@/components/explore/hook-workflow-media-controls": { RemoveMediaButton: "remove-media", WorkflowFilePicker: "file-picker", WorkflowMediaPlayer: "player" },
    "@/components/explore/workflow-sequence-preview": { WorkflowSequencePreview: "sequence-preview" },
    "@/lib/explore/sequence-preview": { mapSequencePreviewDemoAudio: () => null, mapSequencePreviewDemoReference: () => null },
    "@/lib/explore/reference-audio-preview": { getReferenceAudioPreview: () => null },
    "@/lib/explore/workflow-default-music-client": { loadWorkflowDefaultMusic: async () => null },
    "@/lib/firebase/auth": { getCurrentUserIdToken: async () => "token" },
    "@/components/explore/workflow-demo-controls": { WorkflowDemoPreview: "demo-preview" },
    "@/components/explore/workflow-scheduling-panel": { SCHEDULE_PLATFORMS: ["instagram", "youtube"] },
    "@/components/explore/talking-head-schedule-preview.module.css": { default: {} },
  });
  const attachment = { asset: null, loading: false, error: null, choose() {}, remove() {}, chooseRemote() {}, clearError() {} };
  const action = element("button", { children: "Schedule video" });
  const tree = WorkflowEditWorkspace({ kind: "hook", demo: attachment, demoAudio: attachment, scheduleAction: action });
  const headingRow = nodes(tree).find(node => Array.isArray(node.props?.children) && nodes(node).some(node => node.type === "h2" && text(node) === "Your videos"));
  assert.ok(nodes(headingRow).includes(action), "the Schedule action renders beside the overview title");
  assert.equal(nodes(tree).filter(node => node.type === "button" && text(node) === "Schedule video").length, 1);
  const plain = WorkflowEditWorkspace({ kind: "hook", demo: attachment, demoAudio: attachment });
  assert.equal(nodes(plain).some(node => node.type === "button" && text(node) === "Schedule video"), false, "no schedule action renders without the prop");
});

test("the section implementation does not add requests, storage, prompts or affect Recreate", () => {  for (const source of [panel, schedule, edit, workspace]) assert.doesNotMatch(source, /\bfetch\(|localStorage|sessionStorage|use server|\.trigger\(|setInstructions|onInstructionsChange/);
  for (const path of ["recreate-workspace.tsx", "recreate-generation-panel.tsx"]) assert.doesNotMatch(read(path), /WorkflowSchedulingPanel|WorkflowEditWorkspace|WorkflowCreationPanel/);
  const styles = read("workflow-creation.module.css");
  assert.match(styles, /\.sectionPanel\[hidden\][^}]*display: none/);
  assert.match(styles, /prefers-reduced-motion: reduce[^}]*sectionPanel[^}]*animation: none/);
});

test("shared polish retains app disabled and focus treatment with reduced-motion transitions", () => {
  const styles = read("workflow-creation.module.css");
  const sharedButton = readFileSync(new URL("../components/ui/button.tsx", import.meta.url), "utf8");
  assert.match(sharedButton, /disabled:opacity-55/);
  assert.doesNotMatch(styles, /\.primaryAction:disabled/);
  assert.match(sharedButton, /focus-visible:ring-3 focus-visible:ring-ring\/30/);
  assert.doesNotMatch(styles, /\.controls :global\(button:focus-visible\)/, "Workflow buttons retain the app's shared focus treatment");
  assert.match(styles, /\.referenceButton\[data-state="selected"\][^}]*border-color: var\(--foreground\)/);
  assert.match(styles, /prefers-reduced-motion: reduce[\s\S]*\.referenceButton[^}]*transition: none/);
  assert.match(styles, /max-width: 1023px[^}]*height: 44px/);
  assert.doesNotMatch(panel, /disabled:opacity-75|Video rendering is not connected yet/);
  assert.match(schedule, /<h2 className="text-lg font-semibold tracking-tight">Schedule your/);
  for (const source of [edit, read("workflow-creation-form.tsx")]) assert.match(source, /<h2 className="sr-only">/);
});
