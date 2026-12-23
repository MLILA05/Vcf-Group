import {digest} from './core.mjs';
import {campaignUrl,ensureShortCode} from './campaign-links.mjs';
export function formatOtpMessage(otp,lang='en',kind='member'){
 const admin=kind==='admin';
 return lang==='sw'?
  [admin?'*University Connection — Admin Verification*':'*University Connection — Verification*',
   `Code yako ya verification ni: *${otp}*`,
   'Code hii inaisha baada ya dakika 5.',
   'Usimpe mtu mwingine code yako.',
   admin?'Asante kwa kutumia University Connection.':'Asante kwa kujiunga na University Connection.'].join('\n\n'):
  [admin?'*University Connection — Admin Verification*':'*University Connection — Verification*',
   `Your verification code is: *${otp}*`,
   'This code expires in 5 minutes.',
   'Do not share this code with anyone.',
   admin?'Thank you for using University Connection.':'Thank you for joining University Connection.'].join('\n\n');
}
export async function sendMessage(to,body,id){const key=process.env.DML_SMS_API_KEY,instance=process.env.DML_SMS_INSTANCE_ID;if(!key||!instance)throw new Error('Messaging not configured');
 const url='https://www.dmlhosting.com/api/wa/v1/messages/send';
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify({instance_id:instance,to:to.replace(/^\+/,''),body}),redirect:'error',signal:AbortSignal.timeout(12000)});const json=await response.json().catch(()=>null);if(!response.ok||!json?.success)throw new Error('Messaging request failed');return json.data?.message_id;
}
export async function processNotifications(d,limit=20){
 if(!process.env.DML_SMS_API_KEY||!process.env.DML_SMS_INSTANCE_ID)return 0;
 const campaigns=d.collection('campaigns');let processed=0;const now=new Date();
 const list=await campaigns.find({status:'completed',expiresAt:{$gt:now},contacts:{$elemMatch:{notify:true,notification:{$in:['pending','retry','sending']},nextAttempt:{$lte:now}}}}).limit(15).toArray();
 for(const c of list){const shortCode=await ensureShortCode(campaigns,c);if(!shortCode)continue;
 const round=c.completionRound??0;
 const sameRound=c.completionRound===undefined?{completionRound:{$exists:false}}:{completionRound:c.completionRound};
 const base=process.env.PUBLIC_SITE_URL||('https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL);
 const link=campaignUrl(c._id,base,shortCode);
 const candidates=c.contacts.filter(p=>p.notify&&['pending','retry','sending'].includes(p.notification)&&p.nextAttempt<=now).slice(0,limit-processed);
 await Promise.all(candidates.map(async p=>{const lock=new Date(Date.now()+10*60000);const claimed=await campaigns.updateOne({_id:c._id,status:'completed',...sameRound,expiresAt:{$gt:new Date()},contacts:{$elemMatch:{phone:p.phone,notify:true,notification:{$in:['pending','retry','sending']},nextAttempt:{$lte:now}}}},{$set:{'contacts.$.notification':'sending','contacts.$.nextAttempt':lock},$inc:{'contacts.$.attempts':1}});if(!claimed.modifiedCount)return;
 const message=p.lang==='sw'?`University Connection 🎉\nHabari ${p.name}! Target ya watu ${c.target} imefikiwa. VCF ipo tayari. Ingia kwenye ${link} uidownload. Asante kwa kujiunga!`:`University Connection 🎉\nHi ${p.name}! Our target of ${c.target} participants has been reached. Your VCF is ready: ${link}\nThank you for joining!`;
 try{await sendMessage(p.phone,message,'complete-'+digest(String(c._id)+p.phone+(round?':'+round:'')).slice(0,45));await campaigns.updateOne({_id:c._id,status:'completed',...sameRound,'contacts.phone':p.phone},{$set:{'contacts.$.notification':'sent','contacts.$.sentAt':new Date()}})}catch{await campaigns.updateOne({_id:c._id,status:'completed',...sameRound,'contacts.phone':p.phone},{$set:{'contacts.$.notification':(p.attempts??0)>=4?'failed':'retry','contacts.$.nextAttempt':new Date(Date.now()+3600000)}})}
 }));processed+=candidates.length;if(processed>=limit)break}return processed;
}

// Continue delivery in small, authenticated Vercel invocations. Daily cron
// handles any pending or delayed attempts if a continuation fails.
export async function drainNotifications(d){
 const batch=15;
 const processed=await processNotifications(d,batch);
 if(processed<batch||!process.env.CRON_SECRET)return processed;
 const host=process.env.PUBLIC_SITE_URL||('https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL);
 if(!/^https:\/\/[^/]+/.test(host))return processed;
 try{await fetch(host.replace(/\/$/,'')+'/api/cron/notifications',{method:'POST',headers:{Authorization:'Bearer '+process.env.CRON_SECRET,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000),redirect:'error'})}catch{console.error('Notification continuation deferred to cron')}
 return processed;
}
