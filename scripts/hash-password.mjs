import {randomBytes,scryptSync} from 'node:crypto';
let password='';for await (const data of process.stdin)password+=data;password=password.trim();if(password.length<12)throw Error('Use a password of at least 12 characters');const salt=randomBytes(32).toString('hex');console.log(`${salt}:${scryptSync(password,salt,64).toString('hex')}`);
