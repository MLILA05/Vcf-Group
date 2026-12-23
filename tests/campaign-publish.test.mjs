import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignConfig,publishCampaign} from '../lib/campaigns.mjs';
import {ensureCampaignIndexes,isLegacyActiveIndex,removeLegacyActiveIndex} from '../lib/campaign-indexes.mjs';
import {findPublicCampaign,campaignUrl} from '../lib/campaign-links.mjs';
const now=new Date('2026-12-23T00:00:00Z');
const config=campaignConfig({name:'New campaign',target:100,prefix:'University Connection',retentionDays:30,allowed:['TZ']});
const existing={_id:'111111111111111111111111',name:'Existing campaign',status:'active',shortCode:'AbcdefG',contacts:[{phone:'+255700000000'}],count:1,createdAt:new Date(now-60000)};
const legacy={name:'status_1',key:{status:1},unique:true,partialFilterExpression:{status:'active'}};
const shortIndex={name:'shortCode_1',key:{shortCode:1},unique:true,sparse:true};
function fixture(existingIndexes=[legacy,shortIndex]){
 const rows=[structuredClone(existing)],indexes=[...existingIndexes],dropped=[],created=[];
 const collection={
  async createIndex(key,options){created.push({key,options});return options.name||'shortCode_1'},
  listIndexes(){return {async toArray(){return [...indexes]}}},
  async dropIndex(name){dropped.push(name);indexes.splice(indexes.findIndex(x=>x.name===name),1)},
  async insertOne(doc){
   if(indexes.some(isLegacyActiveIndex)&&rows.some(x=>x.status==='active'))throw Object.assign(new Error('duplicate active status'),{code:11000,keyPattern:{status:1}});
   if(rows.some(x=>x.shortCode===doc.shortCode))throw Object.assign(new Error('duplicate short code'),{code:11000,keyPattern:{shortCode:1}});
   const insertedId=String(rows.length+1).padStart(24,'0');rows.push({...doc,_id:insertedId});return {insertedId};
  },
  async findOne(filter,{sort}={}){
   const matches=rows.filter(x=>(!filter.status||x.status===filter.status)&&(!filter.shortCode||x.shortCode===filter.shortCode)&&(!filter._id||x._id===filter._id));
   return sort?matches.sort((a,b)=>b.createdAt-a.createdAt)[0]??null:matches[0]??null;
  }
 };
 return {collection,rows,indexes,dropped,created};
}
test('migration removes only legacy global active uniqueness and preserves other indexes and data',async()=>{
 const unrelated={name:'another',key:{status:1},unique:false};
 const f=fixture([legacy,shortIndex,unrelated]);
 await ensureCampaignIndexes(f.collection);
 assert.deepEqual(f.dropped,['status_1']);
 assert.deepEqual(f.rows,[existing]);
 assert.deepEqual(f.indexes,[shortIndex,unrelated]);
 assert.ok(f.created.some(x=>x.key.shortCode===1&&x.options.unique));
 assert.ok(f.created.some(x=>x.key.status===1&&x.key.createdAt===-1&&!x.options.unique));
 await removeLegacyActiveIndex(f.collection);
 assert.deepEqual(f.dropped,['status_1']);
});
test('concurrent legacy index removal is safe when another instance already removed it',async()=>{
 await removeLegacyActiveIndex({listIndexes:()=>({toArray:async()=>[legacy]}),dropIndex:async()=>{throw Object.assign(new Error('already removed'),{code:27})}});
});
test('publish succeeds with a different active campaign; both short links work independently',async()=>{
 const f=fixture();await ensureCampaignIndexes(f.collection);
 const result=await publishCampaign(f.collection,config,now,()=> 'HijklmN');
 assert.equal(f.rows.length,2);
 assert.deepEqual(f.rows[0],existing);
 assert.equal(f.rows[1].status,'active');assert.equal(f.rows[1].count,0);assert.deepEqual(f.rows[1].contacts,[]);
 assert.equal(result.shortCode,'HijklmN');
 assert.equal(campaignUrl(result.id,'https://university-connection.vercel.app',result.shortCode),'https://university-connection.vercel.app/c/HijklmN');
 assert.equal((await findPublicCampaign(f.collection,null,now))._id,result.id);
 assert.equal((await findPublicCampaign(f.collection,null,now,x=>x,existing.shortCode))._id,existing._id);
 assert.equal((await findPublicCampaign(f.collection,null,now,x=>x,result.shortCode))._id,result.id);
});
test('publish retries both an obsolete active index and a short-code collision',async()=>{
 const f=fixture();
 const codes=['HijklmN','AbcdefG','OpqrstU'];
 const result=await publishCampaign(f.collection,config,now,()=>codes.shift());
 assert.equal(result.shortCode,'OpqrstU');
 assert.deepEqual(f.dropped,['status_1']);
 assert.equal(f.rows.length,2);
});
