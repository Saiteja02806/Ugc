/* eslint-disable @typescript-eslint/no-require-imports -- Actual analytics day dialogs with the real compiled app CSS. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const postcss = require("postcss");
const { webpack } = require("next/dist/compiled/webpack/webpack");
let playwright;
try { playwright = require("playwright"); }
catch { playwright = require(path.join(process.env.USERPROFILE, ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright")); }

const root = path.resolve(__dirname, ".."), out = path.join(root, ".tmp/analytics-day-dialog-scroll");
fs.mkdirSync(out, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(out, name), data);
write("loader.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;`);
write("css-loader.cjs", `module.exports=function(){return "export default new Proxy({}, { get: (_, key) => typeof key === 'string' ? 'fixture-' + key : undefined });";};`);
write("auth.tsx", `import {createContext,useContext} from 'react';const Auth=createContext({user:{uid:'owner-a',emailVerified:true,email:'fixture@example.com'}});export const useAuth=()=>useContext(Auth);export const getCurrentUserIdToken=async()=> 'fixture-token';`);
write("link.tsx", `export default function Link({children,...props}){return <a {...props}>{children}</a>}`);
write("entry.tsx", `import {createRoot} from 'react-dom/client';
import {InstagramContentDayPickerDialog} from '@/components/analytics/instagram-analytics-workspace';
import {TikTokContentDayPickerDialog} from '@/components/analytics/tiktok-beta-analytics-panel';
import {YouTubeContentDayPickerDialog} from '@/components/analytics/youtube-beta-analytics-panel';
const DAY=8;
const sameDay=i=>new Date(Date.UTC(2026,10,20,3+i,11*(i%5),0)).toISOString();
const instagramItems=Array.from({length:DAY},(_,i)=>({id:'ig-'+(i+1),connectionId:'00000000-0000-4000-8000-000000000001',accountName:i%2===0?'Instagram Demo':'Second Demo',accountUsername:i%2===0?'instagramdemo':'seconddemo',caption:i%2===0?'I stopped alt-tabbing between 6 different apps once everything moved into my laptop notch.':'Most days as a founder are basically: fire, fix, ship, repeat.',contentType:'reel',publishedAt:sameDay(i),mediaType:'VIDEO',metrics:{views:260-i*31,reach:240-i*30,interactions:40-i,likes:30-i,comments:5,saves:3,shares:2},permalink:null,thumbnailUrl:null}));
const tiktokItems=Array.from({length:DAY},(_,i)=>({kind:'public',accountLabel:'TikTok Demo',commentCount:4,coverImageUrl:null,createdAt:sameDay(i),description:'TikTok day fixture video '+(i+1),id:'tt-'+(i+1),likeCount:20-i,metricValue:300-i*35,shareCount:2,shareUrl:null,title:'TikTok day fixture video '+(i+1),viewCount:300-i*35}));
const youtubeItems=Array.from({length:DAY},(_,i)=>({accountLabel:'YouTube Demo',commentCount:3,description:'YouTube day fixture video '+(i+1),id:'yt-'+(i+1),likeCount:18-i,metricValue:280-i*30,publishedAt:sameDay(i),thumbnailUrl:null,title:'YouTube day fixture video '+(i+1),viewCount:280-i*30}));
const noop=()=>{};
const openDayDialog=platform=>{
  const props={date:'2026-11-20',onOpenChange:noop,onSelect:noop};
  if(platform==='instagram')return <InstagramContentDayPickerDialog {...props} items={instagramItems} metric="views" showAccountName />;
  if(platform==='tiktok')return <TikTokContentDayPickerDialog {...props} items={tiktokItems} metric="views" />;
  return <YouTubeContentDayPickerDialog {...props} items={youtubeItems} metric="views" />;
};
let current=<div id="stage" />;
const App=()=>current;
const mount=createRoot(document.getElementById('root'));
window.showDayDialog=platform=>{current=openDayDialog(platform);mount.render(<App/>);};
window.closeDayDialog=()=>{current=<div id="stage" />;mount.render(<App/>);};
mount.render(<App/>);`);

async function compileCss() {
  const source = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
  const result = await postcss([require("@tailwindcss/postcss")]).process(source, { from: path.join(root, "app/globals.css") });
  return result.css;
}

async function main() {
  const css = await compileCss();
  write("compiled-globals.css", css);
  await new Promise((resolve, reject) => {
    const compiler = webpack({ mode: "development", devtool: false, context: root, entry: path.join(out, "entry.tsx"), output: { path: out, filename: "bundle.js" }, resolve: { extensions: [".tsx", ".ts", ".js"], alias: { "@/contexts/auth-context": path.join(out, "auth.tsx"), "@/lib/firebase/auth": path.join(out, "auth.tsx"), "next/link": path.join(out, "link.tsx"), "@": root } }, module: { rules: [{ test: /\.css$/, use: path.join(out, "css-loader.cjs") }, { test: /\.tsx?$/, use: path.join(out, "loader.cjs") }] } });
    compiler.run((error, stats) => compiler.close(() => error || stats.hasErrors() ? reject(error || Error(stats.toString({ all: false, errors: true }))) : resolve()));
  });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://fixture");
    if (url.pathname === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); return fs.createReadStream(path.join(out, "bundle.js")).pipe(res); }
    if (url.pathname === "/globals.css") { res.writeHead(200, { "Content-Type": "text/css" }); return res.end(css); }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end('<html class="dark" data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/globals.css"><style>body{margin:0}svg{width:18px;height:18px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}[hidden]{display:none!important}</style></head><body><div id="root"></div><script>window.process={env:{}}</script><script src="/bundle.js"></script></body></html>');
  });

  let browser;
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    browser = await playwright.chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);

    const platforms = [
      { key: "instagram", button: "instagram", title: "Posts from 20 Nov 2026" },
      { key: "tiktok", button: "tiktok", title: "Videos from 20 Nov 2026" },
      { key: "youtube", button: "youtube", title: "Videos from 20 Nov 2026" },
    ];
    for (const platform of platforms) {
      await page.evaluate((key) => window.showDayDialog(key), platform.button);
      await page.getByRole("heading", { name: platform.title }).waitFor();
      const dialog = page.locator('[data-slot="dialog-content"]').last();
      const list = dialog.locator("ul").first();
      const rows = list.locator("li");
      assert.equal(await rows.count(), 8, `${platform.key}: all 8 same-day posts are mounted in the list`);

      const before = await list.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollTop: el.scrollTop }));
      assert.ok(before.scrollHeight > before.clientHeight + 1, `${platform.key}: the list content overflows the clamped dialog, so it must scroll (not clip)`);
      write(`${platform.key}-before-scroll.png`, Buffer.from(await page.screenshot()));

      await rows.nth(3).hover();
      await page.mouse.wheel(0, 600);
      await page.waitForFunction(
        (previous) => { const el = document.querySelector('[data-slot="dialog-content"] ul'); return el && el.scrollTop > previous; },
        before.scrollTop
      );

      const reached = await list.evaluate((el) => { el.scrollTop = el.scrollHeight; return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }; });
      assert.ok(reached.scrollTop + reached.clientHeight >= reached.scrollHeight - 1, `${platform.key}: scrolling reaches the last post`);
      const dialogBox = await dialog.boundingBox();
      const rowBox = await rows.nth(7).boundingBox();
      assert.ok(rowBox, `${platform.key}: the last post renders`);
      assert.ok(rowBox.y >= dialogBox.y - 1 && rowBox.y + rowBox.height <= dialogBox.y + dialogBox.height + 1, `${platform.key}: the last post is fully inside the dialog, not clipped`);
      write(`${platform.key}-after-scroll.png`, Buffer.from(await page.screenshot()));

      await page.evaluate(() => window.closeDayDialog());
      await page.waitForFunction(() => !document.querySelector('[data-slot="dialog-content"]'));
    }
    assert.deepEqual(errors, [], "no page errors");
    console.log(`analytics day dialog scroll check PASS (${platforms.length} dialogs)`);
  } finally {
    server.close();
    if (browser) await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
