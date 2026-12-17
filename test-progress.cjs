const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const elements = new Map();
const context = vm.createContext({
  console, Date, setTimeout, clearTimeout, crypto: require("node:crypto").webcrypto,
  localStorage: {getItem: () => null, setItem() {}},
  navigator: {},
  document: {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {classList: {toggle() {}}, innerHTML: '', scrollTop: 0});
      return elements.get(id);
    },
    addEventListener() {}
  }
});
const source = fs.readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(source, context);
const run = code => vm.runInContext(code, context);
assert.equal(run('keyboardOpen(true,812,404,812)'),true); // iOS pans the visual viewport.
assert.equal(run('keyboardOpen(true,404,404,812)'),true); // Some browsers resize both.
assert.equal(run('keyboardOpen(true,874,812,812)'),false); // 62pt status area only.
assert.equal(run('keyboardOpen(false,812,404,812)'),false);
assert.equal(run('keyboardOpen(true,812,812,812)'),false); // Hardware keyboard or Done.
assert.equal(run('fieldShift({top:400,bottom:444},122,498)'),0);
assert.equal(run('fieldShift({top:500,bottom:544},122,498)'),46);
assert.equal(run('fieldShift({top:100,bottom:144},122,498)'),-22);
console.log('PASS: keyboard detection, panned viewport, field visibility and hardware keyboard.');
// The iPhone Home Screen may clip a full-height CSS viewport at 812 of 874 points.
assert.equal(run('homeFrame(874,812,874,62).height'),812);
assert.equal(run('homeFrame(812,874,874,62).height'),812);
assert.equal(run('homeFrame(812,812,874,62).outside'),62);
assert.equal(run('homeFrame(874,874,874,62).outside'),0);
assert.equal(run('homeFrame(874,498,874,62).outside'),0);
assert.equal(run('homeFrame(812,undefined,874,62).height'),812);
console.log('PASS: full and clipped Home Screen viewports, keyboard and fallback.');
assert.match(run('progressView()'),/No weight measurements/);
assert.match(run('progressView()'),/No steps recorded/);
assert.equal(run('progressRange'),7);
run("db={[today()]:{weight:'80',steps:0}}");
assert.match(run('progressView()'),/Add a second measurement/);
assert.match(run('progressView()'),/class="bar zero"/);
assert.doesNotMatch(run('progressView()'),/NaN|Infinity/);
run(`db={[addDays(today(),-8)]:{weight:'100',steps:10000},[addDays(today(),-6)]:{weight:'82',steps:0},
  [addDays(today(),-3)]:{weight:'',steps:-10},[addDays(today(),-2)]:{weight:'?',steps:2.5},
  [today()]:{weight:'80,5',steps:'5000'},[addDays(today(),1)]:{weight:'70',steps:123},
  '2026-02-31':{weight:'10',steps:4000}}`);
assert.equal(run("measurements('weight').length"),3);
assert.equal(run("measurements('steps').length"),3);
const week=run('progressView()');
assert.equal((week.match(/class="bar-slot"/g)||[]).length,14);
assert.equal((week.match(/data-bar="steps"/g)||[]).length,2);
assert.match(week,/2,500/);
assert.match(week,/−1.5 kg/);
assert.match(week,/80.5 kg/);
assert.doesNotMatch(week,/NaN|Infinity/);
run('progressEnd=addDays(today(),-7)');
assert.match(run('progressView()'),/10,000 total/);
assert.doesNotMatch(run('progressView()'),/80.5 kg/);
run("progressEnd='';progressRange=30");
assert.match(run('progressView()'),/−19.5 kg/);
for(const period of [90,180,0]){
  run("progressRange="+period+";db[addDays(today(),-720)]={weight:78,steps:345}");
  const chart=run("progressView()");
  assert.match(chart,/daily avg/);
  assert.doesNotMatch(chart,/NaN|Infinity/);
  assert.ok((chart.match(/class="bar-slot"/g)||[]).length<=60);
}
assert.equal(run("groupReadings(measurements('steps'),addDays(today(),-90),today()).at(-1).value"),2500);
console.log('PASS: steps and weight bars, missing and zero readings, calendar periods and daily averages.');

