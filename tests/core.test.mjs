import test from 'node:test';import assert from 'node:assert/strict';import {phone,makeVcf,digest,checkPassword} from '../lib/core.mjs';import {scryptSync} from 'node:crypto';
test('normalize Tanzanian number and reject invalid numbers',()=>{assert.equal(phone('0712345678').number,'+255712345678');assert.throws(()=>phone('3333333333333333333'))});
test('safe VCF serializes contact suffix and escapes fields',()=>{const out=makeVcf({prefix:'UC',numbering:true,contacts:[{name:'Amina, Jane; \\test',phone:'+255712345678'}]});assert.ok(out.includes('FN:Amina\\, Jane\\; \\\\test University Connection'));assert.ok(out.includes('TEL;TYPE=CELL:+255712345678'));assert.ok(out.endsWith('END:VCARD\r\n'));});
test('password uses scrypt hash and HMAC uses secret',()=>{const hash='salt:'+scryptSync('unique-password','salt',64).toString('hex');assert.equal(checkPassword('unique-password',hash),true);assert.equal(checkPassword('incorrect',hash),false);process.env.APP_SECRET='a'.repeat(64);assert.equal(digest('sample').length,64)});

test('campaign export includes every verified participant as a separate vCard',()=>{
 const campaign={prefix:'UC',numbering:true,contacts:[
  {name:'Amina',phone:'+255700000001'},
  {name:'Eric',phone:'+255700000002'},
  {name:'Juma',phone:'+255700000003'}]};
 const vcf=makeVcf(campaign);
 assert.equal(vcf.match(/^BEGIN:VCARD\r?$/gm).length,3);
 assert.equal(vcf.match(/^END:VCARD\r?$/gm).length,3);
 for(const person of campaign.contacts){
  assert.ok(vcf.includes('TEL;TYPE=CELL:'+person.phone+'\r\n'));
  assert.ok(vcf.includes('FN:'+person.name+' University Connection\r\n'));
 }
 assert.ok(vcf.includes('END:VCARD\r\nBEGIN:VCARD\r\n'));
});

test('legacy numbered campaigns export unnumbered names and preserve custom suffixes',()=>{
 const contact={name:'Daudi',phone:'+255700000001'};
 const standard=makeVcf({prefix:'UC',numbering:true,contacts:[contact]});
 assert.ok(standard.includes('FN:Daudi University Connection\r\n'));
 assert.equal(standard.split('\r\n').find(x=>x.startsWith('FN:')),'FN:Daudi University Connection');
 const custom=makeVcf({prefix:'Campus Friends',numbering:true,contacts:[contact]});
 assert.ok(custom.includes('FN:Daudi Campus Friends\r\n'));
});
