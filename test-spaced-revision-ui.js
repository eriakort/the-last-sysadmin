const { testPageUrl } = require('./tools/test-static-server');
const path=require('path');
const {launchBrowser}=require('./tools/playwright-launch');
const URL = testPageUrl('index.html');
const DAY=24*60*60*1000;
(async()=>{
 const browser=await launchBrowser();const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const fail=m=>{throw new Error(m);};
 await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
    await page.goto(await URL,{waitUntil:'load'});await page.waitForTimeout(150);
 const seed=dueAt=>JSON.stringify({seeded:true,items:{bearings:{stage:0,dueAt,lapses:0,reviews:0}}});
 const openRevision=async()=>{const button=page.locator('#btnRevisionReview');if(!(await button.isVisible()))await page.locator('#menuProgress summary').click();await button.click();};
 // Boot can rewrite an empty deck before the seed is visible. Re-apply it after
 // load and wait for the toolbar, which is slow on a cold CI runner.
 const reloadSeeded=async dueAt=>{
  await page.evaluate(value=>localStorage.setItem('lsa-spaced-revision-v1',value),seed(dueAt));
  await page.reload({waitUntil:'load'});
  await page.evaluate(value=>localStorage.setItem('lsa-spaced-revision-v1',value),seed(dueAt));
  await page.locator('#btnRevisionReview').waitFor({state:'attached',timeout:15000});
 };
 await reloadSeeded(0);
 await page.locator('#menuProgress summary').click();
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
 await reloadSeeded(0);
 await openRevision();await page.click('[data-revision-choice="pwd"]');
 if(!(await page.locator('#revisionFeedback').innerText()).includes('Correct recall'))fail('correct recall was not acknowledged');
 schedule=await page.evaluate(()=>JSON.parse(localStorage.getItem('lsa-spaced-revision-v1')));
 if(schedule.items.bearings.stage!==1||schedule.items.bearings.reviews!==1||schedule.items.bearings.dueAt<Date.now()+2*DAY)fail('successful recall did not extend the review interval');
 await page.click('[data-revision-close]');
 await page.locator('#menuProgress summary').click();
 if(errors.length)fail('Browser errors: '+errors.join('; '));
 console.log('✓ Spaced recall schedules missed concepts sooner and extends intervals after correct recall');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
