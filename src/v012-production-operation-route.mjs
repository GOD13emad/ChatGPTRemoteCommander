// Pure, no-grant route identity preparation for production direct tools.
// Authorization remains exclusively with the native J01/Worker authority.
// This module does NOT deploy a production bootstrap or trust caller identity.
import {createHash,randomBytes} from 'node:crypto';
import {normalizeV2Route} from './v2-routing-contract.mjs';

const TOKEN=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const TOOL=/^[a-z][a-z0-9_]{0,79}$/;
const fail=code=>{throw Object.assign(new Error(code),{code});};
const category=tool=>{
 if(tool.startsWith('gui_'))return Object.freeze({kind:'desktop-seat',id:'current-owner'});
 if(tool.startsWith('browser_'))return Object.freeze({kind:'browser-target',id:'owner-browser'});
 // Files, shell, system and other non-GUI direct actions use Core effect;
 // workflow root operations need a separately enrolled canonical root.
 if(tool.startsWith('workflow_'))return null;
 return Object.freeze({kind:'host-shell',id:'core-direct'});
};
export function createV012OwnerProductionOperationRoute({
 catalog,isMutation,entropy=()=>randomBytes(16)
}={}){
 if(!Array.isArray(catalog)||catalog.length===0||catalog.length>512
   ||typeof isMutation!=='function'||typeof entropy!=='function')
   fail('RC012_PRODUCTION_ROUTE_BOOTSTRAP_REQUIRED');
 const tools=new Set();
 for(const item of catalog){
  const name=item?.name;
  if(typeof name!=='string'||!TOOL.test(name)||tools.has(name))
    fail('RC012_PRODUCTION_ROUTE_CATALOG_INVALID');
  tools.add(name);
 }
 return function makeRoute({nativeRoute,ownerContext,tool,arguments:args}={}){
  const native=normalizeV2Route(nativeRoute);
  if(!ownerContext||ownerContext.source!=='native-owner-attested'
    ||ownerContext.hostId!==native.hostId
    ||ownerContext.profileId!==native.profileId
    ||ownerContext.principalId!==native.principalId
    ||ownerContext.conversationId!==native.conversationId
    ||typeof ownerContext.bindingId!=='string'
    ||!/^[a-f0-9]{32,64}$/.test(ownerContext.bindingId)
    ||typeof ownerContext.expiresAtMs!=='number'
    ||ownerContext.expiresAtMs<=Date.now())
    fail('RC012_PRODUCTION_ROUTE_NATIVE_OWNER_REQUIRED');
  if(typeof tool!=='string'||!tools.has(tool))
    fail('RC012_PRODUCTION_ROUTE_TOOL_NOT_INSTALLED');
  if(!args||typeof args!=='object'||Array.isArray(args))
    fail('RC012_PRODUCTION_ROUTE_ARGUMENTS_REQUIRED');
  const target=category(tool);
  if(!target)fail('RC012_PRODUCTION_WORKFLOW_ROOT_NOT_ENROLLED');
  let operationId;
  if(isMutation(tool)===true){
   const id=args.requestId;
   if(typeof id!=='string'||!TOKEN.test(id))
    fail('RC012_PRODUCTION_MUTATION_ID_REQUIRED');
   // Scoped to native epoch AND tool; an equal requestId on two tools must
   // not alias the same idempotency/operation receipt.
   const digest=createHash('sha256').update(JSON.stringify([
    1,native.hostId,native.principalId,native.profileId,
    native.conversationId,ownerContext.bindingId,tool,id
   ])).digest('hex');
   operationId='op-'+digest.slice(0,48);
  }else{
   const bytes=entropy();
   if(!Buffer.isBuffer(bytes)||bytes.length!==16)
    fail('RC012_PRODUCTION_ENTROPY_REQUIRED');
   operationId='op-'+bytes.toString('hex');
  }
  return normalizeV2Route({
   hostId:native.hostId,principalId:native.principalId,
   profileId:native.profileId,conversationId:native.conversationId,
   operationId,target
  });
 };
}
