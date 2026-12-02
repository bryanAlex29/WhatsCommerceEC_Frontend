/** Real web/mobile clients, Nest/Prisma/PG17/Redis7/BullMQ. New containers, simulated email, never DEV. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire,registerHooks} from 'node:module';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import ts from 'typescript';
const backend=fileURLToPath(new URL('../../WhatsCommerceEC_Backend_RecoveryPublish/',import.meta.url));
const web=fileURLToPath(new URL('../../WhatsCommerceEC_Adminweb/',import.meta.url));
const requireBackend=createRequire(path.join(backend,'package.json'));
async function dep(name){const m=await import(pathToFileURL(requireBackend.resolve(name)).href);return {...m.default,...m};}
const compiled=file=>import(pathToFileURL(path.join(backend,'dist',file)).href);
const prefix=`wc-initial-clients-${randomUUID().slice(0,8)}`;const password=randomBytes(32).toString('base64url');const runtimePassword=randomBytes(32).toString('base64url');
const started=[];const pools=[];const clients=[];let app;let redis;let queue;let worker;let hooks;let step='setup';let checks=0;
const check=(ok,label)=>{step=label;assert.ok(ok);checks++;};
const docker=args=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000,env:{...process.env,POSTGRES_PASSWORD:password}}).trim();
function container(suffix,image,port,extra=[]){const name=`${prefix}-${suffix}`;docker(['run','--rm','-d','--name',name,'-p',`127.0.0.1::${port}`,...extra,image]);started.push(name);const binding=/^127\.0\.0\.1:(\d+)$/.exec(docker(['port',name,`${port}/tcp`]));assert.ok(binding);return Number(binding[1]);}
try{
  check(!process.env.DOCKER_HOST&&!process.env.DOCKER_CONTEXT&&!process.env.DOCKER_TLS_VERIFY&&!process.env.DOCKER_CERT_PATH,'local_docker_only');
  const context=JSON.parse(docker(['context','inspect']));check(context.length===1&&/^(npipe:\/\/\/|unix:\/\/\/)/.test(context[0]?.Endpoints?.docker?.Host??''),'local_engine');
  await dep('reflect-metadata');const {Pool}=await dep('pg');const{PrismaPg}=await dep('@prisma/adapter-pg');const{Redis}=await dep('ioredis');const{Test}=await dep('@nestjs/testing');const{Queue,Worker}=await dep('bullmq');
  const{PrismaClient}=await compiled('generated/prisma/client.js');const{hashPassword,AccessTokens}=await compiled('modules/auth/crypto.js');
  const{PrismaIdentityPort,PrismaTenantPort}=await compiled('modules/auth/persistence/adapters.js');const{CompanyCursor}=await compiled('modules/auth/cursor.js');
  const{AuthService}=await compiled('modules/auth/auth.service.js');const{RedisRateLimits}=await compiled('modules/auth/rate-limit.js');const{AuthModule}=await compiled('modules/auth/auth.module.js');const{AuthRuntime}=await compiled('modules/auth/runtime.js');
  const{CompaniesModule}=await compiled('modules/companies/companies.module.js');const{CompaniesRuntime}=await compiled('modules/companies/runtime.js');const{PrismaCompaniesPort}=await compiled('modules/companies/persistence.js');
  const{InitialAccessService}=await compiled('modules/initial-access/service.js');const{InitialAccessCrypto}=await compiled('modules/initial-access/crypto.js');const{PrismaInitialAccessPort,PrismaInitialAccessDeliveryPort}=await compiled('modules/initial-access/persistence.js');const{deliverInitialAccess}=await compiled('modules/initial-access/delivery.js');
  const{authJsonMiddleware}=await compiled('modules/auth/strict-json.js');
  const pgPort=container('pg','postgres:17-alpine',5432,['-e','POSTGRES_PASSWORD']);const redisPort=container('redis','redis:7-alpine',6379);
  const options={host:'127.0.0.1',port:pgPort,database:'postgres',connectionTimeoutMillis:1000,statement_timeout:4000,query_timeout:5000};const admin=new Pool({...options,user:'postgres',password,max:3});pools.push(admin);
  let ready=false;for(let n=0;n<60;n++){try{await admin.query('SELECT 1');ready=true;break;}catch{await delay(250);}}assert.ok(ready);
  for(const file of ['000_roles.sql','001_schema.sql','002_constraints.sql','003_rls.sql','004_auth_context.sql','005_password_recovery.sql','006_companies.sql','008_recovery_steps.sql','009_catalog_schema.sql','010_catalog_access.sql','011_initial_access.sql','012_initial_access_functions.sql','013_initial_access_delivery.sql']){step=file;await admin.query(readFileSync(path.join(backend,'prisma/sql',file),'utf8'));}
  for(const role of ['wc_identity','wc_tenant','wc_platform','wc_delivery'])await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD '${runtimePassword}'`);
  function client(role){const pool=new Pool({...options,user:role,password:runtimePassword,max:3});pools.push(pool);const p=new PrismaClient({adapter:new PrismaPg(pool,{schema:'app_private',onConnectionError:()=>{},onPoolError:()=>{}}),log:[],errorFormat:'minimal'});clients.push(p);return p;}
  const identityClient=client('wc_identity');const tenantClient=client('wc_tenant');const platformClient=client('wc_platform');const deliveryClient=client('wc_delivery');
  redis=new Redis(`redis://127.0.0.1:${redisPort}`,{lazyConnect:true,connectTimeout:3000,commandTimeout:3000,maxRetriesPerRequest:0,enableOfflineQueue:false});redis.on('error',()=>{});await redis.connect();
  const limits=new RedisRateLimits({eval:(script,key,args)=>redis.eval(script,1,key,...args)},randomBytes(32));
  const identity=new PrismaIdentityPort(identityClient,new CompanyCursor(randomBytes(32)));const tenant=new PrismaTenantPort(tenantClient);
  const phc=await hashPassword('SyntheticPlatform!');const uid=randomUUID();await admin.query('INSERT INTO app_private.app_user(id,email_normalized,password_hash) VALUES($1,$2,$3)',[uid,'platform@example.test',phc]);await admin.query('INSERT INTO app_private.platform_admin(user_id) VALUES($1)',[uid]);
  const auth=new AuthService(identity,limits,new AccessTokens(randomBytes(32)),phc);const crypto=new InitialAccessCrypto(randomBytes(32));const initial=new InitialAccessService(new PrismaInitialAccessPort(platformClient,identityClient),limits,crypto,phc);
  const companies=new PrismaCompaniesPort(platformClient,tenantClient,randomBytes(32));
  const module=await Test.createTestingModule({imports:[AuthModule,CompaniesModule]}).overrideProvider(AuthRuntime).useValue({ready:async()=>({service:auth,identity,tenant,initial})}).overrideProvider(CompaniesRuntime).useValue({ready:async()=>companies}).compile();
  app=module.createNestApplication({logger:false,bodyParser:false});app.setGlobalPrefix('api');app.use(authJsonMiddleware(true));await app.listen(0,'127.0.0.1');const origin=await app.getUrl();process.env.EXPO_PUBLIC_API_URL=origin;
  const source=new URL('../src/',import.meta.url).href;
  hooks=registerHooks({resolve(specifier,context,next){if(context.parentURL?.startsWith(source)&&/^\.\.?\//.test(specifier)&&!path.extname(specifier))return next(new URL(`${specifier}.ts`,context.parentURL).href,context);return next(specifier,context);},load(url,context,next){if(url.startsWith(source)&&url.endsWith('.ts'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};return next(url,context);}});
  const{Session}=await import(new URL('../src/auth/session.ts',import.meta.url));const{PlatformSession}=await import(pathToFileURL(path.join(web,'src/lib/platform-session.ts')).href);const{createPlatformTransport}=await import(pathToFileURL(path.join(web,'src/lib/platform-api.ts')).href);
  const platform=new PlatformSession(createPlatformTransport(origin));await platform.login('platform@example.test','SyntheticPlatform!');check(platform.getSnapshot().user?.platformRole==='PLATFORM_ADMIN','web_platform_login');
  await platform.register({tradeName:'Synthetic initial clients',legalName:'Synthetic only',ruc:'7700000000001',taxAddress:'Synthetic only',contactEmail:'contact@example.test',contactPhone:'+593999999999'});const cid=platform.getSnapshot().selected?.id;check(cid,'web_register_pending');
  await platform.prepareInitialAccess('initial@example.test');check(platform.getSnapshot().outcome==='success','web_prepare_actual_api');check(platform.getSnapshot().selected.status==='PENDING_ACTIVATION','prepare_not_activate');
  const delivery=new PrismaInitialAccessDeliveryPort(deliveryClient);const reference=(await delivery.pending())[0];check(reference,'outbox_reference');
  let delivered=null;let mailCount=0;const connection={host:'127.0.0.1',port:redisPort};const queueName='wc-initial-isolated';
  queue=new Queue(queueName,{connection});worker=new Worker(queueName,job=>deliverInitialAccess(job.data.id,delivery,crypto,{send:async(email,temporary)=>{mailCount++;delivered={email,temporary};return true;}}),{connection,concurrency:1});worker.on('error',()=>{});await worker.waitUntilReady();
  await queue.add('deliver',{id:reference},{removeOnComplete:true});
  for(let n=0;n<100&&!delivered;n++)await delay(50);
  check(delivered?.email==='initial@example.test','bullmq_reference_worker_simulated_email');
  check(!JSON.stringify((await queue.getJobs(['waiting','active','completed'])).map(j=>j.data)).includes(delivered.temporary),'queue_no_secret_payload');
  let saved=null;let writes=0;const mobile=new Session({read:async()=>saved,write:async value=>{writes++;saved=value;},clear:async()=>{saved=null;}});
  await mobile.login(delivered.email,delivered.temporary);check(mobile.getSnapshot().initialRequired&&!mobile.getSnapshot().user&&saved===null&&writes===0,'mobile_real_restricted_login_memory_only');
  check(!JSON.stringify(mobile.getSnapshot()).includes(delivered.temporary),'mobile_snapshot_no_secret');
  await mobile.completeInitial('SyntheticFinal!','SyntheticFinal!');check(!mobile.getSnapshot().initialRequired&&!mobile.getSnapshot().user,'mobile_complete_requires_login');
  await mobile.login('initial@example.test','SyntheticFinal!');check(mobile.getSnapshot().user&&mobile.getSnapshot().companies.length===1,'mobile_final_login_membership');
  await mobile.selectCompany(cid);check(mobile.getSnapshot().company?.id===cid&&mobile.getSnapshot().company?.status==='ACTIVE','mobile_active_company');
  await platform.selectCompany(cid);check(platform.getSnapshot().selected?.status==='ACTIVE','web_reads_automatic_activation');
  await mobile.logout();await platform.logout();check(saved===null,'clients_logout');
  check(mailCount===1,'one_transport_call');
  // A private Redis quota namespace and synthetic key do not affect other fixtures.
  for(let i=0;i<10;i++)await limits.consume('initial-change-ip','synthetic-quota');let blocked=false;try{await limits.consume('initial-change-ip','synthetic-quota');}catch(error){blocked=error.code==='RATE_LIMITED';}check(blocked,'initial_change_real_redis_limit');
  console.log(`INITIAL_CLIENTS_ISOLATED_OK checks=${checks}; actual mobile/web TS+Nest+PG17+Redis7+BullMQ, simulated email, no DEV/native device.`);
}catch{console.error(`INITIAL_CLIENTS_ISOLATED_FAILED step=${step}; sanitized.`);process.exitCode=1;}
finally{await worker?.close().catch(()=>{});await queue?.close().catch(()=>{});await app?.close().catch(()=>{});hooks?.deregister();redis?.disconnect();await Promise.allSettled(clients.map(c=>c.$disconnect()));await Promise.allSettled(pools.map(p=>p.end()));for(const name of started.reverse())try{docker(['stop','--time','2',name]);}catch{process.exitCode=1;}}
