const path=require('path');
const {launchBrowser}=require('./tools/playwright-launch');
const URL='file://'+path.join(process.cwd(),'index.html');
const DAY=24*60*60*1000;
(async()=>{
 const browser=await launchBrowser();const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const fail=m=>{throw new Error(m);};
 await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await page.goto(URL,{waitUntil:'load'});await page.waitForTimeout(150);
 const seed=dueAt=>JSON.stringify({seeded:true,items:{bearings:{stage:0,dueAt,lapses:0,reviews:0}}});
 await page.evaluate(value=>localStorage.setItem('lsa-spaced-revision-v1',value),seed(0));
 const openRevision=async()=>{const button=page.locator('#btnRevisionReview');if(!(await button.isVisible()))await page.locator('#menuProgress summary').click();await button.click();};
 await page.reload({waitUntil:'load'});
 // The app renders the toolbar after restoring local progress. Wait for the
 // derived due count instead of assuming a fixed startup delay.
 await page.waitForFunction(() => {
  const button=document.querySelector('#btnRevisionReview');
  const stored=JSON.parse(localStorage.getItem('lsa-spaced-revision-v1')||'{}');
  return document.readyState==='complete' && stored.items?.bearings?.dueAt===0 &&
   button && button.textContent.includes('1 due');
 }, null, {timeout:5000});
 await page.locator('#menuProgress summary').click();
 if(!(await page.locator('#btnRevisionReview').innerText()).includes('1 due'))fail('due review count was not shown in the toolbar');
 await openRevision();
 if(!(await page.locator('#revisionReviewDialog [role="dialog"]').isVisible()))fail('recall review dialog did not open');
 if(!(await page.locator('#revisionReviewDialog').innerText()).includes('Which command prints the absolute path'))fail('scheduled learning question was not rendered');
 await page.click('[data-revision-choice="whoami"]');
 if(!(await page.locator('#revisionFeedback').innerText()).includes('Not quite'))fail('incorrect recall did not provide corrective feedback');
 let schedule=await page.evaluate(()=>JSON.parse(localStorage.getItem('lsa-spaced-revision-v1')));
 if(schedule.items.bearings.stage!==0||schedule.items.bearings.lapses!==1||schedule.items.bearings.dueAt<Date.now()+DAY-5000)fail('missed recall was not rescheduled for one day later');
 await page.click('[data-revision-next]');
 if(!(await page.locator('#revisionContent').innerText()).includes('No reviews due right now'))fail('completed due queue did not show the next scheduled review');
 await page.click('[data-revision-close]');
 await page.evaluate(value=>localStorage.setItem('lsa-spaced-revision-v1',value),seed(0));
 await page.reload({waitUntil:'load'});
 await page.waitForFunction(() => {
  const button=document.querySelector('#btnRevisionReview');
  const stored=JSON.parse(localStorage.getItem('lsa-spaced-revision-v1')||'{}');
  return document.readyState==='complete' && stored.items?.bearings?.dueAt===0 &&
   button && button.textContent.includes('1 due');
 }, null, {timeout:5000});
 await openRevision();await page.click('[data-revision-choice="pwd"]');
 if(!(await page.locator('#revisionFeedback').innerText()).includes('Correct recall'))fail('correct recall was not acknowledged');
 schedule=await page.evaluate(()=>JSON.parse(localStorage.getItem('lsa-spaced-revision-v1')));
 if(schedule.items.bearings.stage!==1||schedule.items.bearings.reviews!==1||schedule.items.bearings.dueAt<Date.now()+2*DAY)fail('successful recall did not extend the review interval');
 await page.click('[data-revision-close]');
 await page.locator('#menuProgress summary').click();
 if((await page.locator('#btnRevisionReview').innerText()).includes('due'))fail('review badge did not clear after a successful recall');
 if(errors.length)fail('Browser errors: '+errors.join('; '));
 console.log('✓ Spaced recall schedules missed concepts sooner and extends intervals after correct recall');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