// Day-level edits must never mutate plans or other days, including future prefill.
run(`plans=[{id:'a',name:'Plan A',exercises:['Squat','Bench']}];
 db={};cur=today();
 db[cur]={workout:workoutFromPlan(plans[0],cur)};
 db[addDays(cur,-1)]={workout:workoutFromPlan(plans[0],addDays(cur,-1))};
 globalThis.originalPlans=JSON.stringify(plans);
 globalThis.otherDay=JSON.stringify(db[addDays(cur,-1)]);`);
assert.equal(run('removeDayExercise(cur,0)'), true);
assert.equal(run("addDayExercise(cur,'  Row  ')"), true);
assert.equal(run("db[cur].workout.exercises.map(x=>x.name).join(',')"), 'Bench,Row');
assert.equal(run('JSON.stringify(plans)===originalPlans'), true);
assert.equal(run('JSON.stringify(db[addDays(cur,-1)])===otherDay'), true);
assert.equal(run("workoutFromPlan(plans[0],addDays(cur,1)).exercises.map(x=>x.name).join(',')"), 'Squat,Bench');
assert.equal(run("addDayExercise(cur,'   ')"), false);
assert.equal(run('removeDayExercise(cur,-1)'), false);
assert.equal(run("cleanWorkout(JSON.parse(JSON.stringify(db[cur].workout))).exercises[1].name"), 'Row');
assert.match(run('workoutView(db[cur])'), /day-exercise-form/);
run(`db={};progressRange=30;
 db[today()]={workout:{planName:'A',exercises:[{name:'Row',sets:[
 {weight:'60',reps:'8',done:true},{weight:'70',reps:'6',done:true},
 {weight:'100',reps:'12',done:false},{weight:'',reps:'10',done:true},
 {weight:'200',reps:'',done:true},{weight:'200',reps:'0',done:true}]}]}};
 db[addDays(today(),-40)]={workout:{planName:'B',exercises:[{name:'Row',sets:[{weight:'50',reps:'8',done:true}]}]}};`);
assert.equal(run('recentWorkouts(addDays(today(),1)).length'),2);
assert.match(run("previousExerciseView('Row',addDays(today(),1))"),/70 kg × 6 reps/);
assert.doesNotMatch(run("previousExerciseView('Row',addDays(today(),1))"),/100 kg/);
assert.doesNotMatch(run('progressView()'),/Exercise progress|Heaviest completed set|progress-exercise|Row/);
console.log('PASS: day-only changes, plan isolation, backup, prefill and completed sets without exercise charts.');

run("db={[today()]:{weight:'80',notes:'keep',done:1,workout:{planName:'A',exercises:[]}}}");
assert.equal(run("importSteps('FITSTEPS|'+today()+'|1234')"), run('today()'));
assert.equal(run('db[today()].steps'), '1234');
assert.equal(run('db[today()].weight'), '80');
assert.equal(run('db[today()].done'), 1);
assert.equal(run("importSteps('FITSTEPS|'+today()+'|1500');db[today()].steps"), '1500');
assert.equal(run("importSteps('FITSTEPS|'+today()+'|0');db[today()].steps"), '0');
for(const payload of ['FITSTEPS|2026-02-31|1','FITSTEPS|2099-01-01|1','FITSTEPS|2026-01-01|-1','FITSTEPS|2026-01-01|1.5','FITSTEPS|2026-01-01|1,000','FITSTEPS|2026-01-01|9007199254740992','anything']) {
  assert.throws(()=>run('parseStepsImport('+JSON.stringify(payload)+')'));
}
run('globalThis.beforeFailedSave=JSON.stringify(db)');
context.localStorage.setItem=()=>{throw new Error('Storage full')};
assert.throws(()=>run("importSteps('FITSTEPS|'+today()+'|999')"));
assert.equal(run('JSON.stringify(db)'), run('beforeFailedSave'));
context.localStorage.setItem=()=>{};
run(`db={};
 for(let i=1;i<=7;i++)db[addDays(today(),-i)]={workout:{planName:'A',exercises:[{name:'Row',sets:[{weight:String(70-i),reps:'8',done:true},{weight:'999',reps:'100',done:false}]}]}};
 db[today()]={sh:'8',sm:'10',ss:'90'};
 db[addDays(today(),1)]={workout:db[addDays(today(),-1)].workout};`);
