/** Real mobile TS/Nest/Prisma/PG17/Redis7. Disposable synthetic data, no native UI/DEV/email. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire,registerHooks} from 'node:module';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import ts from 'typescript';
const backend=process.env.BACKEND_DIR||fileURLToPath(new URL('../../WhatsCommerceEC_Backend_RecoveryPublish/',import.meta.url));
const requireBackend=createRequire(path.join(backend,'package.json'));
async function dependency(name){const m=await import(pathToFileURL(requireBackend.resolve(name)).href);return{...m.default,...m};}
const compiled=file=>import(pathToFileURL(path.join(backend,'dist',file)).href);
const password=randomBytes(32).toString('base64url');const runtimePassword=randomBytes(32).toString('base64url');const prefix=`wc-company-entry-${randomUUID().slice(0,8)}`;
const started=[];const pools=[];const clients=[];let app;let redis;let hooks;let step='setup';let checks=0;
const check=(ok,label)=>{step=label;assert.ok(ok);checks++;};
const docker=args=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000,env:{...process.env,POSTGRES_PASSWORD:password}}).trim();
function container(suffix,image,port,extra=[]){const name=`${prefix}-${suffix}`;docker(['run','--rm','-d','--name',name,'-p',`127.0.0.1::${port}`,...extra,image]);started.push(name);const binding=/^127\.0\.0\.1:(\d+)$/.exec(docker(['port',name,`${port}/tcp`]));assert.ok(binding);return Number(binding[1]);}
try{
  process.env.NODE_ENV='test';check(!process.env.DOCKER_HOST&&!process.env.DOCKER_CONTEXT&&!process.env.DOCKER_TLS_VERIFY&&!process.env.DOCKER_CERT_PATH,'local_docker_only');
  const context=JSON.parse(docker(['context','inspect']));check(context.length===1&&/^(npipe:\/\/\/|unix:\/\/\/)/.test(context[0]?.Endpoints?.docker?.Host??''),'local_engine');
  await dependency('reflect-metadata');const{Pool}=await dependency('pg');const{PrismaPg}=await dependency('@prisma/adapter-pg');const{Redis}=await dependency('ioredis');const{Test}=await dependency('@nestjs/testing');
  const{PrismaClient}=await compiled('generated/prisma/client.js');const{hashPassword,AccessTokens}=await compiled('modules/auth/crypto.js');const{CompanyCursor}=await compiled('modules/auth/cursor.js');
  const{PrismaIdentityPort,PrismaTenantPort}=await compiled('modules/auth/persistence/adapters.js');const{AuthService}=await compiled('modules/auth/auth.service.js');const{RedisRateLimits}=await compiled('modules/auth/rate-limit.js');
  const{AuthRuntime}=await compiled('modules/auth/runtime.js');const{AuthModule}=await compiled('modules/auth/auth.module.js');const{authJsonMiddleware}=await compiled('modules/auth/strict-json.js');
  const pgPort=container('pg','postgres:17-alpine',5432,['-e','POSTGRES_PASSWORD']);const redisPort=container('redis','redis:7-alpine',6379);
  const options={host:'127.0.0.1',port:pgPort,database:'postgres',connectionTimeoutMillis:1000,statement_timeout:4000,query_timeout:5000};const admin=new Pool({...options,user:'postgres',password,max:2});pools.push(admin);
  step='ready';let ready=false;for(let n=0;n<60;n++){try{await admin.query('SELECT 1');ready=true;break;}catch{await delay(250);}}assert.ok(ready);
  for(const file of ['000_roles.sql','001_schema.sql','002_constraints.sql','003_rls.sql','004_auth_context.sql','005_password_recovery.sql','006_companies.sql','008_recovery_steps.sql']){step=file;await admin.query(readFileSync(path.join(backend,'prisma/sql',file),'utf8'));}
  for(const role of ['wc_identity','wc_tenant'])await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD '${runtimePassword}'`);
  function client(role){const pool=new Pool({...options,user:role,password:runtimePassword,max:3});pools.push(pool);const p=new PrismaClient({adapter:new PrismaPg(pool,{schema:'app_private',onConnectionError:()=>{},onPoolError:()=>{}}),log:[],errorFormat:'minimal'});clients.push(p);return p;}
  redis=new Redis(`redis://127.0.0.1:${redisPort}`,{lazyConnect:true,connectTimeout:3000,commandTimeout:3000,maxRetriesPerRequest:0,enableOfflineQueue:false});redis.on('error',()=>{});await redis.connect();
  const limits=new RedisRateLimits({eval:(script,key,args)=>redis.eval(script,1,key,...args)},randomBytes(32));const identity=new PrismaIdentityPort(client('wc_identity'),new CompanyCursor(randomBytes(32)));const tenant=new PrismaTenantPort(client('wc_tenant'));
  const uid=randomUUID();const c1=randomUUID();const c2=randomUUID();const email='synthetic-entry@example.test';const secret='SyntheticPassword!';const phc=await hashPassword(secret);
  await admin.query('INSERT INTO app_private.app_user(id,email_normalized,password_hash) VALUES($1,$2,$3)',[uid,email,phc]);
  for(const[cid,ruc,name]of[[c1,'7600000000001','Synthetic first'],[c2,'7600000000002','Synthetic second']])await admin.query("INSERT INTO app_private.company(id,trade_name,legal_name,ruc,tax_address,contact_email,contact_phone,status,activated_at,created_at,updated_at) VALUES($1,$2,'Synthetic Legal',$3,'Synthetic Address','synthetic@example.test','+593999999999','ACTIVE',statement_timestamp(),statement_timestamp(),statement_timestamp())",[cid,name,ruc]);
  const membership=async cid=>admin.query("INSERT INTO app_private.membership(id,user_id,company_id,role) VALUES($1,$2,$3,'SELLER')",[randomUUID(),uid,cid]);await membership(c1);
  const service=new AuthService(identity,limits,new AccessTokens(randomBytes(32)),phc);
  const module=await Test.createTestingModule({imports:[AuthModule]}).overrideProvider(AuthRuntime).useValue({ready:async()=>({service,identity,tenant})}).compile();
  app=module.createNestApplication({logger:false,bodyParser:false});app.setGlobalPrefix('api');app.use(authJsonMiddleware(true));await app.listen(0,'127.0.0.1');process.env.EXPO_PUBLIC_API_URL=await app.getUrl();
  const source=new URL('../src/',import.meta.url).href;
  hooks=registerHooks({resolve(specifier,context,next){if(context.parentURL?.startsWith(source)&&/^\.\.?\//.test(specifier)&&!path.extname(specifier))return next(new URL(`${specifier}.ts`,context.parentURL).href,context);return next(specifier,context);},load(url,context,next){if(url.startsWith(source)&&url.endsWith('.ts'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};return next(url,context);}});
  const{Session}=await import(new URL('../src/auth/session.ts',import.meta.url));const{companyEntry}=await import(new URL('../src/auth/company-entry.ts',import.meta.url));
  let saved=null;const session=new Session({read:async()=>saved,write:async v=>{saved=v;},clear:async()=>{saved=null;}});
  await session.login(email,secret);check(companyEntry(session.getSnapshot())==='single','single_membership_real');
  await session.selectCompany(c1);check(session.getSnapshot().company?.id===c1,'authorized_context');check(session.getSnapshot().company?.representation==='BASIC'&&!('ruc'in session.getSnapshot().company),'seller_no_fiscal');
  let denied=false;try{await session.get(`/companies/${c2}`);}catch(error){denied=error.code==='RESOURCE_NOT_FOUND';}check(denied,'unlinked_company_denied');
  await membership(c2);await session.focus();check(companyEntry(session.getSnapshot())==='multiple','discover_second_membership_on_focus');check(session.getSnapshot().company?.id===c1,'revalidate_selected_context');
  await admin.query('DELETE FROM app_private.membership WHERE user_id=$1 AND company_id=$2',[uid,c1]);await session.focus();check(companyEntry(session.getSnapshot())==='single'&&session.getSnapshot().company===null,'remove_old_context_before_single_new');
  await session.selectCompany(c2);check(session.getSnapshot().company?.id===c2,'new_single_authorized');
  await admin.query("UPDATE app_private.company SET status='SUSPENDED',updated_at=clock_timestamp() WHERE id=$1",[c2]);await session.focus();check(session.getSnapshot().company===null&&session.getSnapshot().user?.id===uid,'suspended_context_cleared_identity_preserved');
  await admin.query('DELETE FROM app_private.membership WHERE user_id=$1',[uid]);await session.focus();check(companyEntry(session.getSnapshot())==='empty'&&session.getSnapshot().company===null,'zero_memberships');
  await session.logout();check(session.getSnapshot().user===null&&saved===null,'logout_clears_context_and_storage');
  console.log(`COMPANY_ENTRY_ISOLATED_OK checks=${checks}; real mobile TS/Nest/Prisma/PG17/Redis7; no DEV/native UI/email.`);
}catch{console.error(`COMPANY_ENTRY_ISOLATED_FAILED step=${step}; sanitized.`);process.exitCode=1;}
finally{
  await app?.close().catch(()=>{process.exitCode=1;});hooks?.deregister();redis?.disconnect();await Promise.allSettled(clients.map(c=>c.$disconnect()));await Promise.allSettled(pools.map(p=>p.end()));
  for(const name of started.reverse())try{docker(['stop','--time','2',name]);}catch{console.error('COMPANY_ENTRY_CLEANUP_FAILED');process.exitCode=1;}
}
