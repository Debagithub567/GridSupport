// Read-only browser check. Set CHROME_BIN and SHARING_TEST_URL to run.
import assert from 'node:assert/strict';
import {Keypair} from '@solana/web3.js';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const {CHROME_BIN:binary,SHARING_TEST_URL:url}=process.env;
if(!binary||!url)throw new Error('Set CHROME_BIN and SHARING_TEST_URL to an existing public expense.');
const dir=await mkdtemp(path.join(tmpdir(),'gridsupport-share-'));
const child=spawn(binary,['--headless=new','--no-sandbox','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${dir}`,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
 let active;for(let i=0;i<80;i++){try{active=await readFile(path.join(dir,'DevToolsActivePort'),'utf8');break}catch{await delay(100)}}
 if(!active)throw new Error('Chromium did not start');const [port,endpoint]=active.trim().split('\n');
 ws=new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let id=0;const pending=new Map(),methods=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.j(new Error(JSON.stringify(m.error))):p.r(m.result)}}
 if(m.method==='Network.loadingFailed')console.error('Browser network failure:',JSON.stringify(m.params));
 if(m.method==='Network.requestWillBeSent'){try{const b=JSON.parse(m.params.request.postData||'null');for(const c of Array.isArray(b)?b:[b])if(c?.method)methods.push(c.method)}catch{}}});
 const send=(method,params={},sessionId)=>new Promise((r,j)=>{const n=++id;const timer=setTimeout(()=>{pending.delete(n);j(new Error('CDP timeout '+method))},15000);pending.set(n,{r,j,timer});ws.send(JSON.stringify({id:n,method,params,sessionId}))});
 const page=async()=>{const {browserContextId}=await send('Target.createBrowserContext');const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});await send('Page.enable',{},sessionId);await send('Network.enable',{},sessionId);
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},sessionId);if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result?.value};
 const wait=async expression=>{for(let i=0;i<120;i++){if(await evaluate(expression))return;if(expression.includes('Shared expense details')&&await evaluate("!!document.querySelector('[role=alert]')"))throw new Error(await evaluate('document.body.innerText'));await delay(250)}throw new Error('Timeout '+expression+'\n'+await evaluate('document.body.innerText'))};
 return{sessionId,browserContextId,evaluate,wait,goto:async link=>{const old=await evaluate('performance.timeOrigin');await send('Page.navigate',{url:link},sessionId);await wait(`performance.timeOrigin!==${old} && document.readyState==='complete'`)}}};
 const ready="!!document.querySelector('[aria-label=\"Shared expense details\"]')";
 const shareURL="document.querySelector('[aria-label=\"Expense share URL\"]').value";
 const progress="document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')";
 const first=await page();await first.goto(url);await first.wait(ready);
 const identity={url:await first.evaluate(shareURL),progress:await first.evaluate(progress)};
 assert.match(await first.evaluate('document.body.innerText'),/Custom description unavailable/);
 const origin=await first.evaluate('performance.timeOrigin');await send('Page.reload',{ignoreCache:true},first.sessionId);await first.wait(`performance.timeOrigin!==${origin} && document.readyState==='complete'`);await first.wait(ready);assert.equal(await first.evaluate(shareURL),identity.url);
 const second=await page();await second.goto(identity.url);await second.wait(ready);
 assert.equal(await second.evaluate(progress),identity.progress);const storage=await second.evaluate('Object.keys(localStorage)');assert.ok(storage.every(key=>key==='walletName'),JSON.stringify(storage));assert.ok([null,'null'].includes(await second.evaluate("localStorage.getItem('walletName')")),'no wallet is selected');
 assert.match(await second.evaluate('document.body.innerText'),/Expense #3/);
 const whatsapp=new URL(await second.evaluate("document.querySelector('.expense-share-actions a').href"));assert.equal(whatsapp.origin,'https://wa.me');assert.ok(whatsapp.searchParams.get('text').includes(identity.url));
 await send('Browser.grantPermissions',{browserContextId:second.browserContextId,origin:new URL(url).origin,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
 await second.evaluate("document.querySelector('.expense-share-actions button').click()");await second.wait("document.querySelector('.expense-sharing [role=status]').textContent==='Link copied.'");assert.equal(await second.evaluate('navigator.clipboard.readText()'),identity.url);
 await second.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__shared=data}});document.querySelectorAll('.expense-share-actions button')[1].click()");await second.wait("document.querySelector('.expense-sharing [role=status]').textContent==='Shared.'");assert.equal(await second.evaluate('window.__shared.url'),identity.url);
 await second.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined});document.querySelectorAll('.expense-share-actions button')[1].click()");await second.wait("document.querySelector('.expense-sharing [role=status]').textContent==='Link copied.'");
 await second.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('Denied')}}});document.execCommand=()=>false;document.querySelector('.expense-share-actions button').click()");await second.wait("document.querySelector('.expense-sharing [role=status]').textContent.includes('Select and copy')");assert.equal(await second.evaluate("document.activeElement.getAttribute('aria-label')"),'Expense share URL');
 await second.evaluate("document.querySelector('.shared-expense-page>button').click()");await second.wait("!document.querySelector('.shared-expense-page>button').disabled");
 const legacy=new URL(identity.url);const expense=legacy.pathname.split('/').at(-1);legacy.pathname='/fan';legacy.searchParams.set('expense',expense);await second.goto(legacy.href);await second.wait(ready);assert.equal(await second.evaluate(shareURL),identity.url);
 const bad=new URL(identity.url);bad.pathname='/expense/not-a-public-key';await second.goto(bad.href);await second.wait("!!document.querySelector('[role=alert]')");assert.match(await second.evaluate('document.body.innerText'),/invalid rider or expense/);
 bad.pathname='/expense/'+Keypair.generate().publicKey.toBase58();await second.goto(bad.href);await second.wait("!!document.querySelector('[role=alert]')");assert.match(await second.evaluate('document.body.innerText'),/does not exist/);
 assert.ok(methods.every(m=>['getAccountInfo','getMultipleAccounts'].includes(m)),JSON.stringify([...new Set(methods)]));
 const metrics=await send('Page.getLayoutMetrics',{},first.sessionId);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:metrics.cssContentSize.width,height:metrics.cssContentSize.height,scale:1}},first.sessionId);const screenshot=path.join(tmpdir(),'gridsupport-expense-sharing.png');await writeFile(screenshot,Buffer.from(shot.data,'base64'));
 console.log(JSON.stringify({passed:true,...identity,checks:['direct load and reload','independent browser contexts without wallet/storage','real clipboard','WhatsApp compose URL','native share payload and copy/manual fallbacks','legacy links','invalid and missing expenses','only original read-only account RPCs'],screenshot},null,2));
}finally{ws?.close();child.kill('SIGTERM');await new Promise(r=>{if(child.exitCode!==null)r();else{child.once('exit',r);setTimeout(r,2000)}});await rm(dir,{recursive:true,force:true})}