assert.equal(run('recentWorkouts().length'),5);
assert.equal(run('recentWorkouts()[0].date'),run('addDays(today(),-1)'));
assert.match(run("previousExerciseView('Row',today())"), /69 kg × 8 reps/);
assert.doesNotMatch(run('recentWorkoutsView()'), /999 kg/);
assert.match(run('recentWorkoutsView()'), /Open this day/);
assert.doesNotMatch(run('dayView()'), /Sleep|i-sh|i-sm|i-ss|card big/);
assert.doesNotMatch(run('report(today())'), /SLEEP/);
assert.match(run('stepsImportView()'), /Fitness Steps/);
console.log('PASS: validated step import, idempotent totals, zero steps, storage failure, existing data preservation, recent completed sets and sleep-free UI/report.');

// Replacements retain the planned slot, but each actual exercise has separate results.
run(`db={};plans=[{id:'bench-plan',name:'Push',exercises:['Dumbbell bench','Row']}];
 globalThis.planBefore=JSON.stringify(plans);
 globalThis.firstDay=addDays(today(),-35);
 db[firstDay]={workout:workoutFromPlan(plans[0],firstDay)};
 db[firstDay].workout.exercises[0].sets=[{weight:'22',reps:'10',done:true}];`);
assert.equal(run("switchDayExercise(firstDay,0,'Barbell bench')"),true);
assert.equal(run('db[firstDay].workout.exercises[0].sets[0].weight'),'');
run("db[firstDay].workout.exercises[0].sets=[{weight:'60',reps:'8',done:true}]");
assert.equal(run("switchDayExercise(firstDay,0,'Dumbbell bench');db[firstDay].workout.exercises[0].sets[0].weight"),'22');
assert.equal(run("switchDayExercise(firstDay,0,'Barbell bench');db[firstDay].workout.exercises[0].sets[0].weight"),'60');
assert.equal(run('JSON.stringify(plans)'),run('planBefore'));
run('db=clean(JSON.parse(backupJson()).days);cur=today();db[cur]={workout:workoutFromPlan(plans[0],cur)}');
assert.equal(run('db[cur].workout.exercises[0].name'),'Dumbbell bench');
assert.equal(run('exerciseAlternatives(db[cur].workout,0,cur)[0].name'),'Barbell bench');
assert.match(run('exerciseChoiceView(db[cur].workout,0,cur)'),/60 kg × 8 reps/);
assert.match(run('exerciseChoiceView(db[cur].workout,0,cur)'),/Used instead on/);
assert.equal(run("switchDayExercise(cur,0,'Barbell bench');db[cur].workout.exercises[0].sets[0].weight"),'60');
assert.equal(run('db[cur].workout.exercises[0].sets[0].done'),false);
assert.equal(run("lastExerciseResult('Dumbbell bench',addDays(cur,1))"),null); // Inactive drafts don't count.
assert.equal(run("lastExerciseResult('Barbell bench',addDays(cur,1)).sets[0].weight"),'60');
assert.equal(run("switchDayExercise(cur,0,'   ')"),false);
assert.equal(run("switchDayExercise(cur,50,'Invalid')"),false);
run("db[cur].workout.exercises[0].sets[0]={weight:'65',reps:'6',done:true}");
assert.equal(run("lastExerciseResult('Barbell bench',addDays(cur,1)).sets[0].weight"),'65');
assert.equal(run('cleanWorkout(db[firstDay].workout).exercises[0].originalName'),'Dumbbell bench');
assert.equal(run('cleanWorkout(db[firstDay].workout).exercises[0].variantDrafts[0].name'),'Dumbbell bench');
run(`globalThis.dupPlan={id:'dup',name:'Duplicate slots',exercises:['Press','Press']};
 db={};db[firstDay]={workout:workoutFromPlan(dupPlan,firstDay)};
 switchDayExercise(firstDay,1,'Machine press');db[firstDay].workout.exercises[1].sets=[{weight:'40',reps:'12',done:true}];
 db[cur]={workout:workoutFromPlan(dupPlan,cur)};`);
