import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {canViewTrendingScreen} from "./screen-access.ts";
import {isAutomaticCarouselGenerationPaused} from "../carousel/generation-hold.ts";

test("every signed-in account can see Trending",()=>{
  for(const email of ["vtu19403@veltech.edu.in","another@veltech.edu.in","creator@example.com"," SPACED@Example.COM "])
    assert.equal(canViewTrendingScreen({email,emailVerified:true}),true);
  // Signed-in but not yet email-verified is still a signed-in account.
  for(const emailVerified of [true,false,null,undefined])
    assert.equal(canViewTrendingScreen({email:"creator@example.com",emailVerified}),true);
});

test("signed-out visitors and empty identities never see Trending",()=>{
  for(const email of ["", "   ", null, undefined])
    assert.equal(canViewTrendingScreen({email,emailVerified:true}),false);
  assert.equal(canViewTrendingScreen({}),false);
  assert.equal(canViewTrendingScreen(null),false);
  assert.equal(canViewTrendingScreen(undefined),false);
});

test("screen access no longer keys off a single owner email",()=>{
  const source=readFileSync(new URL("./screen-access.ts",import.meta.url),"utf8");
  assert.doesNotMatch(source,/veltech/i);
  assert.doesNotMatch(source,/PILOT|ALLOWLIST/);
});

test("sidebar and dashboard use the same rollout; denied/loading users never mount Trending",()=>{
  const read=(file:string)=>readFileSync(new URL(file,import.meta.url),"utf8");
  const sidebar=read("../../components/layout/app-sidebar.tsx"),gate=read("../../components/trending/trending-screen-access.tsx");
  assert.match(sidebar,/canViewTrendingScreen\(user\)/);
  assert.match(sidebar,/key: "trending", label: "Trending", href: "\/dashboard"/);
  assert.match(gate,/if \(!loading && !allowed\) router.replace\("\/explore"\)/);
  assert.ok(gate.indexOf("if (loading || !allowed)")<gate.indexOf("return <TrendingWorkspace />"));
  assert.match(read("../../app/dashboard/page.tsx"),/<TrendingScreenAccess \/>/);
  assert.doesNotMatch(gate,/localStorage|searchParams|fetch\(/);
});

test("screen visibility does not resume automatic Carousel generation",()=>{
  assert.equal(isAutomaticCarouselGenerationPaused("true"),true);
  assert.equal(isAutomaticCarouselGenerationPaused(""),true);
});
