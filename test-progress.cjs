const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const elements = new Map();
const context = vm.createContext({
  console, Date, setTimeout, clearTimeout,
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
assert.match(run('progressView()'), /No weight measurements/);
run("db={[today()]:{weight:'80'}}");
assert.match(run('progressView()'), /Add a second measurement/);
assert.doesNotMatch(run('progressView()'), /NaN|Infinity/);
run("db={[addDays(today(),-8)]:{weight:'100'},[addDays(today(),-6)]:{weight:'82'},[today()]:{weight:'80'},[addDays(today(),1)]:{weight:'70'},'2026-02-31':{weight:'90'},[addDays(today(),-1)]:{weight:'invalid'}}");
assert.equal(run('weightTrend(weightEntries(),today())'), 81);
assert.equal(run('weightEntries().length'), 3);
assert.match(run('progressView()'), /−20.0/);
assert.doesNotMatch(run('progressView()'), /NaN|Infinity/);
run("db={[today()]:{weight:'80,5'},[addDays(today(),-40)]:{weight:'90'}};progressRange=30");
assert.equal(run('weightEntries().at(-1).value'), 80.5);
assert.match(run('progressView()'), /Add a second measurement/);
run('progressRange=0');
assert.match(run('progressView()'), /−9.5/);
run("db={[addDays(today(),-100)]:{weight:'80'}};progressRange=0");
assert.doesNotMatch(run('progressView()'), /NaN|Infinity/);
console.log('PASS: empty history, single entry, calendar averages, invalid/future dates, comma decimals, date filters and old history.');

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
run(`db={};progressRange=30;progressExercise='Row';
 db[today()]={workout:{planName:'A',exercises:[{name:'Row',sets:[
 {weight:'60',reps:'8',done:true},{weight:'70',reps:'6',done:true},
 {weight:'100',reps:'12',done:false},{weight:'',reps:'10',done:true},
 {weight:'200',reps:'',done:true},{weight:'200',reps:'0',done:true}]}]}};
 db[addDays(today(),-40)]={workout:{planName:'B',exercises:[{name:'Row',sets:[{weight:'50',reps:'8',done:true}]}]}};`);
assert.equal(run("exerciseSessions('Row').length"), 2);
assert.equal(run("exerciseSessions('Row').at(-1).weight"), 70);
assert.equal(run("exerciseSessions('Row').at(-1).reps"), 24);
assert.match(run('progressView()'), /Heaviest completed set/); // No body weight required.
assert.match(run('exerciseProgressView()'), /1 sessions/);
assert.doesNotMatch(run('exerciseProgressView()'), /NaN|Infinity/);
run('progressRange=0');
assert.match(run('exerciseProgressView()'), /2 sessions/);
run("db[today()].workout.exercises[0].sets=[{weight:'0',reps:'5',done:true}]");
assert.equal(run("exerciseSessions('Row').at(-1).weight"), 0);
assert.doesNotMatch(run('exerciseProgressView()'), /NaN|Infinity/);
run("db[today()].workout.exercises[0].sets=[{weight:'',reps:'5',done:true}];progressRange=30");
assert.match(run('exerciseProgressView()'), /No weights recorded/);
console.log('PASS: day-only additions/removals, plan isolation, backup round-trip, future plan prefill, completed-set charts, date filters, zero/bodyweight handling.');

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
