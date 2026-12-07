const { test } = require("node:test"),
  assert = require("node:assert/strict");
const B = require("../app/src/main/assets/positions/config.js"),
  C = require("../app/src/main/assets/rechenketten.js");
let seed = 226;
const rng = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
function base(mode = "plus") {
  return B.fromLegacy(mode, { maxWert: "100", mulProfile: "table" }, "3");
}
function fixed(c, ns) {
  c.numbers = ns.map((v, i) => ({
    ...B.numberSlot("n" + i),
    kind: "fixed",
    value: v,
    allowZero: v === 0,
  }));
  c.operators = ns
    .slice(1)
    .map((_, i) => ({ id: "o" + i, allowed: ["plus"], query: false }));
  return c;
}
function check(t, c) {
  assert.equal(C.evaluate(t.numbers, t.ops, c.intermediateMax).res, t.rhs);
  assert(t.rhs <= c.max);
  assert.equal(t.parts.filter((p) => p.text === "□").length, 1);
  assert(t.numbers.every((n, i) => B.domain(c.numbers[i], c).includes(n)));
  assert(t.ops.every((op, i) => c.operators[i].allowed.includes(op)));
  const filled = t.expression
    .replace("□", t.fmt === "operator" ? t.correctOp : t.res)
    .replaceAll("×", "*")
    .replaceAll("÷", "/")
    .replaceAll("−", "-");
  const [left, right] = filled.split("=");
  assert.equal(Function("return " + left)(), Function("return " + right)());
}
test("All primary arithmetic families, rows, inverse tasks and random ranges", () => {
  for (const mode of [
    "plus",
    "minus",
    "mix",
    "mal",
    "geteilt",
    "mixMD",
    "mixALL",
  ]) {
    const c = base(mode);
    assert.deepEqual(B.validate(c), []);
    const seen = new Set();
    for (let i = 0; i < 50; i++) {
      const t = B.generate(c, { rng });
      check(t, c);
      seen.add(t.expression);
    }
    assert(seen.size > 5, mode);
  }
});
test("Selected multiplication rows remain visible for missing factor or dividend", () => {
  for (const op of ["mal", "geteilt"]) {
    const c = base(op);
    c.rows = [7];
    c.resultQuery = false;
    c.numbers[op === "mal" ? 1 : 0].query = true;
    for (let i = 0; i < 25; i++) {
      const t = B.generate(c, { rng });
      check(t, c);
      assert(t.expression.includes("7"));
      assert(t.numbers.includes(7));
    }
  }
});
test("Squares only, mixed squares and inverse division respect selected rows", () => {
  for (const op of ["mal", "geteilt", "mixMD"]) {
    const c = base(op);
    c.rows = [7, 8];
    c.square = "only";
    for (let i = 0; i < 20; i++) {
      const t = B.generate(c, { rng });
      check(t, c);
      assert(
        op === "mal"
          ? t.numbers[0] === t.numbers[1]
          : t.ops[0] === "mal"
            ? t.numbers[0] === t.numbers[1]
            : t.numbers[0] === t.numbers[1] ** 2,
      );
      assert([7, 8].includes(t.numbers[1]));
    }
  }
  const c = base("mal");
  c.square = "mix";
  const ts = Array.from({ length: 80 }, () => B.generate(c, { rng }));
  assert(ts.some((t) => t.numbers[0] === t.numbers[1]));
  assert(ts.some((t) => t.numbers[0] !== t.numbers[1]));
});
test("Fixed numbers and separate explicit random domains", () => {
  const c = fixed(base(), [25, 7]);
  for (let i = 0; i < 10; i++) {
    const t = B.generate(c, { rng });
    assert.equal(t.expression, "25 + 7 = □");
    check(t, c);
  }
  c.numbers[1] = { ...B.numberSlot("n1", 1, 9), allowZero: false };
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const t = B.generate(c, { rng });
    assert.equal(t.numbers[0], 25);
    assert(t.numbers[1] >= 1 && t.numbers[1] <= 9);
    seen.add(t.numbers[1]);
  }
  assert.equal(seen.size, 9);
});
test("Each allowed number/operator/result gap is uniquely solvable", () => {
  for (const position of ["result", "n:0", "n:1", "o:0"]) {
    const c = fixed(base(), [25, 7]);
    c.resultQuery = position === "result";
    c.numbers.forEach((n, i) => (n.query = position === "n:" + i));
    c.operators[0].query = position === "o:0";
    const t = B.generate(c, { rng });
    assert.equal(t.gap, position);
    check(t, c);
  }
  const c = base();
  c.numbers.forEach((n) => (n.query = true));
  const gaps = new Set();
  for (let i = 0; i < 80; i++) gaps.add(B.generate(c, { rng }).gap);
  assert.equal(gaps.size, 3);
});
test("Carry and borrow enforce every applicable step, including higher places", () => {
  for (const [numbers, op, carry] of [
    [[47, 28], "plus", "with"],
    [[99, 1], "plus", "with"],
    [[100, 1], "minus", "with"],
    [[44, 22], "minus", "without"],
    [[25, 13], "plus", "without"],
  ]) {
    const c = fixed(base(), numbers);
    c.operators[0].allowed = [op];
    c.carry = carry;
    check(B.generate(c, { rng }), c);
  }
  const c = fixed(base(), [25, 7]);
  c.carry = "without";
  assert.throws(() => B.generate(c, { rng }), /keine gültige/);
});
test("Long chains and precedence reuse exact chain evaluation", () => {
  const c = fixed(base("chain"), [25, 7, 4]);
  c.operators[1].allowed = ["minus"];
  check(B.generate(c, { rng }), c);
  const d = fixed(base("chain"), [3, 5, 6, 2]);
  d.operators.forEach((o, i) => (o.allowed = [["mal", "minus", "geteilt"][i]]));
  assert.equal(B.generate(d, { rng }).rhs, 12);
  for (let length = 2; length <= 10; length++) {
    const k = fixed(base("chain"), Array(length).fill(1));
    check(B.generate(k, { rng }), k);
  }
});
test("Invalid domains, division by zero, rows, profile and result boundaries rejected", () => {
  const c = base();
  c.numbers[0].min = 101;
  assert(B.validate(c).length);
  assert.throws(() => B.generate(c));
  const d = base("geteilt");
  d.numbers[1].allowZero = true;
  assert(B.validate(d).some((e) => /Null/.test(e.message)));
  const e = fixed(base(), [25, 7]);
  e.max = 20;
  assert.throws(() => B.generate(e, { rng }), /keine gültige/);
  const f = base("mal");
  f.rows = [];
  assert(B.validate(f).some((e) => e.field === "rows"));
  f.rows = [10];
  f.profile = "table9";
  assert(B.validate(f).some((e) => e.field === "profile"));
  f.operators[0].allowed = [];
  assert(B.validate(f).some((e) => e.field === "o0"));
});
test("Ambiguous operator gaps and zero-factor gaps never escape attempt limit", () => {
  const c = fixed(base(), [2, 2]);
  c.operators[0].query = true;
  c.resultQuery = false;
  assert.throws(() => B.generate(c, { rng }), /nicht eindeutig/);
  const d = base("mal");
  d.table = false;
  d.numbers[0] = { ...B.numberSlot("n0"), kind: "fixed", value: 0 };
  d.numbers[1] = { ...B.numberSlot("n1", 0, 9), query: true };
  d.resultQuery = false;
  assert.throws(() => B.generate(d, { rng }), /nicht eindeutig/);
});
test("Legacy profiles are read without mutation and retain extra options", () => {
  const s = {
    maxWert: "100",
    op1Mode: "tens",
    op2Mode: "ones",
    operandCount: "3",
    difficulty: "noCarry",
    flashMode: "1",
    taskFormat: "faktor",
  };
  const before = JSON.stringify(s),
    c = B.fromLegacy("plus", s, "2");
  assert.equal(JSON.stringify(s), before);
  assert.equal(c.numbers.length, 3);
  assert.equal(c.numbers[0].min, 10);
  assert.equal(c.numbers[1].max, 9);
  assert.equal(c.carry, "without");
  assert.equal(c.legacy.flashMode, "1");
  assert.equal(c.grade, "2");
});
test("Truth and comparison formats use the same configured equations", () => {
  for (const format of ["wahrfalsch", "compare"]) {
    const c = fixed(base(), [25, 7]);
    c.format = format;
    for (let i = 0; i < 20; i++) {
      const t = B.generate(c, { rng });
      assert.equal(t.fmt, format);
      assert.equal(t.rhs, 32);
      if (format === "compare") {
        assert.equal(t.correct, "=");
        assert.equal(t.leftVal, t.rightVal);
      } else assert.equal(t.shownRes === 32, t.isTrue);
    }
  }
});
test("Malformed imported slots and unknown formats fail validation", () => {
  const c = base();
  c.numbers[0] = null;
  assert(B.validate(c).length);
  const d = base();
  d.format = "execute";
  assert(B.validate(d).length);
});
test("Legacy mixed lengths and chain patterns survive the configuration adapter", () => {
  const c = B.fromLegacy("chain", {
    maxWert: "100",
    chainLength: "mixed",
    chainOps: "plus,minus,mal,geteilt",
    chainPattern: "terms",
  });
  assert.equal(c.numbers.length, 10);
  assert.equal(c.lengthMode, "mixed");
  const seen = new Set();
  for (let i = 0; i < 160; i++) {
    const t = B.generate(c, { rng });
    seen.add(t.numbers.length);
    t.ops.forEach((op, i) =>
      assert(
        (i % 2 === 0 ? ["mal", "geteilt"] : ["plus", "minus"]).includes(op),
      ),
    );
  }
  assert.equal(seen.size, 9);
});
test("Difficulty weights numerical domains and existing adaptive levels without changing fixed values", () => {
  const average = (mode, difficulty, effectiveDifficulty) => {
    const c = base(mode);
    c.difficulty = difficulty;
    if (mode === "plus") {
      c.numbers[0] = B.numberSlot("n0", 1, 80);
      c.numbers[1] = { ...B.numberSlot("n1"), kind: "fixed", value: 1 };
    }
    let total = 0;
    for (let i = 0; i < 120; i++) {
      const t = B.generate(c, { rng, effectiveDifficulty });
      check(t, c);
      total += t.rhs;
    }
    return total / 120;
  };
  assert(average("plus", "hard") > average("plus", "easy") + 10);
  assert(average("mal", "hard") > average("mal", "easy") + 10);
  assert(
    average("plus", "mixed", "carry") >
      average("plus", "mixed", "noCarry") + 10,
  );
});

