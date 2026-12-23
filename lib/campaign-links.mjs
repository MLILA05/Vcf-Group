export function validCampaignId(value){return typeof value==='string'&&/^[0-9a-f]{24}$/i.test(value)}
export function campaignUrl(campaignId,baseUrl){
 const id=String(campaignId);
 if(!validCampaignId(id))throw new Error('INVALID_CAMPAIGN_ID');
 const url=new URL('/',baseUrl);
 url.searchParams.set('campaign',id);
 return url.toString();
}
export async function findPublicCampaign(collection,requestedId,now=new Date(),parseId=value=>value){
 const projection={contacts:0};
 const available={$or:[{status:'active'},{status:'completed',expiresAt:{$gt:now}}]};
 if(requestedId!==null&&requestedId!==undefined){
  if(!validCampaignId(requestedId))return null;
  return collection.findOne({_id:parseId(requestedId),...available},{projection});
 }
 const active=await collection.findOne({status:'active'},{projection,sort:{createdAt:-1}});
 if(active)return active;
 return collection.findOne({status:'completed',expiresAt:{$gt:now}},{projection,sort:{createdAt:-1,_id:-1}});
}
