import { groupPhotoUrl } from './group-photo-url.mjs';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { createHmac, randomBytes, randomInt, timingSafeEqual, scryptSync } from 'node:crypto';
export const token = () => randomBytes(32).toString('hex');
export const code = () => String(randomInt(100000,1000000));
export function digest(value){if(!process.env.APP_SECRET || process.env.APP_SECRET.length<32) throw new Error('Missing APP_SECRET');return createHmac('sha256',process.env.APP_SECRET).update(String(value)).digest('hex')}
export function equal(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y)}
export function phone(value){const p=parsePhoneNumberFromString(String(value??'').trim(),'TZ');if(!p?.isValid()||!p.country)throw new Error('INVALID_PHONE');return {number:p.number,country:p.country}}
export function checkPassword(password,hash){try{const [salt,expected]=String(hash).split(':');if(!salt||!expected||String(password).length>256)return false;return equal(scryptSync(String(password),salt,64).toString('hex'),expected)}catch{return false}}
export function safeText(value,max=100){return String(value??'').trim().replace(/[\x00-\x1f\x7f]/g,' ').slice(0,max)}
const escapeVCF=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
function fold(line){let out='',len=0;for(const char of line){const bytes=Buffer.byteLength(char);if(len+bytes>75){out+='\r\n ';len=1}out+=char;len+=bytes}return out}
export function contactSuffix(value){const label=safeText(value,60);return !label||['uc','university connection'].includes(label.toLowerCase())?'University Connection':label}
export function makeVcf(c){return c.contacts.map(p=>{const display=[p.name,contactSuffix(c.prefix)].filter(Boolean).join(' ');return ['BEGIN:VCARD','VERSION:3.0',`FN:${escapeVCF(display)}`,`N:${escapeVCF(display)};;;;`,`TEL;TYPE=CELL:${p.phone}`,'END:VCARD'].map(fold).join('\r\n')}).join('\r\n')+'\r\n'}
export function publicCampaign(c){if(!c)return null;return {id:String(c._id),name:c.name,target:c.target,count:c.contacts?.length??c.count??0,status:c.status,allowed:c.allowed,expiresAt:c.expiresAt,completedAt:c.completedAt,downloads:c.downloads??0,profilePhotoUrl:groupPhotoUrl(c)}}