test('Result constraints are independent from the selected gap',()=>{
 const c=base('plus');c.numbers[0]=B.numberSlot('n0',0,20);c.numbers[1]=B.numberSlot('n1',1,9);
 c.resultRule='fixed';c.resultValue=20;c.numbers.forEach(n=>n.query=true);
 const gaps=new Set();for(let i=0;i<90;i++){const t=B.generate(c,{rng});assert.equal(t.rhs,20);gaps.add(t.gap);check(t,c);}assert.equal(gaps.size,3);
 c.resultRule='max';c.resultValue=15;for(let i=0;i<20;i++)assert(B.generate(c,{rng}).rhs<=15);
 c.resultValue=101;assert(B.validate(c).some(e=>e.field==='result'));
});
test('Operand orientation remains controlled: 57 times 9, never swapped',()=>{
 const c=fixed(base('mal'),[57,9]);c.table=false;c.operators[0].allowed=['mal'];c.max=c.intermediateMax=1000;
 for(let i=0;i<20;i++){const t=B.generate(c,{rng});assert.deepEqual(t.numbers,[57,9]);assert.equal(t.rhs,513);}
});
test('Large square roots from existing free profiles survive adapting',()=>{
 for(const mode of ['squareMal','squareDiv']){
  const c=B.fromLegacy(mode,{maxWert:'1000',mulProfile:'free',rowTrain:'squares'});
  assert(c.rows.includes(31));assert.deepEqual(B.validate(c),[]);
  c.numbers[0]={...c.numbers[0],kind:'fixed',value:mode==='squareMal'?31:961};
  c.numbers[1]={...c.numbers[1],kind:'fixed',value:31};
  const t=B.generate(c,{rng});assert.equal(t.rhs,mode==='squareMal'?961:31);
 }
});
test('Free multiplication and mixed division respect independent ranges and the result limit',()=>{
 const c=base('mixMD');c.table=false;c.numbers[0]=B.numberSlot('n0',20,22);c.numbers[1]=B.numberSlot('n1',1,2);c.numbers[0].allowZero=false;c.numbers[1].allowZero=false;
 c.max=c.intermediateMax=44;
 const operators=new Set(),examples=new Set();
 for(let i=0;i<200;i++){
  const t=B.generate(c,{rng});check(t,c);operators.add(t.ops[0]);examples.add(t.numbers.join(',')+':'+t.ops[0]);
  assert(t.numbers[0]>=20&&t.numbers[0]<=22);assert(t.numbers[1]>=1&&t.numbers[1]<=2);assert(Number.isInteger(t.rhs)&&t.rhs<=44);
 }
 assert.deepEqual([...operators].sort(),['geteilt','mal']);assert(examples.has('22,2:mal'));
 c.numbers[0]={...c.numbers[0],kind:'fixed',value:22};c.numbers[1]={...c.numbers[1],kind:'fixed',value:2};c.operators[0].allowed=['mal'];c.max=c.intermediateMax=43;
 assert.throws(()=>B.generate(c));
});
test('Numbers up to 10000, steps, parity, allowOne, result range/step and avoidTrivial work cleanly',()=>{
 const p=base('plus');p.max=p.intermediateMax=10000;
 p.numbers[0]={...B.numberSlot('n0',100,9000),step:100,allowZero:false};
 p.numbers[1]={...B.numberSlot('n1',100,5000),step:100,allowZero:false};
 p.resultRule='range';p.resultMin=1000;p.resultMax=8000;p.resultStep=100;p.avoidTrivial=true;
 assert.deepEqual(B.validate(p),[]);
 for(let i=0;i<40;i++){
  const t=B.generate(p,{rng});check(t,p);
  assert(t.numbers[0]%100===0&&t.numbers[1]%100===0);
  assert(t.rhs>=1000&&t.rhs<=8000&&t.rhs%100===0);
 }
 const oddDiv=base('geteilt');oddDiv.table=false;oddDiv.max=oddDiv.intermediateMax=1000;
 oddDiv.numbers[0]={...B.numberSlot('n0',10,990),step:10,allowZero:false};
 oddDiv.numbers[1]={...B.numberSlot('n1',2,9),parity:'odd',allowZero:false,allowOne:false};
 oddDiv.avoidTrivial=true;
 assert.deepEqual(B.validate(oddDiv),[]);
 for(let i=0;i<40;i++){
  const t=B.generate(oddDiv,{rng});check(t,oddDiv);
  assert(t.numbers[0]%10===0&&t.numbers[1]%2===1&&t.numbers[1]>1);
  assert(t.numbers[0]!==t.numbers[1]);
 }
 const evenMul=base('mal');evenMul.table=false;evenMul.max=evenMul.intermediateMax=10000;
 evenMul.numbers[0]={...B.numberSlot('n0',10,90),step:10,allowZero:false};
 evenMul.numbers[1]={...B.numberSlot('n1',2,20),parity:'even',allowZero:false,allowOne:false};
 evenMul.avoidTrivial=true;
 for(let i=0;i<40;i++){
  const t=B.generate(evenMul,{rng});check(t,evenMul);
  assert(t.numbers[0]%10===0&&t.numbers[1]%2===0&&t.numbers[1]>1);
 }
 const sq=B.fromLegacy('squareMal',{maxWert:'10000',mulProfile:'free',rowTrain:'squares'});
 assert(sq.rows.includes(100));assert.deepEqual(B.validate(sq),[]);
});
test('Constructive sampler solves tough Klasse 3-4 constraints reliably and fast',()=>{
 const erg=base('plus');erg.max=erg.intermediateMax=10000;
 erg.numbers[0]={...B.numberSlot('n0',100,9900),step:100,allowZero:false};
 erg.numbers[1]={...B.numberSlot('n1',100,9900),step:100,allowZero:false,query:true};
 erg.resultQuery=false;erg.resultRule='fixed';erg.resultValue=10000;erg.avoidTrivial=true;
 for(let i=0;i<30;i++){const t=B.generate(erg,{rng});check(t,erg);assert.equal(t.rhs,10000);assert.equal(t.numbers[0]+t.numbers[1],10000);}
 const bigDiv=base('geteilt');bigDiv.table=false;bigDiv.max=bigDiv.intermediateMax=10000;
 bigDiv.numbers[0]={...B.numberSlot('n0',100,9000),step:10,allowZero:false};
 bigDiv.numbers[1]={...B.numberSlot('n1',2,9),allowZero:false};
 bigDiv.avoidTrivial=true;
 for(let i=0;i<30;i++){const t=B.generate(bigDiv,{rng});check(t,bigDiv);assert(t.numbers[0]%t.numbers[1]===0);}
});
test('All Klasse 1-4 templates pass validation and generate 30 valid uniquely solvable tasks',()=>{
 assert(B.TEMPLATES.length>=31);
 assert(B.TEMPLATES.filter(t=>t.grade==='3').length>=12);
 assert(B.TEMPLATES.filter(t=>t.grade==='4').length>=12);
 for(const tpl of B.TEMPLATES){
  const built=B.buildTemplate(tpl.id);
  assert.deepEqual(B.validate(built.config),[],tpl.id);
  for(let i=0;i<30;i++){
   const t=B.generate(built.config,{rng});
   check(t,built.config);
  }
 }
});
test('Invalid step, parity combination, empty domain, and invalid result range fail validation',()=>{
 const a=base('plus');a.numbers[0]={...B.numberSlot('n0',1,9),step:10,allowZero:false};
 assert(B.validate(a).some(e=>e.field==='n0'));
 const b=base('plus');b.numbers[0]={...B.numberSlot('n0',10,90),step:10,parity:'odd',allowZero:false};
 assert(B.validate(b).some(e=>e.field==='n0'));
 const c=base('plus');c.numbers[0].step=7;
 assert(B.validate(c).some(e=>e.field==='n0'));
 const d=base('plus');d.resultRule='range';d.resultMin=80;d.resultMax=20;
 assert(B.validate(d).some(e=>e.field==='result'));
});
test('nextMultiple targets next 10, 100 and 1000 cleanly for addition and subtraction',()=>{
 for(const [step,max,aMin,aMax,bMax] of [[10,100,11,89,9],[100,1000,101,899,99],[1000,10000,1010,8990,990]]){
  const p=base('plus');p.max=p.intermediateMax=max;
  p.numbers[0]=B.numberSlot('n0',aMin,aMax);p.numbers[1]={...B.numberSlot('n1',1,bMax),allowZero:false,query:true};
  p.resultQuery=false;p.resultRule='nextMultiple';p.resultStep=step;
  assert.deepEqual(B.validate(p),[]);
  for(let i=0;i<25;i++){
   const t=B.generate(p,{rng});check(t,p);
   assert.equal(t.rhs%step,0);
   assert(t.rhs>t.numbers[0]&&t.rhs<=t.numbers[0]+step);
  }
 }
 const m=base('minus');m.max=m.intermediateMax=1000;
 m.numbers[0]=B.numberSlot('n0',101,999);m.numbers[1]={...B.numberSlot('n1',1,100),allowZero:false,query:true};
 m.resultQuery=false;m.resultRule='nextMultiple';m.resultStep=100;
 for(let i=0;i<25;i++){
  const t=B.generate(m,{rng});check(t,m);
  assert.equal(t.rhs%100,0);
  assert(t.rhs<t.numbers[0]&&t.rhs>=t.numbers[0]-100);
 }
});
test('Place-specific carry and borrow constraints enforce ones, tens, hundreds and multi-place',()=>{
 for(const place of ['ones','tens','hundreds','multi']){
  const p=base('mix');p.max=p.intermediateMax=10000;p.carry='with';p.carryPlace=place;
  p.numbers[0]=B.numberSlot('n0',100,8999);p.numbers[1]=B.numberSlot('n1',100,4999);
  assert.deepEqual(B.validate(p),[]);
  for(let i=0;i<20;i++){
   const t=B.generate(p,{rng});check(t,p);
   const [a,b]=t.numbers,op=t.ops[0];
   const o=op==='plus'?(a%10)+(b%10)>=10:(a%10)<(b%10);
   const te=op==='plus'?(a%100)+(b%100)>=100:(a%100)<(b%100);
   const h=op==='plus'?(a%1000)+(b%1000)>=1000:(a%1000)<(b%1000);
   if(place==='ones')assert(o);
   if(place==='tens')assert(te);
   if(place==='hundreds')assert(h);
   if(place==='multi')assert((o?1:0)+(te?1:0)+(h?1:0)>=2);
  }
 }
 const bad=base('plus');bad.carry='with';bad.carryPlace='ones';
 bad.numbers[0]={...B.numberSlot('n0',10,90),step:10};
 bad.numbers[1]={...B.numberSlot('n1',10,90),step:10};
 assert(B.validate(bad).some(e=>e.field==='carry'));
});
test('Analogy packs produce 3 coherent valid tasks across operators and number tiers',()=>{
 for(const [mode,max] of [['plus',100],['minus',1000],['mal',10000],['geteilt',10000]]){
  const c=base(mode);c.table=false;c.max=c.intermediateMax=max;c.analogyPack=true;
  c.numbers[0]=B.numberSlot('n0',2,max===100?90:max===1000?900:9000);
  c.numbers[1]=B.numberSlot('n1',2,max===100?20:90);
  assert.deepEqual(B.validate(c),[]);
  const pack=B.generateAnalogyPack(c,{rng});
  assert.equal(pack.length,3);
  const exprs=new Set(pack.map(t=>t.expression));
  assert.equal(exprs.size,3);
  pack.forEach(t=>check(t,c));
 }
});
test('Weakness analyzer converts wrongPool patterns into valid targeted configs',()=>{
 assert.equal(B.analyzeWeaknesses([]),null);
 const mulPool=[
  {op:'mal',a:7,b:8,res:56,wrongCount:4},
  {op:'geteilt',a:63,b:7,res:9,wrongCount:3},
  {op:'mal',a:7,b:6,res:42,wrongCount:2},
  {op:'plus',a:12,b:9,res:21,wrongCount:1}
 ];
 const mulPlan=B.analyzeWeaknesses(mulPool);
 assert(mulPlan&&mulPlan.config);
 assert.deepEqual(B.validate(mulPlan.config),[]);
 assert(mulPlan.config.rows.includes(7));
 check(B.generate(mulPlan.config,{rng}),mulPlan.config);

 const carryPool=[
  {op:'minus',a:432,b:187,res:245,wrongCount:5},
  {op:'plus',a:286,b:149,res:435,wrongCount:4}
 ];
 const carryPlan=B.analyzeWeaknesses(carryPool);
 assert(carryPlan&&carryPlan.config);
 assert.equal(carryPlan.config.carry,'with');
 assert.deepEqual(B.validate(carryPlan.config),[]);
 check(B.generate(carryPlan.config,{rng}),carryPlan.config);
});
