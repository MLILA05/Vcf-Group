export function isLegacyActiveIndex(index){
 return index.unique===true&&Object.keys(index.key??{}).length===1&&index.key.status===1&&index.partialFilterExpression?.status==='active'&&Object.keys(index.partialFilterExpression).length===1;
}

// Existing installations have a global unique "active" status index.
// Remove only that obsolete index; never touch campaign or contact data.
export async function removeLegacyActiveIndex(collection){
 const indexes=await collection.listIndexes().toArray();
 for(const index of indexes.filter(isLegacyActiveIndex)){
  try{await collection.dropIndex(index.name)}
  catch(error){if(error.code!==27&&error.codeName!=='IndexNotFound')throw error}
 }
}
export async function ensureCampaignIndexes(collection){
 await collection.createIndex({status:1,createdAt:-1,_id:-1},{name:'campaign_status_created'});
 await collection.createIndex({shortCode:1},{unique:true,sparse:true});
 await removeLegacyActiveIndex(collection);
}
export function duplicateIndex(error,field){
 return error?.code===11000&&(Object.hasOwn(error.keyPattern??{},field)||String(error.message).includes('index: '+field+'_1 '));
}
