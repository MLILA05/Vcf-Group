import {randomBytes} from 'node:crypto';
export function validCampaignId(value){return typeof value==='string'&&/^[0-9a-f]{24}$/i.test(value)}
export function validShortCode(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{7}$/.test(value)}
export function createShortCode(){return randomBytes(5).toString('base64url')}
export function campaignUrl(campaignId,baseUrl,shortCode){
 const id=String(campaignId);
 if(!validCampaignId(id))throw new Error('INVALID_CAMPAIGN_ID');
 const url=new URL('/',baseUrl);
 if(validShortCode(shortCode)){url.pathname='/c/'+shortCode;return url.toString()}
 url.searchParams.set('campaign',id);
 return url.toString();
}
export async function ensureShortCode(collection,campaign){
 if(validShortCode(campaign.shortCode))return campaign.shortCode;
 for(let attempt=0;attempt<8;attempt++){
  const code=createShortCode();
  try{
   const result=await collection.updateOne({_id:campaign._id,shortCode:{$exists:false}},{$set:{shortCode:code}});
   if(result.modifiedCount)return code;
   const current=await collection.findOne({_id:campaign._id},{projection:{shortCode:1}});
   if(!current)return null;
   if(validShortCode(current.shortCode))return current.shortCode;
   throw new Error('INVALID_STORED_CAMPAIGN_CODE');
  }catch(e){if(e.code!==11000)throw e}
 }
 throw new Error('SHORT_CODE_GENERATION_FAILED');
}
export async function findPublicCampaign(collection,requestedId,now=new Date(),parseId=value=>value,requestedCode=null){
 const projection={contacts:0,'photo.data':0};
 const available={$or:[{status:'active'},{status:'completed',expiresAt:{$gt:now}}]};
 if(requestedCode!==null&&requestedCode!==undefined){
  if(!validShortCode(requestedCode))return null;
  return collection.findOne({shortCode:requestedCode,...available},{projection});
 }
 if(requestedId!==null&&requestedId!==undefined){
  if(!validCampaignId(requestedId))return null;
  return collection.findOne({_id:parseId(requestedId),...available},{projection});
 }
 const active=await collection.findOne({status:'active'},{projection,sort:{createdAt:-1,_id:-1}});
 if(active)return active;
 return collection.findOne({status:'completed',expiresAt:{$gt:now}},{projection,sort:{createdAt:-1,_id:-1}});
}

// Keep already-shared Vercel campaign URLs usable after a custom-domain move.
// Restrict the redirect to public campaign pages, not API endpoints or admin login.
export function campaignLegacyRedirects(configuredUrl){
 let url;try{url=new URL(configuredUrl)}catch{return []}
 const oldHost='university-connection.vercel.app';
 if(url.protocol!=='https:'||url.hostname===oldHost||url.username||url.password)return [];
 const oldAlias={type:'host',value:'university-connection\\.vercel\\.app'};
 return [
  {source:'/c/:code',has:[oldAlias],destination:url.origin+'/c/:code',permanent:false},
  {source:'/',has:[oldAlias,{type:'query',key:'campaign'}],destination:url.origin+'/',permanent:false}
 ];
}
