import test from 'node:test';
import assert from 'node:assert/strict';
import {formatOtpMessage} from '../lib/messages.mjs';
test('English WhatsApp OTP uses five vertically separated paragraphs',()=>{
 const message=formatOtpMessage('482913','en','member');
 assert.deepEqual(message.split('\n\n'),['*University Connection — Verification*','Your verification code is: *482913*','This code expires in 5 minutes.','Do not share this code with anyone.','Thank you for joining University Connection.']);
});
test('Tanzanian Swahili and admin OTP also use vertical formatting',()=>{
 const message=formatOtpMessage('482913','sw','admin');
 assert.equal(message.split('\n\n').length,5);
 assert.ok(message.includes('Admin Verification'));
 assert.ok(message.includes('Code yako ya verification ni: *482913*'));
});
