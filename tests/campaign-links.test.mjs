import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignUrl,findPublicCampaign,validShortCode,createShortCode,ensureShortCode,campaignLegacyRedirects} from '../lib/campaign-links.mjs';
const now=new Date('2026-12-23T00:00:00Z'),id='1234567890abcdef12345678',other='abcdefabcdefabcdefabcdef';
test('each campaign gets a stable unique link',()=>{
 assert.equal(campaignUrl(id,'https://university-connection.vercel.app'),'https://university-connection.vercel.app/?campaign='+id);
 assert.notEqual(campaignUrl(id,'https://university-connection.vercel.app'),campaignUrl(other,'https://university-connection.vercel.app'));
 assert.throws(()=>campaignUrl('/admin','https://university-connection.vercel.app'));
});
test('home chooses the active campaign only, without loading public history',async()=>{
 const calls=[];const current={_id:id,status:'active'};
 const c=await findPublicCampaign({async findOne(filter,options){calls.push({filter,options});return current}},null,now);
 assert.equal(c,current);assert.equal(calls.length,1);assert.deepEqual(calls[0].filter,{status:'active'});assert.equal(calls[0].options.projection.contacts,0);
});
test('linked campaign is selected exactly and invalid or missing links do not fall back',async()=>{
 const calls=[];const collection={async findOne(filter){calls.push(filter);return null}};
 assert.equal(await findPublicCampaign(collection,id,now),null);assert.equal(calls.length,1);assert.equal(calls[0]._id,id);
 assert.equal(await findPublicCampaign(collection,'no-such-id',now),null);assert.equal(calls.length,1);
});
test('when no active campaign exists, homepage selects one downloadable completion',async()=>{
 const calls=[];const completed={_id:other,status:'completed'};
 const c=await findPublicCampaign({async findOne(filter){calls.push(filter);return calls.length===1?null:completed}},null,now);
 assert.equal(c,completed);assert.equal(calls.length,2);assert.deepEqual(calls[1],{status:'completed',expiresAt:{$gt:now}});
});

test('short campaign links contain a unique seven-character code',()=>{
 const codes=new Set(Array.from({length:100},()=>createShortCode()));
 assert.equal(codes.size,100);
 for(const code of codes)assert.ok(validShortCode(code));
 assert.equal(campaignUrl(id,'https://university-connection.vercel.app','K7m2QaB'),'https://university-connection.vercel.app/c/K7m2QaB');
});
test('short links resolve exactly and invalid short links never fall back',async()=>{
 const calls=[];const collection={async findOne(filter){calls.push(filter);return null}};
 await findPublicCampaign(collection,null,now,x=>x,'K7m2QaB');
 assert.equal(calls.length,1);assert.equal(calls[0].shortCode,'K7m2QaB');
 assert.equal(await findPublicCampaign(collection,null,now,x=>x,'invalid!'),null);
 assert.equal(calls.length,1);
});
test('legacy campaigns receive a stable short code with retry on collision',async()=>{
 let stored,attempts=0;
 const collection={async updateOne(filter,update){assert.deepEqual(filter,{_id:id,shortCode:{$exists:false}});attempts++;if(attempts===1)throw Object.assign(new Error('duplicate'),{code:11000});if(stored)return {modifiedCount:0};stored=update.$set.shortCode;return {modifiedCount:1}},async findOne(){return {shortCode:stored}}};
 const first=await ensureShortCode(collection,{_id:id});
 assert.ok(validShortCode(first));
 assert.equal(await ensureShortCode(collection,{_id:id}),first);
 assert.equal(await ensureShortCode(collection,{_id:id,shortCode:first}),first);
 assert.equal(attempts,3);
});

test('custom production domain generates both short and previously issued long campaign URLs',()=>{
 const base='https://vcf.dmlhosting.com';
 assert.equal(campaignUrl(id,base,'K7m2QaB'),'https://vcf.dmlhosting.com/c/K7m2QaB');
 assert.equal(campaignUrl(id,base),'https://vcf.dmlhosting.com/?campaign='+id);
});
test('legacy Vercel links redirect only campaign pages to configured production domain',()=>{
 const rules=campaignLegacyRedirects('https://vcf.dmlhosting.com');
 assert.equal(rules.length,2);
 assert.equal(rules[0].source,'/c/:code');
 assert.equal(rules[0].destination,'https://vcf.dmlhosting.com/c/:code');
 assert.equal(rules[1].source,'/');
 assert.equal(rules[1].destination,'https://vcf.dmlhosting.com/');
 assert.deepEqual(rules[1].has[1],{type:'query',key:'campaign'});
 for(const rule of rules){assert.equal(rule.permanent,false);assert.equal(rule.has[0].type,'host');assert.ok(new RegExp('^'+rule.has[0].value+'$').test('university-connection.vercel.app'));assert.ok(!new RegExp('^'+rule.has[0].value+'$').test('vcf.dmlhosting.com'))}
 assert.deepEqual(campaignLegacyRedirects('https://university-connection.vercel.app'),[]);
 assert.deepEqual(campaignLegacyRedirects(undefined),[]);
 assert.deepEqual(campaignLegacyRedirects('invalid'),[]);
});
