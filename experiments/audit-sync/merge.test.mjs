import test from 'node:test';
import assert from 'node:assert/strict';
import {merge} from './merge.mjs';
for (const year of [2020,2021,2022]) {
  const start=year+'-01-01', end=year+'-01-02';
  const base={days:{[start]:{status:'AGCG'}},periods:{}};
  const corrected={...base,days:{[start]:{status:'AGCG',manualEdited:true}}};
  const period={id:'p',kind:'VACACIONES',start,end};
  const linked={periodId:'p',status:period.kind};
  const remote={days:{...base.days,[end]:linked},periods:{p:period}};
  test(year+' retains independent correction and period',()=>{
    assert.deepEqual(merge(base,corrected,remote),{...remote,days:{...corrected.days,[end]:linked}});
  });
  test(year+' edit against deletion blocks publication',()=>{
    const result=merge(base,corrected,{days:{},periods:{}});
    assert.equal(result.conflicts[0].reason,'concurrent');
    assert.ok(!result.days);
  });
  test(year+' missing or shortened period blocks publication',()=>{
    for(const periods of [{},{p:{...period,end:start}}])
      assert.equal(merge(base,base,{...remote,periods}).conflicts[0].reason,'reference');
  });
}
