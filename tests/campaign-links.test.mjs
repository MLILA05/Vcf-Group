import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignUrl,findPublicCampaign} from '../lib/campaign-links.mjs';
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
