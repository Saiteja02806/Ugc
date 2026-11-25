import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {canViewTrendingScreen} from "./screen-access.ts";
import {isAutomaticCarouselGenerationPaused} from "../carousel/generation-hold.ts";

test("Trending screen is hidden for every account including existing users and vtu19403@veltech.edu.in",()=>{
  for(const email of ["vtu19403@veltech.edu.in","another@veltech.edu.in","creator@example.com"," SPACED@Example.COM "])
    assert.equal(canViewTrendingScreen({email,emailVerified:true}),false);
  for(const emailVerified of [true,false,null,undefined])
    assert.equal(canViewTrendingScreen({email:"creator@example.com",emailVerified}),false);
});

test("signed-out visitors and empty identities never see Trending",()=>{
  for(const email of ["", "   ", null, undefined])
    assert.equal(canViewTrendingScreen({email,emailVerified:true}),false);
  assert.equal(canViewTrendingScreen({}),false);
  assert.equal(canViewTrendingScreen(null),false);
  assert.equal(canViewTrendingScreen(undefined),false);
});

test("screen access disables Trending globally without any pilot allowlist",()=>{
  const source=readFileSync(new URL("./screen-access.ts",import.meta.url),"utf8");
  assert.doesNotMatch(source,/PILOT|ALLOWLIST/);
  assert.match(source,/return false;/);
});

test("sidebar hides Trending and /dashboard immediately redirects to /explore without mounting Trending",()=>{
  const read=(file:string)=>readFileSync(new URL(file,import.meta.url),"utf8");
  const sidebar=read("../../components/layout/app-sidebar.tsx"),gate=read("../../components/trending/trending-screen-access.tsx"),dashboard=read("../../app/dashboard/page.tsx");
  assert.doesNotMatch(sidebar,/label: "Trending"|href: "\/dashboard"/);
  assert.match(dashboard,/redirect\("\/explore"\)/);
  assert.doesNotMatch(dashboard,/TrendingScreenAccess|TrendingWorkspace/);
  assert.match(gate,/if \(!loading && !allowed\) router.replace\("\/explore"\)/);
  assert.ok(gate.indexOf("if (loading || !allowed)")<gate.indexOf("return <TrendingWorkspace />"));
  assert.doesNotMatch(gate,/localStorage|searchParams|fetch\(/);
});

test("screen visibility does not resume automatic Carousel generation",()=>{
  assert.equal(isAutomaticCarouselGenerationPaused("true"),true);
  assert.equal(isAutomaticCarouselGenerationPaused(""),true);
});