assert.equal(run('exerciseAlternatives(db[cur].workout,0,cur).length'),0);
assert.equal(run('exerciseAlternatives(db[cur].workout,1,cur)[0].name'),'Machine press');
run("db[cur].workout.planId='other'");
assert.equal(run('exerciseAlternatives(db[cur].workout,1,cur).length'),0);
console.log('PASS: persistent slot alternatives, separate exercise history after a month, default plan selection, draft restoration, backup metadata and duplicate-slot isolation.');

run(`db={};cur=today();plans=[{id:'order',name:'Order test',exercises:['First','Second','Third']}];db[cur]={workout:workoutFromPlan(plans[0],cur)};
 db[cur].workout.exercises[1].sets=[{weight:'50',reps:'8',done:true}];
 switchDayExercise(cur,0,'Replacement');`);
assert.equal(run("db[cur].workout.exercises.map(x=>x.name).join(',')"),'Replacement,Second,Third');
assert.equal(run('db[cur].workout.exercises[1].sets[0].weight'),'50');
const orderedHtml=run('workoutView(db[cur])');
assert.ok(orderedHtml.indexOf('1. Replacement')<orderedHtml.indexOf('2. Second'));
assert.ok(orderedHtml.indexOf('2. Second')<orderedHtml.indexOf('3. Third'));
assert.ok(orderedHtml.indexOf('Replace exercise 1 in this position')<orderedHtml.indexOf('Previous alternatives'));
assert.equal((orderedHtml.match(/replace-exercise-form/g)||[]).length,3);
assert.match(orderedHtml,/Add extra exercise at the end/);
console.log('PASS: replacing first exercise preserves position, workout length, neighboring sets and numbered rendering.');


