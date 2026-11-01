// Exercises the real content script/CSS in Chromium with simulated Chrome
// runtime messages and YouTube markup. This does not install a native extension.
const path = require('node:path');
const assert = require('node:assert/strict');
async function run(context) {
 const errors=[];
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://www.youtube.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body><ytd-browse page-subtype="home"><div id="primary">Feed</div></ytd-browse><ytd-watch-flexy><video id="player"></video><div id="secondary">Related</div></ytd-watch-flexy><ytd-comments>Comments</ytd-comments><ytd-reel-shelf-renderer>Shorts</ytd-reel-shelf-renderer><ytd-shorts>Shorts feed</ytd-shorts></body>'}));
 await page.goto('https://www.youtube.com/');
 await page.evaluate(()=>{
  const listeners=[];
  const store={learningPlan:{id:'path1',profile:{topic:'algebra'},stages:[{id:'basics',title:'Algebra basics',query:'algebra basics',videos:[{id:'abcdefghijk',title:'A useful lesson'}]}],completedIds:[]}};
  const publicState = () => ({success:true,focus:store.focus,learningPlan:store.learningPlan});
  window.intentMessages=[];
  window.intentPublish = patch => {
    Object.assign(store,patch);
    listeners.forEach(listener=>listener({type:'PUBLIC_STATE_CHANGED',...publicState()}));
  };
  window.chrome={runtime:{
   getURL:p=>'http://extension.test/'+p,
   onMessage:{addListener:f=>listeners.push(f)},
   sendMessage:async message=>{
    window.intentMessages.push(message);
    if(message.type==='GET_PUBLIC_STATE') return publicState();
    if(message.type==='SET_PUBLIC_FOCUS') {
     window.intentPublish({focus:{...store.focus,...message.focus}});
     return publicState();
    }
    if(message.type==='SET_LESSON_COMPLETED') {
     if(store.learningPlan?.id!==message.planId) return {success:false,error:'Path changed'};
     const completedIds=[...new Set([...store.learningPlan.completedIds,message.lessonId])];
     window.intentPublish({learningPlan:{...store.learningPlan,completedIds}});
     return publicState();
    }
    if(message.type==='OPEN_STUDIO') return {success:true};
    throw new Error('Unexpected message '+message.type);
   }
  }};
  window.intentStore=store;
 });
 await page.addStyleTag({path:path.join(__dirname, '..', 'content.css')});
 await page.addScriptTag({path:path.join(__dirname, '..', 'content.js')});
 await page.waitForSelector('#intent-learning-dock');
 assert.equal(await page.locator('ytd-browse #primary').isVisible(),false);
 assert.equal(await page.locator('#intent-home-guide').isVisible(),true);
 assert.equal(await page.locator('#secondary').isVisible(),false);
 assert.equal(await page.locator('video').isVisible(),true);
 assert.equal(await page.locator('ytd-comments').isVisible(),true);
 assert.equal(await page.locator('ytd-reel-shelf-renderer').isVisible(),false);
 assert.equal(await page.getByRole('link',{name:'Watch next'}).getAttribute('href'),'https://www.youtube.com/watch?v=abcdefghijk');
 await page.getByRole('button',{name:'Mark A useful lesson complete'}).click();
 await page.getByText('Learning path complete. Nicely done.').waitFor();
 assert.deepEqual(await page.evaluate(()=>window.intentStore.learningPlan.completedIds),['abcdefghijk']);
 await page.evaluate(()=>window.intentPublish({focus:{enabled:false}}));
 assert.equal(await page.locator('ytd-browse #primary').isVisible(),true);
 assert.equal(await page.locator('#intent-home-guide').isVisible(),false);
 assert.equal(await page.locator('#secondary').isVisible(),true);
 assert.equal(await page.locator('ytd-reel-shelf-renderer').isVisible(),true);
 await page.evaluate(async()=>{await window.intentPublish({focus:{enabled:true,hideComments:true}});history.pushState({},'','/results?search_query=algebra');document.dispatchEvent(new Event('yt-navigate-finish'));});
 assert.equal(await page.locator('#intent-home-guide').isVisible(),false);
 assert.equal(await page.locator('ytd-comments').isVisible(),false);
 await page.evaluate(()=>{history.pushState({},'','/');document.dispatchEvent(new Event('yt-navigate-finish'));});
 assert.equal(await page.locator('#intent-home-guide').isVisible(),true);
 await page.getByRole('button',{name:'Show the home feed'}).click();
 await page.waitForFunction(()=>!document.documentElement.classList.contains('intent-hide-home'));
 assert.equal(await page.evaluate(()=>window.intentStore.focus.hideHome),false);
 await page.evaluate(()=>{history.pushState({},'','/shorts/abcdefghijk');document.dispatchEvent(new Event('yt-navigate-finish'));});
 assert.equal(await page.locator('ytd-shorts').isVisible(),false);
 await page.getByText('A little space to focus.').waitFor();
 assert.equal(await page.locator('#intent-home-guide').isVisible(),true);
 await page.evaluate(()=>{history.pushState({},'','/watch?v=abcdefghijk');document.dispatchEvent(new Event('yt-navigate-finish'));});
 assert.equal(await page.locator('#intent-home-guide').isVisible(),false);
 assert.equal(await page.locator('video').isVisible(),true);
 await page.evaluate(()=>{history.pushState({},'','/shorts/abcdefghijk');document.dispatchEvent(new Event('yt-navigate-finish'));});
 await page.getByRole('button',{name:'Show Shorts',exact:true}).click();
 await page.waitForFunction(()=>!document.documentElement.classList.contains('intent-hide-shorts'));
 assert.equal(await page.locator('ytd-shorts').isVisible(),true);
 assert.equal(await page.locator('#intent-home-guide').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.intentStore.focus.hideShorts),false);
 await page.getByRole('link',{name:'Your learning studio'}).click();
 assert.deepEqual(await page.evaluate(()=>window.intentMessages.map(message=>message.type)),['GET_PUBLIC_STATE','SET_LESSON_COMPLETED','SET_PUBLIC_FOCUS','SET_PUBLIC_FOCUS','OPEN_STUDIO']);
 assert.equal(await page.evaluate(()=>Boolean(window.chrome.storage)),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: focus defaults, hide/show preferences, lesson progress, safe links, SPA navigation, restore home/Shorts feeds, watch player preserved, public-state messaging without storage access, extension-initiated studio navigation.');
 await page.close();
}
module.exports = { run };
if (require.main === module) {
 const { chromium } = require('playwright');
 (async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium', headless: true, args: ['--no-sandbox']});
  try { await run(await browser.newContext()); } finally { await browser.close(); }
 })().catch(error => { console.error(error); process.exitCode = 1; });
}
