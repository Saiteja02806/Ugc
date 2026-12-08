import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {STUDIO_HERO_FAN_CARDS,STUDIO_SHOWCASE_ITEMS} from '../../lib/characters/studio-showcase.ts';

const exports={};const jsx=(type,props)=>({type,props});
const imports={
  'react/jsx-runtime':{jsx,jsxs:jsx},
  'next/image':{default:'Image'},
  'lucide-react':{Bookmark:'Bookmark',LayoutGrid:'LayoutGrid'},
  '@/components/ui/spinner':{Spinner:'Spinner'},
  '@/components/ui/loading-indicator':{LoadingIndicator:'LoadingIndicator'},
  '@/lib/characters/studio-showcase':{STUDIO_HERO_FAN_CARDS,STUDIO_SHOWCASE_ITEMS},
  './image-download-button':{ImageDownloadButton:'Download'},
  './influencer-studio.module.css':{default:new Proxy({},{get:(_,key)=>key})},
};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./influencer-canvas.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>{assert(name in imports,name);return imports[name]}});
const flatten=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(flatten)];
const job={id:'job-owned',isTerminal:true,output:{url:'https://owned/image.png',mediaAssetId:'asset-owned'}};
function render(patch={}){const saved=[];const tree=exports.InfluencerCanvas({userId:'owner',selection:{},activeJobs:[job],isGenerating:false,onSaveCharacter:id=>saved.push(id),savingJobId:null,...patch});return{nodes:flatten(tree),saved}}
test('Save precedes Download with original owned asset and handlers',()=>{
 const h=render(),actions=h.nodes.find(n=>n.props.className==='candidateActions').props.children;
 assert.equal(actions[0].type,'button');assert.equal(actions[0].props.children[1],'Save to My Influencers');assert.equal(actions[0].props.disabled,false);
 actions[0].props.onClick();assert.deepEqual(h.saved,['job-owned']);
 assert.equal(actions[1].type,'Download');assert.equal(actions[1].props.assetId,'asset-owned');assert.equal(actions[1].props.userId,'owner');assert.equal(actions[1].props.label,'Download');
});
test('saved and saving locks remain while download remains available',()=>{
 for(const patch of[{savedCharacterIds:new Set(['asset-owned'])},{savedCharacterIds:new Set(['job-owned'])},{savingJobId:'job-owned'}]){
  const {nodes}=render(patch),actions=nodes.find(n=>n.props.className==='candidateActions').props.children;
  assert.equal(actions[0].props.disabled,true);assert.equal(actions[1].type,'Download');
 }
});
test('loading empty and error states do not expose stale result actions',()=>{
 for(const patch of[{isGenerating:true},{activeJobs:[]},{activeJobs:[{id:'failed',isTerminal:true,status:'failed',error:'Retry later'}]}])assert(!render(patch).nodes.some(n=>n.type==='Download'));
});
test('empty studio stage renders the 5-card hero fan deck and headline, hides tabs/grid, and switches to generation on Generate',()=>{
 const {nodes:emptyNodes}=render({activeJobs:[]});
 const fanCards=emptyNodes.filter(n=>typeof n.props?.className==='string'&&n.props.className.includes('heroFanCard '));
 assert.equal(fanCards.length,5);
 assert(!emptyNodes.some(n=>n.props?.className==='showcaseTabsBar'));
 assert(!emptyNodes.some(n=>n.props?.className==='showcaseGrid'));
 assert.equal(STUDIO_SHOWCASE_ITEMS.length,7);
 const {nodes:generatingNodes}=render({activeJobs:[],isGenerating:true});
 assert(generatingNodes.some(n=>n.props?.className==='generatingState'));
 assert(!generatingNodes.some(n=>n.props?.className==='heroStudioStage'));
 const {nodes:resultNodes}=render({activeJobs:[job],isGenerating:false});
 assert(resultNodes.some(n=>n.props?.className==='resultsGrid'));
 assert(!resultNodes.some(n=>n.props?.className==='heroStudioStage'));
});
test('optional Character sheet action appears after Save and Download without changing their order',()=>{
 const handedOff=[];
 const {nodes}=render({onCreateCharacterSheet:item=>handedOff.push(item.id)});
 const actions=nodes.find(n=>n.props.className==='candidateActions').props.children;
 assert.equal(actions[0].type,'button');
 assert.equal(actions[1].type,'Download');
 assert.equal(actions[2].type,'button');
 assert.equal(actions[2].props['data-make-character-sheet'],true);
 actions[2].props.onClick();
 assert.deepEqual(handedOff,['job-owned']);
});
test('failed state shows Job ID and compact Retry only when retryable; idle/completed stay clean',()=>{
 const retried=[];
 const retryableFailed={id:'job-failed-retryable',isTerminal:true,status:'failed',error:'Timed out.',retryable:true,output:null};
 const terminalFailed={id:'job-failed-terminal',isTerminal:true,status:'failed',error:'Moderation blocked.',retryable:false,output:null};
 const retryRender=render({activeJobs:[retryableFailed],onRetryJob:id=>retried.push(id)});
 assert(retryRender.nodes.some(n=>String(n.props?.children??'').includes('job-failed-retryable')));
 const retryBtn=retryRender.nodes.find(n=>n.type==='button'&&n.props['data-retry-character-job']==='job-failed-retryable');
 assert(retryBtn);
 retryBtn.props.onClick();
 assert.deepEqual(retried,['job-failed-retryable']);

 const terminalRender=render({activeJobs:[terminalFailed],onRetryJob:id=>retried.push(id)});
 assert(terminalRender.nodes.some(n=>String(n.props?.children??'').includes('job-failed-terminal')));
 assert(!terminalRender.nodes.some(n=>n.type==='button'&&n.props['data-retry-character-job']));

 const cleanRender=render({activeJobs:[job],onRetryJob:id=>retried.push(id)});
 assert(!cleanRender.nodes.some(n=>n.props?.['data-character-failed-jobs']));
 assert(!cleanRender.nodes.some(n=>n.type==='button'&&n.props['data-retry-character-job']));
});
test('partial-batch running keeps completed and failed items visible while another job in the session runs',()=>{
 const queued={id:'job-running',isTerminal:false,status:'queued',error:null,retryable:false,output:null};
 const failed={id:'job-failed',isTerminal:true,status:'failed',error:'Provider busy.',retryable:true,output:null};
 const {nodes}=render({activeJobs:[job,failed,queued],isGenerating:true,onRetryJob:()=>{}});
 assert(nodes.some(n=>n.props?.className==='generatingState'));
 assert(nodes.some(n=>n.props?.className==='resultsGrid'));
 assert(nodes.some(n=>n.type==='Download'));
 assert(nodes.some(n=>n.props?.['data-character-failed-jobs']));
 assert(nodes.some(n=>n.type==='button'&&n.props['data-retry-character-job']==='job-failed'));
});