// New diary entries add to manual values. Historical snapshots stand on their own.
const storage = new Map();
Object.assign(context.localStorage, {
  getItem:k=>storage.get(k)??null,
  setItem:(k,v)=>storage.set(k,v),
  removeItem:k=>storage.delete(k)
});
context.confirm=()=>true;
context.setTimeout=()=>0;
context.clearTimeout=()=>{};
for(const el of elements.values())Object.assign(el.classList,{add(){},remove(){}});
context.document.getElementById('toast').classList={add(){},remove(){}};
run("cur=today();db={[cur]:{kcal:'100',p:'5',act:'8',rest:'9',sh:'7'}};plans=[];recipes=[]");
assert.doesNotMatch(run('dayView()'),/Active calories|Resting calories|Sleep/);
assert.doesNotMatch(run('dayView()'),/data-a="open-steps"|Apple Health steps/);
assert.match(run('backupView()'),/data-a="open-steps">Import steps manually/);
assert.match(run('dayView()'),/id="i-weight"[\s\S]*id="i-steps"/);
assert.doesNotMatch(run('report(cur)'),/burned|SLEEP/);
run("commitRecipes([cleanRecipe({name:'<Pancakes>',yield:'4',ingredients:[{name:'Batter',grams:300,kcal:200,p:10},{name:'Jam',grams:100,kcal:200,p:0}]})]);logMeal(recipes[0],'1,5')");
assert.equal(run('dailyNutrition(db[cur]).kcal'),400);
assert.equal(run('dailyNutrition(db[cur]).p'),16.3);
assert.equal(run('dailyNutrition(db[cur]).f'),undefined);
assert.match(run('listView()'),/400 kcal/);
assert.match(run('dayView()'),/&lt;Pancakes&gt;/);
assert.match(run('report(cur)'),/Calories consumed: 400/);
// Exercise the actual screen transition before mocking any input elements.
const openQuickAdd = () => run("showFood('quick');$('app').innerHTML");
const blankMeal = openQuickAdd();
assert.match(blankMeal, /id="quick-form"/);
assert.doesNotMatch(blankMeal, /data-a="estimate-meal"/);
for (const key of ['kcal','p','c','f']) {
  assert.match(blankMeal, new RegExp('name="'+key+'"[^>]*value=""'));
}
const editMeal = run("showFood('meal',0);$('app').innerHTML");
assert.match(editMeal, /name="kcal"[^>]*value="800"/);
assert.match(editMeal, /name="amount"[^>]*value="1.5"/);
assert.match(editMeal, /Save changes/);
assert.doesNotMatch(editMeal, /data-a="estimate-meal"/);
run("tab='day';render()");
run("recipes[0].yield=8;commitRecipes(recipes);save()");
assert.equal(run('dailyNutrition(db[cur]).kcal'),400);
assert.equal(run("cleanRecipe({name:'Test',yield:2,kcal:'30,5'}).kcal"),30.5);
for(const value of ['0','-1','abc','Infinity','1e20'])assert.throws(()=>run('logMeal(recipes[0],'+JSON.stringify(value)+')'));
run("globalThis.foodCopy=backupJson();db={};recipes=[];restore(foodCopy)");
assert.equal(run('dailyNutrition(db[cur]).kcal'),400);
assert.equal(run('recipes[0].ingredients.length'),2);
assert.equal(run('db[cur].act'),'8');
assert.equal(run('db[cur].sh'),'7');
run("restore(JSON.stringify({app:'fitness-tracker',version:4,days:{[cur]:{kcal:'70'}}}))");
assert.equal(run('recipes.length'),1);
assert.equal(run('dailyNutrition(db[cur]).kcal'),70);
run("restore(foodCopy);commitMeals([])");
assert.equal(run('dailyNutrition(db[cur]).kcal'),100);
assert.throws(()=>run("parseStepFile('FITSTEPS|'+cur+'|10\\nbad')"));
run("saveStepBatch(parseStepFile('FITSTEPS|'+cur+'|10\\nFITSTEPS|'+cur+'|14'))");
assert.equal(run('db[cur].steps'),'14');
assert.equal(run('mergeSteps([{date:cur,steps:99}]).skipped'),1);
assert.equal(run('db[cur].steps'),'14');
assert.equal(run('db[cur].kcal'),'100');
console.log('PASS: nutrition, servings, snapshots, legacy backups, hidden fields, batch imports and manual step priority.');

