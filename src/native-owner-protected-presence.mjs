// One shared, deny-by-default owner-presence contract for platform-installed
// Windows Hello and Linux Polkit helpers. Does NOT authorize tools/OS privilege.
// The provided native runner MUST be independently installed, root/admin
// protected, exact-source pinned, and must have actually obtained OS consent.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {isProxy} from 'node:util/types';

const HEX64=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function exact(value,fields){
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value))
    ||Reflect.ownKeys(value).length!==fields.length)return null;
  const out=Object.create(null);
  for(const field of fields){
    const d=Object.getOwnPropertyDescriptor(value,field);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;
    out[field]=d.value;
  }
  return out;
}
function snapshot(s){
  if(!s||typeof s!=='object'||Array.isArray(s)||isProxy(s))return null;
  const out=Object.create(null);
  for(const name of ['ownerSidHash','osSessionId','seatId','displayId','sessionType']){
    const d=Object.getOwnPropertyDescriptor(s,name);
    if(!d||!Object.hasOwn(d,'value')||typeof d.value!=='string')return null;
    out[name]=d.value;
  }
  if(!HEX64.test(out.ownerSidHash)||!ID.test(out.osSessionId)
    ||!ID.test(out.seatId)||out.displayId.length>128
    ||out.displayId.length===0
    ||!['x11','wayland','windows'].includes(out.sessionType))return null;
  return out;
}
function same(a,b){
  return !!a&&!!b&&['ownerSidHash','osSessionId','seatId','displayId',
    'sessionType'].every(k=>a[k]===b[k]);
}
function verifiedReceipt(v,digest,expectedUid,expectedOsSessionId){
  const fields=expectedUid===null?['approved','digest']:
    ['approved','digest','ownerUid','osSessionId'];
  const r=exact(v,fields);
  if(!r||r.approved!==true||typeof r.digest!=='string'
    ||!HEX64.test(r.digest)
    ||(expectedUid!==null&&(r.ownerUid!==expectedUid
      ||r.osSessionId!==expectedOsSessionId)))return false;
  return timingSafeEqual(Buffer.from(r.digest,'hex'),Buffer.from(digest,'hex'));
}
export function createProtectedOwnerPresence({
  getOwnerSessionSnapshot,runProtectedNativeConfirmation,
  now=Date.now,maxDurationMs=120000
}={}){
  if(typeof getOwnerSessionSnapshot!=='function'
    ||typeof runProtectedNativeConfirmation!=='function'
    ||typeof now!=='function'||!Number.isSafeInteger(maxDurationMs)
    ||maxDurationMs<5000||maxDurationMs>120000)
    throw new TypeError('NATIVE_PROTECTED_OWNER_BACKEND_REQUIRED');
  async function requestConsent(value){
    try{
      const r=exact(value,['title','message','expectedOwnerSidHash',
        'expectedOsSessionId','expectedOwnerUid']);
      if(!r||typeof r.title!=='string'||r.title.length<1||r.title.length>120
        ||/[\u0000-\u001f\u007f]/.test(r.title)
        ||typeof r.message!=='string'||r.message.length<1
        ||r.message.length>4300||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(r.message)
        ||!HEX64.test(r.expectedOwnerSidHash)
        ||!ID.test(r.expectedOsSessionId)
        ||!(r.expectedOwnerUid===null
          ||(Number.isSafeInteger(r.expectedOwnerUid)
            &&r.expectedOwnerUid>=1000)))return false;
      const t0=now();
      if(!Number.isSafeInteger(t0)||t0<0)return false;
      const before=snapshot(await getOwnerSessionSnapshot());
      if(!before||before.ownerSidHash!==r.expectedOwnerSidHash
        ||before.osSessionId!==r.expectedOsSessionId)return false;
      // Exact native approved scope, session and fresh owner challenge
      // are presented via OS-owned UI; no caller-visible MCP payload is used.
      const display=r.title+'\n'+r.message
        +'\n\nOne-time owner challenge: '+randomBytes(16).toString('hex');
      if(Buffer.byteLength(display,'utf8')>5000)return false;
      const digest=createHash('sha256').update(display).digest('hex');
      const reply=await runProtectedNativeConfirmation(Object.freeze({
        message:display,digest,expectedOwnerUid:r.expectedOwnerUid,
        expectedOwnerSidHash:r.expectedOwnerSidHash,
        expectedOsSessionId:r.expectedOsSessionId
      }));
      if(!verifiedReceipt(reply,digest,r.expectedOwnerUid,r.expectedOsSessionId))return false;
      const t1=now();
      if(!Number.isSafeInteger(t1)||t1<t0||t1-t0>maxDurationMs)
        return false;
      const after=snapshot(await getOwnerSessionSnapshot());
      return same(before,after);
    }catch{return false;}
  }
  return Object.freeze({requestConsent});
}
