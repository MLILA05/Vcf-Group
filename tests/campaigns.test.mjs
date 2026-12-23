import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignConfig,activeEditPlan,completedEditPlan} from '../lib/campaigns.mjs';
const now=new Date('2026-01-01T00:00:00Z');
const config=campaignConfig({name:'Join us',prefix:'University Connection',target:3,retentionDays:30,allowed:['TZ']});
test('campaign configuration rejects invalid target, country and retention',()=>{
 assert.equal(campaignConfig({...config,target:0}),null);
 assert.equal(campaignConfig({...config,allowed:['ZZ']}),null);
 assert.equal(campaignConfig({...config,retentionDays:366}),null);
 assert.deepEqual(campaignConfig({...config,allowed:['*','TZ']}).allowed,['*']);
});
test('active edits atomically reject targets below the live count and complete at target',()=>{
 const plan=activeEditPlan('campaign-1',config,now);
 assert.deepEqual(plan.filter,{_id:'campaign-1',status:'active',$expr:{$lte:[{$size:'$contacts'},3]}});
 assert.equal(plan.update[0].$set.target.$literal,3);
 assert.deepEqual(plan.update[1].$set.status.$cond,[{$gte:[{$size:'$contacts'},'$target']},'completed','active']);
 assert.equal(plan.update[1].$set.expiresAt.$cond[1].toISOString(),'2026-01-31T00:00:00.000Z');
});
const completed={_id:'campaign-1',target:3,retentionDays:30,count:3,contacts:[{},{},{}],completedAt:now,expiresAt:new Date('2026-01-31T00:00:00Z')};
test('increasing completed target reopens the campaign and preserves the roster',()=>{
 const edit=completedEditPlan(completed,{...config,target:4},now);
 assert.equal(edit.reopens,true);
 assert.deepEqual(edit.filter.$expr,{$eq:[{$size:'$contacts'},3]});
 const set=edit.update[0].$set;
 assert.equal(set.target.$literal,4);
 assert.equal(set.status,'active');
 assert.equal(set.count,3);
 assert.equal(set.expiresAt,null);
 assert.equal(set.completedAt,null);
 assert.deepEqual(set.completionRound,{$add:[{$ifNull:['$completionRound',0]},1]});
 assert.equal(set.contacts.$map.input,'$contacts');
 assert.equal(completedEditPlan(completed,{...config,target:2},now).error,'TARGET_BELOW_COUNT');
});
test('completed edits at the live count remain completed; expired target and retention stay locked',()=>{
 const c={...completed,target:4,count:4};
 const targetEdit=completedEditPlan(c,config,now);
 assert.equal(targetEdit.update.$set.target,3);
 assert.equal(targetEdit.update.$set.count,3);
 assert.equal(targetEdit.update.$set.status,undefined);
 const expired=new Date('2026-02-01T00:00:00Z');
 assert.equal(completedEditPlan(completed,{...config,target:4},expired).error,'EXPIRED_TARGET_LOCKED');
 assert.equal(completedEditPlan(completed,{...config,retentionDays:60},expired).error,'EXPIRED_RETENTION_LOCKED');
 const edit=completedEditPlan(completed,{...config,name:'New name',retentionDays:60},now);
 assert.equal(edit.update.$set.name,'New name');
 assert.equal(edit.update.$set.expiresAt.toISOString(),'2026-03-02T00:00:00.000Z');
});