(async()=>{
  const worker=(await import('./worker.mjs')).default;
  const keys=new Map();
  const env={
    APP_TOKEN:'a'.repeat(64),STEPS_TOKEN:'b'.repeat(64),APP_ORIGIN:'https://test.example',
    STEPS:{put:async(k,v,opts)=>keys.set(k,{name:k,...opts}),list:async()=>({keys:[...keys.values()]})},
    AI:{run:async(model,input)=>{
      assert.equal(input.messages[1].content,'2 naleśniki z dżemem');
      return {response:{food:true,title:'Naleśniki',assumption:'2 sztuki',ingredients:[
        {name:'Naleśnik',grams:200,assumed:false,kcal:180,p:5,c:27,f:6},
        {name:'Dżem',grams:30,assumed:true,kcal:200,p:0,c:50,f:0}
      ]}};
    }}
  };
  const url='https://fitness.test.workers.dev';
  const post=(route,body,token=env.STEPS_TOKEN)=>worker.fetch(new Request(url+route,{method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  const date=run('addDays(cur,-1)');
  assert.equal((await post('/steps',{date,steps:14},env.APP_TOKEN)).status,401);
  assert.equal((await post('/steps',{date,steps:-10})).status,400);
  assert.equal((await post('/steps',{date,steps:1234})).status,200);
  assert.equal((await post('/estimate',{description:'bad'})).status,401);
  assert.equal((await worker.fetch(new Request(url+'/steps',{headers:{Origin:'https://other.example'}}),env)).status,403);
  context.AbortController=AbortController;
  context.fetch=async(path,opts)=>{
    const req=new Request(path,{...opts,headers:{...opts.headers,Origin:env.APP_ORIGIN}});
    if(path.endsWith('/estimate'))assert.deepEqual(JSON.parse(await req.clone().text()),{description:'2 naleśniki z dżemem'});
    return worker.fetch(req,env);
  };
  context.cfg={url,token:env.APP_TOKEN};
  await run('pullSteps(cfg)');
  assert.equal(run('db[addDays(cur,-1)].steps'),'1234');
  await post('/steps',{date,steps:1400});
  await run('pullSteps()');
  assert.equal(run('db[addDays(cur,-1)].steps'),'1400');
  assert.equal(keys.size,1);
  assert.ok(!run('backupJson()').includes(env.APP_TOKEN));
  assert.match(openQuickAdd(), /data-a="estimate-meal"/);
  const fields={kcal:{value:''},p:{value:''},c:{value:''},f:{value:''}};
  const el=context.document.getElementById;
  Object.assign(el('quick-form'),{isConnected:true,elements:{namedItem:k=>fields[k]},dataset:{}});
  el('food-name').value='2 naleśniki z dżemem';
  fields.amount={value:2,parentElement:{}};
  const submit={};
  el('quick-form').querySelector=()=>submit;
  el('ai-parts').children=[0,1].map(part=>({dataset:{part},querySelector:()=>({})}));
  await run('estimateMeal({})');
  assert.match(el('ai-parts').innerHTML,/Naleśnik/);
  assert.equal(fields.amount.value,'1');
  assert.equal(fields.amount.parentElement.hidden,true);
  assert.equal(submit.disabled,false);
  assert.equal(fields.kcal.value,420);
  assert.equal(run('dailyNutrition(db[cur]).kcal'),100);
  assert.equal(el('quick-form').dataset.estimated,'yes');
  run("const testedForm=$('quick-form');testedForm.parts[1].grams='15,5';refreshParts(testedForm)");
  assert.equal(fields.kcal.value,391);
  assert.equal(fields.c.value,61.8);
  assert.equal(run("testedForm.parts[1].grams='';refreshParts(testedForm)"),false);
  assert.equal(submit.disabled,true);
  assert.equal(run("macroCheck({p:10,c:20,f:5,kcal:400}).energy"),165);
  assert.equal(run("macroCheck({p:10,c:20,f:5,kcal:400}).differs"),true);
  assert.equal(run("macroCheck({p:10,f:5,kcal:400})"),null);
  run("rememberPortions([{name:'Dżem',grams:23}]);recipes=[cleanRecipe({name:'Dżem',product:true,kcal:190,p:1,c:45})];globalThis.testPart={name:'dżem',grams:50,assumed:true,kcal:250,p:1,c:60,f:1}");
  assert.equal(run("estimateRow(testPart,'dżem',false).grams"),23);
  assert.equal(run("estimateRow(testPart,'dżem',true).grams"),50);
  assert.equal(run("estimateRow(testPart,'50 g dżemu',false).grams"),50);
  assert.equal(run("estimateRow({...testPart,assumed:false},'dwie łyżki',false).grams"),50);
  assert.equal(run("estimateRow(testPart,'dżem',false).kcal"),190);
  assert.equal(run("estimateRow(testPart,'dżem',false).f"),undefined);
  assert.equal(run("libraryPortion('Dżem 0,1 kg').grams"),100);
  assert.equal(run("libraryPortion('27 g Dżem').grams"),27);
  assert.equal(run("JSON.parse(backupJson()).portions[0].grams"),23);
  assert.equal(run("dailyNutrition(db[cur]).kcal"),100);
  console.log('PASS: authenticated Worker, steps on resume, secret exclusion, AI preview without auto-save (mock AI and KV).');
})().catch(err=>{console.error(err);process.exitCode=1});
