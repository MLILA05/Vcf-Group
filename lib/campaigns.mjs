import {getCountries} from 'libphonenumber-js';
import {safeText,contactSuffix} from './core.mjs';
import {createShortCode} from './campaign-links.mjs';
import {duplicateIndex,removeLegacyActiveIndex} from './campaign-indexes.mjs';

const countries=new Set(getCountries());
export function campaignConfig(body){
 const name=safeText(body.name,100),prefix=contactSuffix(body.prefix);
 const target=Number(body.target),retentionDays=Number(body.retentionDays);
 const allowed=Array.isArray(body.allowed)?[...new Set(body.allowed)]:[];
 if(!name||!Number.isInteger(target)||target<1||target>5000||!Number.isInteger(retentionDays)||retentionDays<1||retentionDays>365||!allowed.length||allowed.some(x=>x!=='*'&&!countries.has(x)))return null;
 return {name,prefix,target,retentionDays,allowed:allowed.includes('*')?['*']:allowed,numbering:false};
}
export function activeEditPlan(campaignId,config,now=new Date()){
 const contactCount={$size:'$contacts'};
 const completes={$gte:[contactCount,'$target']};
 return {
  filter:{_id:campaignId,status:'active',$expr:{$lte:[contactCount,config.target]}},
  update:[
   {$set:Object.fromEntries(Object.entries(config).map(([key,value])=>[key,{$literal:value}]))},
   {$set:{count:contactCount,status:{$cond:[completes,'completed','active']},completedAt:{$cond:[completes,now,null]},expiresAt:{$cond:[completes,new Date(now.getTime()+config.retentionDays*86400000),null]},updatedAt:now}}
  ]
 };
}
export function completedEditPlan(campaign,config,now=new Date()){
 const targetChanged=config.target!==campaign.target;
 const retentionChanged=config.retentionDays!==campaign.retentionDays;
 const expired=!campaign.completedAt||!campaign.expiresAt||campaign.expiresAt<=now||!!campaign.purgedAt;
 if(expired&&targetChanged)return {error:'EXPIRED_TARGET_LOCKED'};
 if(expired&&retentionChanged)return {error:'EXPIRED_RETENTION_LOCKED'};
 const count=campaign.contacts?.length??campaign.count??0;
 if(targetChanged&&config.target<count)return {error:'TARGET_BELOW_COUNT'};
 const filter={_id:campaign._id,status:'completed',target:campaign.target,retentionDays:campaign.retentionDays};
 const fields={name:config.name,prefix:config.prefix,allowed:config.allowed,numbering:false,updatedAt:now};
 if(Object.hasOwn(config,'photo'))fields.photo=config.photo;
 if(targetChanged||retentionChanged){
  filter.expiresAt={$gt:now};
  filter.purgedAt={$exists:false};
 }
 if(targetChanged)filter.$expr={$eq:[{$size:'$contacts'},count]};
 if(targetChanged&&config.target>count){
  // Preserve verified contacts, restart the notification cycle, and lock downloads.
  const literalFields=Object.fromEntries(Object.entries(config).map(([key,value])=>[key,{$literal:value}]));
  return {filter,reopens:true,update:[{$set:{...literalFields,status:'active',count,completedAt:null,expiresAt:null,updatedAt:now,
   completionRound:{$add:[{$ifNull:['$completionRound',0]},1]},
   contacts:{$map:{input:'$contacts',as:'p',in:{$mergeObjects:['$$p',{notification:{$cond:[{$eq:['$$p.notify',true]},'pending','opted-out']},attempts:0,nextAttempt:now,sentAt:null}]}}}
  }}]};
 }
 if(targetChanged){fields.target=config.target;fields.count=count}
 if(retentionChanged){
  fields.retentionDays=config.retentionDays;
  fields.expiresAt=new Date(new Date(campaign.completedAt).getTime()+config.retentionDays*86400000);
 }
 return {filter,update:{$set:fields}};
}

// Each publish creates an independent campaign. A short-code collision is
// retried without overwriting the campaign already using that code.
export async function publishCampaign(collection,config,now=new Date(),generateCode=createShortCode){
 for(let attempt=0;attempt<8;attempt++){
  const shortCode=generateCode();
  try{
   const result=await collection.insertOne({...config,shortCode,status:'active',contacts:[],count:0,downloads:0,createdAt:now});
   return {id:result.insertedId,shortCode};
  }catch(error){
   if(duplicateIndex(error,'shortCode'))continue;
   // Recover safely if an older deployment recreated the retired index.
   if(duplicateIndex(error,'status')){await removeLegacyActiveIndex(collection);continue}
   throw error;
  }
 }
 throw new Error('CAMPAIGN_PUBLISH_RETRY_EXHAUSTED');
}
