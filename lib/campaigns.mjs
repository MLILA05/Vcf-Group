import {getCountries} from 'libphonenumber-js';
import {safeText,contactSuffix} from './core.mjs';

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
 if(config.target!==campaign.target)return {error:'COMPLETED_TARGET_LOCKED'};
 const retentionChanged=config.retentionDays!==campaign.retentionDays;
 if(retentionChanged&&(!campaign.completedAt||!campaign.expiresAt||campaign.expiresAt<=now||campaign.purgedAt))return {error:'EXPIRED_RETENTION_LOCKED'};
 const filter={_id:campaign._id,status:'completed',target:campaign.target,retentionDays:campaign.retentionDays};
 const fields={name:config.name,prefix:config.prefix,allowed:config.allowed,numbering:false,updatedAt:now};
 if(retentionChanged){
  filter.expiresAt={$gt:now};
  filter.purgedAt={$exists:false};
  fields.retentionDays=config.retentionDays;
  fields.expiresAt=new Date(new Date(campaign.completedAt).getTime()+config.retentionDays*86400000);
 }
 return {filter,update:{$set:fields}};
}
