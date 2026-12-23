import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {normalizeGroupPhoto} from '../lib/group-photo.mjs';
import {groupPhotoUrl} from '../lib/group-photo-url.mjs';
import {publicCampaign} from '../lib/core.mjs';
import {campaignConfig,activeEditPlan,completedEditPlan,publishCampaign} from '../lib/campaigns.mjs';
import {MAX_GROUP_PHOTO_BYTES} from '../lib/group-photo-limits.mjs';
const id='1234567890abcdef12345678';
const config=campaignConfig({name:'My group',target:5,retentionDays:30,allowed:['TZ']});
const now=new Date('2026-12-23T00:00:00Z');
async function photo(){
 const png=await sharp({create:{width:60,height:40,channels:4,background:{r:20,g:80,b:200,alpha:0.5}}}).png().toBuffer();
 return normalizeGroupPhoto('data:image/png;base64,'+png.toString('base64'));
}
test('profile photo is optional, validated and resized to metadata-free WebP',async()=>{
 assert.equal(await normalizeGroupPhoto(undefined),undefined);
 assert.equal(await normalizeGroupPhoto(null),null);
 const image=await photo();
 const data=Buffer.from(image.data,'base64');
 const info=await sharp(data).metadata();
 assert.equal(info.format,'webp');assert.equal(info.width,512);assert.equal(info.height,512);
 assert.equal(info.exif,undefined);assert.equal(info.icc,undefined);
 assert.ok(data.length<=MAX_GROUP_PHOTO_BYTES);assert.match(image.version,/^[a-f0-9]{24}$/);
 assert.equal((await photo()).version,image.version);
});
test('photo validation rejects SVG, disguised files, invalid base64, URLs and excessive payloads',async()=>{
 const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
 for(const value of ['data:image/svg+xml;base64,'+svg,'data:image/png;base64,'+svg,'data:image/png;base64,not_base64','https://example.com/image.png',{},'data:image/jpeg;base64,'+Buffer.from('not a JPEG').toString('base64')]){
  await assert.rejects(normalizeGroupPhoto(value),/INVALID_GROUP_PHOTO/);
 }
 await assert.rejects(normalizeGroupPhoto('data:image/png;base64,'+Buffer.alloc(MAX_GROUP_PHOTO_BYTES+1).toString('base64')),/GROUP_PHOTO_TOO_LARGE/);
});
test('the group API exposes only its own versioned photo URL, never image bytes',async()=>{
 const image=await photo();const a={_id:id,name:'A',photo:image};const b={_id:'abcdefabcdefabcdefabcdef',name:'B'};
 const url=groupPhotoUrl(a);
 assert.equal(url,'/api/group-photo?group='+id+'&v='+image.version);
 assert.equal(publicCampaign(a).profilePhotoUrl,url);
 assert.equal(publicCampaign(b).profilePhotoUrl,null);
 assert.equal(Object.hasOwn(publicCampaign(a),'photo'),false);
 assert.ok(!JSON.stringify(publicCampaign(a)).includes(image.data));
 assert.notEqual(groupPhotoUrl({...b,photo:image}),url);
 assert.equal(groupPhotoUrl({...a,photo:{version:'bad'}}),null);
});
test('publish and edit store photos atomically while omitted photos remain unchanged',async()=>{
 const image=await photo();let stored;
 const result=await publishCampaign({async insertOne(doc){stored=doc;return {insertedId:id}}},{...config,photo:image},now,()=> 'K7m2QaB');
 assert.equal(result.id,id);assert.deepEqual(stored.photo,image);
 const base=activeEditPlan(id,config,now);
 assert.equal(Object.hasOwn(base.update[0].$set,'photo'),false);
 assert.deepEqual(activeEditPlan(id,{...config,photo:image},now).update[0].$set.photo,{$literal:image});
 assert.deepEqual(activeEditPlan(id,{...config,photo:null},now).update[0].$set.photo,{$literal:null});
 const c={_id:id,target:5,retentionDays:30,contacts:[],completedAt:now,expiresAt:new Date('2027-01-22T00:00:00Z'),photo:image};
 assert.equal(Object.hasOwn(completedEditPlan(c,config,now).update.$set,'photo'),false);
 assert.equal(completedEditPlan(c,{...config,photo:null},now).update.$set.photo,null);
});
