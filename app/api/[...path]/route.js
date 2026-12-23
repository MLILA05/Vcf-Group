import { NextResponse, after } from 'next/server';
import { ObjectId } from 'mongodb';
import { db,rate } from '../../../lib/db.mjs';
import { token, code, digest, equal, phone, safeText, checkPassword, makeVcf, contactSuffix, publicCampaign } from '../../../lib/core.mjs';
import { sendMessage,drainNotifications,formatOtpMessage } from '../../../lib/messages.mjs';
import { campaignConfig,activeEditPlan,completedEditPlan,publishCampaign } from '../../../lib/campaigns.mjs';
import {duplicateIndex,removeLegacyActiveIndex} from '../../../lib/campaign-indexes.mjs';
import { campaignUrl,findPublicCampaign,ensureShortCode } from '../../../lib/campaign-links.mjs';
import {normalizeGroupPhoto} from '../../../lib/group-photo.mjs';
import {validGroupPhotoVersion} from '../../../lib/group-photo-url.mjs';
import {MAX_GROUP_FORM_BYTES} from '../../../lib/group-photo-limits.mjs';
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
const json=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
const id=s=>ObjectId.isValid(s)?new ObjectId(s):null;
const cookies={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/'};
const ip=req=>req.headers.get('x-vercel-forwarded-for')?.split(',')[0]||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';
async function session(d,req,kind){const raw=req.cookies.get(kind==='admin'?'uc_admin':'uc_member')?.value;if(!raw)return null;return d.collection('sessions').findOne({_id:digest(raw),kind,expiresAt:{$gt:new Date()}})}
async function login(d,kind,data,response){const raw=token(),days=kind==='admin'?1:30;await d.collection('sessions').insertOne({_id:digest(raw),kind,...data,expiresAt:new Date(Date.now()+days*86400000)});response.cookies.set(kind==='admin'?'uc_admin':'uc_member',raw,{...cookies,maxAge:days*86400});return response}
async function issue(d,req,data){
 const key=data.kind+':'+digest(data.phone);if(!await rate(d,'otp-ip:'+digest(ip(req)),10,600000)||!await rate(d,'otp-phone:'+key,5,3600000)||!await rate(d,'otp-cooldown:'+key,1,60000))return fail('RATE_LIMIT',429);
 const challenge=token(),otp=code(),expiresAt=new Date(Date.now()+300000);
 await d.collection('challenges').insertOne({_id:digest(challenge),...data,otp:digest(challenge+otp),attempts:0,expiresAt,used:false});
 try{await sendMessage(data.phone,formatOtpMessage(otp,data.lang,data.kind),'otp-'+digest(challenge).slice(0,48))}catch{await d.collection('challenges').deleteOne({_id:digest(challenge)});return fail('OTP_UNAVAILABLE',503)}
 return json({challenge,expiresIn:300});
}
async function verify(d,b,kind){
 if(!/^[0-9a-f]{64}$/.test(String(b.challenge))||!/^\d{6}$/.test(String(b.otp)))return null;
 const filter={_id:digest(b.challenge),kind,expiresAt:{$gt:new Date()},used:false,attempts:{$lt:5}};
 const r=await d.collection('challenges').findOneAndUpdate(filter,{$inc:{attempts:1}},{returnDocument:'after'});
 if(!r||!equal(r.otp,digest(b.challenge+b.otp)))return null;
 return d.collection('challenges').findOneAndUpdate({...filter,attempts:{$lte:5}},{$set:{used:true}},{returnDocument:'after'});
}
const allowedCountry=(c,co)=>c.allowed.includes('*')||c.allowed.includes(co);
async function audit(d,action,detail={}){await d.collection('audit').insertOne({action,detail,time:new Date()})}
async function handle(req,{params},method){
 try{
 const {path}=await params;const route=path.join('/');let b={};
 if(method==='POST'){
  const origin=req.headers.get('origin');if(origin&&new URL(origin).host!==req.headers.get('host'))return fail('FORBIDDEN',403);
  const groupForm=route==='admin/create'||route==='admin/edit',max=groupForm?MAX_GROUP_FORM_BYTES:16000;
  if(Number(req.headers.get('content-length'))>max)return fail(groupForm?'GROUP_PHOTO_TOO_LARGE':'BAD_REQUEST',413);
  const raw=await req.text();if(Buffer.byteLength(raw)>max)return fail(groupForm?'GROUP_PHOTO_TOO_LARGE':'BAD_REQUEST',413);
  try{b=JSON.parse(raw||'{}')}catch{return fail('BAD_REQUEST')}
  if(!b||Array.isArray(b)||typeof b!=='object')return fail('BAD_REQUEST');
 }
 const d=await db(),cs=d.collection('campaigns');const now=new Date();
 if(route==='campaigns'&&method==='GET'){
  const requested=req.nextUrl.searchParams.get('campaign'),shortCode=req.nextUrl.searchParams.get('code');
  const c=await findPublicCampaign(cs,requested,now,value=>new ObjectId(value),shortCode);
  if(!c)return requested!==null||shortCode!==null?fail('CAMPAIGN_NOT_FOUND',404):json({campaigns:[]});
  const member=await session(d,req,'member');
  const isMember=member?!!await cs.findOne({_id:c._id,'contacts.phone':member.phone},{projection:{_id:1}}):false;
  const code=await ensureShortCode(cs,c);if(!code)return fail('CAMPAIGN_NOT_FOUND',404);
  return json({campaigns:[{...publicCampaign(c),link:campaignUrl(c._id,process.env.PUBLIC_SITE_URL||req.nextUrl.origin,code),isMember}]})
 }
 if(route==='group-photo'&&method==='GET'){
  const cid=id(req.nextUrl.searchParams.get('group')),version=req.nextUrl.searchParams.get('v');
  if(!cid||!validGroupPhotoVersion(version))return fail('CAMPAIGN_NOT_FOUND',404);
  const filter={_id:cid,'photo.version':version},projection={_id:0,'photo.data':1};
  let group=await cs.findOne({...filter,$or:[{status:'active'},{status:'completed',expiresAt:{$gt:now}}]},{projection});
  if(!group&&await session(d,req,'admin'))group=await cs.findOne(filter,{projection});
  if(!group?.photo?.data)return fail('CAMPAIGN_NOT_FOUND',404);
  const image=Buffer.from(group.photo.data,'base64');
  return new Response(image,{headers:{'Content-Type':'image/webp','Content-Length':String(image.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(route==='otp/request'&&method==='POST'){
  const cid=id(b.campaignId);if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);const c=await cs.findOne({_id:cid});if(!c)return fail('CAMPAIGN_NOT_FOUND',404);let p;try{p=phone(b.phone)}catch{return fail('INVALID_PHONE')}
  const existing=c.contacts.find(x=>x.phone===p.number);const access=b.mode==='access';
  if(access){if(!existing||c.status==='completed'&&c.expiresAt<=now)return fail('NOT_MEMBER',403)}
  else{if(!allowedCountry(c,p.country))return fail('COUNTRY_NOT_ALLOWED');if(!existing&&(c.status!=='active'||c.contacts.length>=c.target))return fail('CAMPAIGN_FULL',409);if(!existing&&(!safeText(b.name,80)||b.consent!==true))return fail('CONSENT_REQUIRED')}
  return issue(d,req,{kind:'member',campaignId:cid,phone:p.number,name:existing?.name||safeText(b.name,80),lang:b.lang==='sw'?'sw':'en',notify:b.notify===true,existing:!!existing,access,consentVersion:1});
 }
 if(route==='otp/verify'&&method==='POST'){
  if(!await rate(d,'verify:'+digest(ip(req)),30,600000))return fail('RATE_LIMIT',429);
  const v=await verify(d,b,'member');if(!v)return fail('INVALID_CODE',401);const c=await cs.findOne({_id:v.campaignId});if(!c||c.status==='completed'&&c.expiresAt<=now)return fail('CAMPAIGN_NOT_FOUND',404);
  if(!c.contacts.some(x=>x.phone===v.phone)){
   if(v.access)return fail('NOT_MEMBER',403);
   const country=phone(v.phone).country;if(!allowedCountry(c,country))return fail('COUNTRY_NOT_ALLOWED',403);
   const contact={name:v.name,phone:v.phone,lang:v.lang,notify:v.notify,verifiedAt:now,consentVersion:1,notification:v.notify?'pending':'opted-out',nextAttempt:now,attempts:0};
   const r=await cs.findOneAndUpdate({_id:c._id,status:'active','contacts.phone':{$ne:v.phone},allowed:{$in:['*',country]},$expr:{$lt:[{$size:'$contacts'},'$target']}},[
    {$set:{contacts:{$concatArrays:['$contacts',[{$literal:contact}]]}}},
    {$set:{count:{$size:'$contacts'},status:{$cond:[{$gte:[{$size:'$contacts'},'$target']},'completed','active']},completedAt:{$cond:[{$gte:[{$size:'$contacts'},'$target']},now,null]},expiresAt:{$cond:[{$gte:[{$size:'$contacts'},'$target']},{$dateAdd:{startDate:now,unit:'day',amount:'$retentionDays'}},null]}}}
   ],{returnDocument:'after'});if(!r){const current=await cs.findOne({_id:c._id},{projection:{allowed:1,status:1,'contacts.phone':1}});if(!current)return fail('CAMPAIGN_NOT_FOUND',404);if(!current.contacts.some(p=>p.phone===v.phone)){if(!allowedCountry(current,country))return fail('COUNTRY_NOT_ALLOWED',403);return fail('CAMPAIGN_FULL',409)}}else if(r.status==='completed')after(async()=>{try{await drainNotifications(d)}catch{console.error('Notification queue deferred')}})
  }
  return login(d,'member',{phone:v.phone},json({ok:true}));
 }
 if(route==='download'&&method==='GET'){
 const member=await session(d,req,'member');if(!member)return fail('AUTH_REQUIRED',401);const cid=id(req.nextUrl.searchParams.get('campaign'));if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);const c=await cs.findOne({_id:cid,status:'completed',expiresAt:{$gt:now},'contacts.phone':member.phone});if(!c)return fail('DOWNLOAD_LOCKED',403);
 // Membership is an authorization condition only. Export the complete
 // campaign roster, never a projection or a filter on the download requester.
 const fullRoster=c.contacts;
 const file=makeVcf({...c,contacts:fullRoster});
 const filename='university-connection-'+String(cid)+'-'+fullRoster.length+'-contacts.vcf';
 await cs.updateOne({_id:cid},{$inc:{downloads:1}});
 return new Response(file,{headers:{'Content-Type':'text/vcard; charset=utf-8','Content-Disposition':'attachment; filename="'+filename+'"','Content-Length':String(Buffer.byteLength(file,'utf8')),'X-VCF-Contact-Count':String(fullRoster.length),'Cache-Control':'private, no-store'}})
 }
 if(route==='withdraw'&&method==='POST'){
 const member=await session(d,req,'member');if(!member)return fail('AUTH_REQUIRED',401);const cid=id(b.campaignId);if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);await cs.updateOne({_id:cid,'contacts.phone':member.phone},[{$set:{contacts:{$filter:{input:'$contacts',as:'p',cond:{$ne:['$$p.phone',member.phone]}}}}},{$set:{count:{$cond:[{$eq:['$status','active']},{$size:'$contacts'},'$count']}}}]);return json({ok:true})
 }
 if(route==='logout'&&method==='POST'){const m=await session(d,req,'member');if(m)await d.collection('sessions').deleteOne({_id:m._id});const res=json({ok:true});res.cookies.set('uc_member','',{...cookies,maxAge:0});return res}
 if(route==='admin/request'&&method==='POST'){
  if(!await rate(d,'admin-ip:'+digest(ip(req)),5,900000)||!await rate(d,'admin-global',15,900000))return fail('RATE_LIMIT',429);
  if(!process.env.ADMIN_EMAIL||!process.env.ADMIN_PHONE||!process.env.ADMIN_PASSWORD_HASH)return fail('ADMIN_NOT_CONFIGURED',503);
  if(String(b.email).trim().toLowerCase()!==process.env.ADMIN_EMAIL.toLowerCase()||!checkPassword(b.password,process.env.ADMIN_PASSWORD_HASH))return fail('INVALID_CREDENTIALS',401);
  return issue(d,req,{kind:'admin',phone:phone(process.env.ADMIN_PHONE).number,lang:b.lang==='sw'?'sw':'en'});
 }
 if(route==='admin/verify'&&method==='POST'){if(!await rate(d,'admin-verify:'+digest(ip(req)),20,600000))return fail('RATE_LIMIT',429);if(!await verify(d,b,'admin'))return fail('INVALID_CODE',401);await audit(d,'admin_login');return login(d,'admin',{},json({ok:true}))}
 if(route==='cron/notifications'&&method==='POST'){if(!process.env.CRON_SECRET||!equal(req.headers.get('authorization'),'Bearer '+process.env.CRON_SECRET))return fail('FORBIDDEN',403);after(async()=>{try{await drainNotifications(d)}catch{console.error('Notification queue deferred')}});return json({ok:true})}
 if(route==='cron/maintenance'&&method==='GET'){
 if(!process.env.CRON_SECRET||!equal(req.headers.get('authorization'),'Bearer '+process.env.CRON_SECRET))return fail('FORBIDDEN',403);
 const cleaned=await cs.updateMany({status:'completed',expiresAt:{$lte:now},'contacts.0':{$exists:true}},{$set:{contacts:[],purgedAt:now}});
 const n=await drainNotifications(d);return json({processed:n,purged:cleaned.modifiedCount})
 }
 if(route.startsWith('admin/')){
  const admin=await session(d,req,'admin');if(!admin)return fail('AUTH_REQUIRED',401);
  if(route==='admin/overview'&&method==='GET'){
   const campaigns=await cs.aggregate([{$sort:{createdAt:-1,_id:-1}},{$limit:100},{$set:{registeredCount:{$size:{$ifNull:['$contacts',[]]}}}},{$project:{contacts:0,'photo.data':0}}]).toArray();const current=campaigns.find(x=>x.status==='active')||campaigns[0];const c=current&&await cs.findOne({_id:current._id});const summaries=await Promise.all(campaigns.map(async x=>{const code=await ensureShortCode(cs,x);return code?{...publicCampaign(x),registeredCount:x.registeredCount,prefix:contactSuffix(x.prefix),numbering:false,retentionDays:x.retentionDays,link:campaignUrl(x._id,process.env.PUBLIC_SITE_URL||req.nextUrl.origin,code)}:null}));return json({campaigns:summaries.filter(Boolean),contacts:c?.contacts.map(({name,phone,verifiedAt,notification})=>({name,phone,verifiedAt,notification}))||[],contactCampaignId:c?String(c._id):null})
  }
  if(route==='admin/create'&&method==='POST'){
   const config=campaignConfig(b);if(!config)return fail('BAD_CAMPAIGN');
   if(Object.hasOwn(b,'profilePhoto')){try{config.photo=await normalizeGroupPhoto(b.profilePhoto)}catch(e){return fail(e.message)}}
   const published=await publishCampaign(cs,config,now);
   const link=campaignUrl(published.id,process.env.PUBLIC_SITE_URL||req.nextUrl.origin,published.shortCode);
   await audit(d,'create_campaign',{campaignId:String(published.id)}).catch(()=>console.error('Campaign published; audit write failed'));
   return json({ok:true,id:String(published.id),link},201);
  }
  if(route==='admin/edit'&&method==='POST'){
   const cid=id(b.campaignId),config=campaignConfig(b);
   if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);
   if(!config)return fail('BAD_CAMPAIGN');
   const current=await cs.findOne({_id:cid});
   if(!current)return fail('CAMPAIGN_NOT_FOUND',404);
   if(current.status==='active'&&config.target<current.contacts.length)return fail('TARGET_BELOW_COUNT',409);
   if(Object.hasOwn(b,'profilePhoto')){try{config.photo=await normalizeGroupPhoto(b.profilePhoto)}catch(e){return fail(e.message)}}
   const plan=current.status==='active'?activeEditPlan(cid,config,now):completedEditPlan(current,config,now);
   if(plan.error)return fail(plan.error,409);
   let updated;try{updated=await cs.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'})}catch(e){if(!duplicateIndex(e,'status'))throw e;await removeLegacyActiveIndex(cs);updated=await cs.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'})}
   if(!updated)return fail('CAMPAIGN_CHANGED',409);
   await audit(d,'edit_campaign',{campaignId:String(cid),status:updated.status,target:updated.target});
   if(current.status==='active'&&updated.status==='completed')after(async()=>{try{await drainNotifications(d)}catch{console.error('Notification queue deferred')}});
   return json({ok:true,completed:current.status==='active'&&updated.status==='completed',reopened:current.status==='completed'&&updated.status==='active'});
  }
  if(route==='admin/delete'&&method==='POST'){
   const cid=id(b.campaignId);if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);
   if(b.confirm!==true)return fail('DELETE_CONFIRMATION_REQUIRED');
   const removed=await cs.findOneAndDelete({_id:cid});
   if(!removed)return fail('CAMPAIGN_NOT_FOUND',404);
   await d.collection('challenges').deleteMany({kind:'member',campaignId:cid});
   await audit(d,'delete_campaign',{campaignId:String(cid),status:removed.status,count:removed.count??removed.contacts.length});
   return json({ok:true});
  }
  if(route==='admin/contacts'&&method==='GET'){const cid=id(req.nextUrl.searchParams.get('campaign'));const c=cid&&await cs.findOne({_id:cid});return c?json({contacts:c.contacts.map(({name,phone,verifiedAt,notification})=>({name,phone,verifiedAt,notification}))}):fail('CAMPAIGN_NOT_FOUND',404)}
  if(route==='admin/remove'&&method==='POST'){const cid=id(b.campaignId);if(!cid)return fail('CAMPAIGN_NOT_FOUND',404);const result=await cs.updateOne({_id:cid,'contacts.phone':String(b.phone)},[{$set:{contacts:{$filter:{input:'$contacts',as:'p',cond:{$ne:['$$p.phone',String(b.phone)]}}}}},{$set:{count:{$cond:[{$eq:['$status','active']},{$size:'$contacts'},'$count']}}}]);await audit(d,'remove_contact',{campaignId:String(cid)});return json({ok:!!result.modifiedCount})}
  if(route==='admin/notifications'&&method==='POST'){after(async()=>{try{await drainNotifications(d)}catch{console.error('Notification queue deferred')}});return json({ok:true})}
  if(route==='admin/logout'&&method==='POST'){await d.collection('sessions').deleteOne({_id:admin._id});const r=json({ok:true});r.cookies.set('uc_admin','',{...cookies,maxAge:0});return r}
 }
 return fail('NOT_FOUND',404)
 }catch(e){console.error('API operation failed',e?.name||'Error');return fail('SERVICE_UNAVAILABLE',503)}
}
export const GET=(req,ctx)=>handle(req,ctx,'GET');
export const POST=(req,ctx)=>handle(req,ctx,'POST');
