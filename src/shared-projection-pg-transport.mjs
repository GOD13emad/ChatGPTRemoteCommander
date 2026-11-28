// Optional Linux reference transport using the native, owner-provisioned libpq client.
// Trusted local configuration only. No shell, service discovery, implicit credentials or MCP route.
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
function fail(code){throw Error(code);}
function file(value,privateKey=false){
  if(typeof value!=='string'||!path.isAbsolute(value)||value.includes('\0'))fail('PG_TRANSPORT_PATH_INVALID');
  const st=fs.lstatSync(value);
  if(!st.isFile()||st.isSymbolicLink()||fs.realpathSync(value)!==path.normalize(value))fail('PG_TRANSPORT_PATH_INVALID');
  if(privateKey&&(st.uid!==process.getuid()||(st.mode&0o077)!==0))fail('PG_TRANSPORT_KEY_PERMISSIONS');
  return value;
}
function ident(value){if(typeof value!=='string'||!/^[a-z][a-z0-9_]{0,62}$/.test(value))fail('PG_TRANSPORT_IDENTIFIER_INVALID');return value;}
function stream(value){if(typeof value!=='string'||!UUID.test(value))fail('PG_TRANSPORT_EVENT_INVALID');return value;}
export function createPgCertificateTransport(config){
  if(process.platform!=='linux'||!config||Object.getPrototypeOf(config)!==Object.prototype)fail('PG_TRANSPORT_CONFIG_INVALID');
  const {psql,host,port,database,user,ca,cert,key,libraryDirectory}=config;
  if(typeof host!=='string'||host.length>253||!host.split('.').every(x=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(x))||
    !Number.isSafeInteger(port)||port<1||port>65535)fail('PG_TRANSPORT_ENDPOINT_INVALID');
  ident(database);ident(user);file(psql);file(ca);file(cert);file(key,true);
  fs.accessSync(psql,fs.constants.X_OK);
  const env={LC_ALL:'C',PATH:'/usr/bin:/bin',PGHOST:host,PGPORT:String(port),PGDATABASE:database,PGUSER:user,
    PGSSLMODE:'verify-full',PGSSLROOTCERT:ca,PGSSLCERT:cert,PGSSLKEY:key,PGSSLCERTMODE:'require',
    PGSSLMINPROTOCOLVERSION:'TLSv1.2',PGGSSENCMODE:'disable',PGPASSFILE:'/dev/null',
    PGCONNECT_TIMEOUT:'3',PGOPTIONS:'-c statement_timeout=5000 -c idle_in_transaction_session_timeout=5000'};
  if(libraryDirectory!==undefined){
    if(typeof libraryDirectory!=='string'||!path.isAbsolute(libraryDirectory)||fs.realpathSync(libraryDirectory)!==path.normalize(libraryDirectory)||!fs.statSync(libraryDirectory).isDirectory())fail('PG_TRANSPORT_PATH_INVALID');
    env.LD_LIBRARY_PATH=libraryDirectory;
  }
  async function query(sql){
    try{
      const {stdout}=await exec(psql,['-X','-w','-Atq','-v','ON_ERROR_STOP=1','-c',sql],{env,timeout:10000,maxBuffer:16384,encoding:'utf8'});
      return stdout.trimEnd();
    }catch{fail('PG_TRANSPORT_QUERY_FAILED');}
  }
  return Object.freeze({
    async checkpoint(id){
      const result=await query(`SELECT seq,COALESCE(commitment,'') FROM rc_projection.checkpoint('${stream(id)}')`);
      const m=/^(0|[1-9][0-9]*)\|([0-9a-f]{64})?$/.exec(result);
      if(!m||!Number.isSafeInteger(Number(m[1]))||(m[1]==='0')!==!m[2])fail('PG_TRANSPORT_RESPONSE_INVALID');
      return {seq:Number(m[1]),commitment:m[2]||null};
    },
    async ingest(event){
      if(!event||Object.getPrototypeOf(event)!==Object.prototype||!Number.isSafeInteger(event.seq)||event.seq<1||typeof event.commitment!=='string'||!HEX.test(event.commitment))fail('PG_TRANSPORT_EVENT_INVALID');
      const result=await query(`SELECT rc_projection.ingest('${stream(event.streamId)}',${event.seq},'${event.commitment}')`);
      if(result!=='INSERTED'&&result!=='REPLAY')fail('PG_TRANSPORT_RESPONSE_INVALID');
      return result;
    },
    async probe(){
      const result=await query("SELECT session_user,ssl,version,client_dn IS NOT NULL FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()");
      const [principal,ssl,version,client]=result.split('|');
      if(principal!==user||ssl!=='t'||!['TLSv1.2','TLSv1.3'].includes(version)||client!=='t')fail('PG_TRANSPORT_IDENTITY_INVALID');
      return {principal,tls:version,clientCertificate:true};
    }
  });
}
