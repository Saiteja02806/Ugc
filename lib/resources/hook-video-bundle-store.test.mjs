import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { test, mock, after } from 'node:test';
import { bundleStatus, claimBundleDownload, validateBundleItems } from './hook-video-bundle.ts';
import manifest from './hook-video-bundle-manifest.json' with {type:'json'};

const originalBucket = process.env.GCP_STORAGE_BUCKET;
process.env.GCP_STORAGE_BUCKET = 'bundle-adapter-test';
after(()=>{if(originalBucket===undefined)delete process.env.GCP_STORAGE_BUCKET;else process.env.GCP_STORAGE_BUCKET=originalBucket});
const objects=new Map();let denied=false,omitGeneration=false;
const archiveMeta=new Map();let lastSignedOpts=null;let failSign=false;
const storageError=code=>Object.assign(new Error('Storage fixture '+code),{code});
mock.module('@google-cloud/storage',{namedExports:{Storage:class {
  constructor(options){this.autoRetry=options.retryOptions.autoRetry}
  bucket(name){assert.equal(name,'bundle-adapter-test');const autoRetry=this.autoRetry;return {file(key){return {
    createReadStream(){assert.equal(autoRetry,key.startsWith('resources/hook-video-bundle/v2/archives/'));const s=new PassThrough(), current=objects.get(key);queueMicrotask(()=>{
      if(denied){s.destroy(storageError(403));return}if(!current){s.destroy(storageError(404));return}
      s.emit('response',{headers:omitGeneration?{}:{'x-goog-generation':String(current.generation)}});s.end(current.bytes);
    });return s},
    async save(bytes,options){assert.equal(autoRetry,false);assert.equal(options.resumable,false);assert.equal(options.metadata.cacheControl,'no-store');
      if(denied)throw storageError(403);
      const current=objects.get(key);if(options.preconditionOpts.ifGenerationMatch!==String(current?.generation??0))throw storageError(412);
      objects.set(key,{generation:(current?.generation??10000000000000000n)+1n,bytes:Buffer.from(bytes)});
    },
    async getMetadata(){
      if(key.endsWith('/downloads.json'))throw new Error('Counter must read bytes/generation in one response');
      if(!archiveMeta.has(key))throw storageError(404);
      return [archiveMeta.get(key)];
    },
    async getSignedUrl(opts){
      if(failSign)throw Object.assign(new Error('Cannot sign data without `client_email`.'),{name:'SigningError'});
      lastSignedOpts={key,opts};
      return [`https://storage.googleapis.com/bundle-adapter-test/${key}?X-Goog-Signature=verified`];
    },
  }}}}
}}});
const {createHookBundleStore,prepareHookBundleDownloadUrl,prepareHookBundleClipDownloadUrl}=await import('./hook-video-bundle-service.ts');
const bundleHash=validateBundleItems(manifest.items);
const key=()=>`resources/hook-video-bundle/tests/${randomUUID()}/downloads.json`;
test('GCS adapter uses exact generation strings, compare-and-swap and restart readback',async()=>{
  const path=key(),store=createHookBundleStore(path);assert.equal(await store.read(),null);
  assert.equal(await claimBundleDownload(store,bundleHash,randomUUID()),'accepted');
  const saved=await store.read();assert.equal(saved.generation,'10000000000000001');
  assert.equal(await store.replace('0',saved.value),false);
  assert.equal((await bundleStatus(createHookBundleStore(path),bundleHash)).count,1);
});
test('real storage adapter contract admits exactly 100 of 110 concurrent claims',async()=>{
  const store=createHookBundleStore(key());
  const r=await Promise.all(Array.from({length:110},()=>claimBundleDownload(store,bundleHash,randomUUID(),{pause:async()=>undefined,maxAttempts:120})));
  assert.equal(r.filter(x=>x==='accepted').length,100);assert.equal(r.filter(x=>x==='exhausted').length,10);
});
test('403, corrupt JSON and missing generation never become an empty counter',async()=>{
  const path=key(),store=createHookBundleStore(path);denied=true;
  await assert.rejects(store.read(),e=>e.code===403);denied=false;
  objects.set(path,{generation:1n,bytes:Buffer.from('{bad json')});await assert.rejects(store.read());
  objects.set(path,{generation:1n,bytes:Buffer.from('{}')});omitGeneration=true;await assert.rejects(store.read());omitGeneration=false;
  assert.throws(()=>createHookBundleStore('users/private-file'));
});
test('prepareHookBundleDownloadUrl signs verified prebuilt v2 archive, returns null on 404, and rejects mismatched bundleHash',async()=>{
  const archiveKey=`resources/hook-video-bundle/v2/archives/${bundleHash}.zip`;
  const signal=new AbortController().signal;
  assert.equal(await prepareHookBundleDownloadUrl(signal,{archiveKey}),null);

  archiveMeta.set(archiveKey,{
    generation:'123456',
    size:'356211456',
    metadata:{bundleHash,videoCount:String(manifest.items.length)},
  });
  const url=await prepareHookBundleDownloadUrl(signal,{archiveKey});
  assert.equal(url,`https://storage.googleapis.com/bundle-adapter-test/${archiveKey}?X-Goog-Signature=verified`);
  assert.equal(lastSignedOpts.opts.action,'read');
  assert.equal(lastSignedOpts.opts.version,'v4');
  assert.equal(lastSignedOpts.opts.promptSaveAs,'Vidmake-Hook-Video-Bundle.zip');
  assert.equal(lastSignedOpts.opts.responseType,'application/zip');

  archiveMeta.set(archiveKey,{
    generation:'123456',
    size:'356211456',
    metadata:{bundleHash:'0'.repeat(64),videoCount:String(manifest.items.length)},
  });
  await assert.rejects(()=>prepareHookBundleDownloadUrl(signal,{archiveKey}),/integrity metadata/);

  archiveMeta.set(archiveKey,{
    generation:'123456',
    size:'12',
    metadata:{bundleHash,videoCount:String(manifest.items.length)},
  });
  objects.set(archiveKey,{generation:123456n,bytes:Buffer.from('prebuilt-zip')});
  failSign=true;
  try{
    const fallback=await prepareHookBundleDownloadUrl(signal,{archiveKey});
    assert.ok(fallback && typeof fallback==='object');
    assert.equal(fallback.sizeBytes,12);
    const parts=[];
    for await(const chunk of fallback.open(signal))parts.push(chunk);
    assert.equal(Buffer.concat(parts).toString('utf8'),'prebuilt-zip');
  }finally{failSign=false}
});
test('prepareHookBundleClipDownloadUrl signs valid manifest clip with clean filename and returns null for unknown id',async()=>{
  const signal=new AbortController().signal;
  assert.equal(await prepareHookBundleClipDownloadUrl('hook-b2-unknown-99-0000000000',signal),null);
  const first=manifest.items[0];
  const result=await prepareHookBundleClipDownloadUrl(first.id,signal);
  assert.ok(result);
  assert.equal(result.filename,first.name.split('/').pop());
  assert.equal(lastSignedOpts.opts.promptSaveAs,result.filename);
  assert.equal(lastSignedOpts.opts.responseType,'video/mp4');

  failSign=true;
  try{
    const otherClip=manifest.items.find(it=>it.creatorId==='other');
    const fallback=await prepareHookBundleClipDownloadUrl(otherClip.id,signal);
    assert.ok(fallback);
    assert.equal(fallback.signedUrl,'');
    assert.equal(fallback.videoUrl,otherClip.videoUrl);
    assert.equal(fallback.filename,otherClip.name.split('/').pop());
  }finally{failSign=false}
});
