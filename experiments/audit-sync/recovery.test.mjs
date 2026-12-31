import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewInput} from './recovery.mjs';

const year=2021;
const plan={1:{days:[{day:1,status:'AGCG'}]}};
const copy={year,plan,periods:[]};
const storage={'metro-year-2021':JSON.stringify(plan),'metro-periods-2021':'[]',
 'metro-profile-v2':'private','metro-year-2020':'other','sb-token':'secret'};
test('only the selected calendar pair reaches offline review',()=>{
 const input=reviewInput(year,storage,copy,copy);
 assert.deepEqual(input,{year,base:{plan,periods:[]},local:{plan,periods:[]},remote:{plan,periods:[]}});
});
test('rejects missing copies, different years, deletes and orphaned links',()=>{
 for(const bad of [{},{...storage,'metro-periods-2021':undefined},
  {...storage,'computo-sync-pending-delete-v1':'["metro-year-2021"]'},
  {...storage,'metro-year-2021':JSON.stringify({1:{days:[{day:1,status:'RJ',periodId:'p'}]}})}]){
  assert.throws(()=>reviewInput(year,bad,copy,copy));
 }
 assert.throws(()=>reviewInput(year,storage,{...copy,year:2020},copy));
 assert.throws(()=>reviewInput(year,storage,null,copy));
});
