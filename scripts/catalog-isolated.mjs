/** Actual mobile TS/client/Session/CatalogStore + Nest/JWT/Prisma/PG17/Redis7, no native UI/DEV. */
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
const password=randomBytes(32).toString('base64url');const runtimePassword=randomBytes(32).toString('base64url');const prefix=`wc-catalog-mobile-${randomUUID().slice(0,8)}`;
const started=[];const pools=[];const clients=[];const disconnects=[];let app;let redis;let hooks;let step='setup';let checks=0;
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
  const{CatalogModule}=await compiled('modules/catalog/catalog.module.js');const{CatalogRuntime}=await compiled('modules/catalog/runtime.js');const{PrismaCatalogPort}=await compiled('modules/catalog/persistence.js');
  const pgPort=container('pg','postgres:17-alpine',5432,['-e','POSTGRES_PASSWORD']);const redisPort=container('redis','redis:7-alpine',6379);
  const options={host:'127.0.0.1',port:pgPort,database:'postgres',connectionTimeoutMillis:1000,statement_timeout:4000,query_timeout:5000};const admin=new Pool({...options,user:'postgres',password,max:3});pools.push(admin);
  step='ready';let ready=false;for(let n=0;n<60;n++){try{await admin.query('SELECT 1');ready=true;break;}catch{await delay(250);}}assert.ok(ready);
  for(const file of ['000_roles.sql','001_schema.sql','002_constraints.sql','003_rls.sql','004_auth_context.sql','005_password_recovery.sql','006_companies.sql','008_recovery_steps.sql','009_catalog_schema.sql','010_catalog_access.sql']){step=file;await admin.query(readFileSync(path.join(backend,'prisma/sql',file),'utf8'));}
  for(const role of ['wc_identity','wc_tenant'])await admin.query(`ALTER ROLE ${role} LOGIN PASSWORD '${runtimePassword}'`);
  function client(role){const pool=new Pool({...options,user:role,password:runtimePassword,max:3});pools.push(pool);const p=new PrismaClient({adapter:new PrismaPg(pool,{schema:'app_private',onConnectionError:()=>{},onPoolError:()=>{}}),log:[],errorFormat:'minimal'});clients.push(p);return p;}
  redis=new Redis(`redis://127.0.0.1:${redisPort}`,{lazyConnect:true,connectTimeout:3000,commandTimeout:3000,maxRetriesPerRequest:0,enableOfflineQueue:false});redis.on('error',()=>{});await redis.connect();
  const limits=new RedisRateLimits({eval:(script,key,args)=>redis.eval(script,1,key,...args)},randomBytes(32));const identity=new PrismaIdentityPort(client('wc_identity'),new CompanyCursor(randomBytes(32)));const tenantClient=client('wc_tenant');const tenant=new PrismaTenantPort(tenantClient);
  const c1=randomUUID();const c2=randomUUID();const uid=randomUUID();const sellerUid=randomUUID();const secret='SyntheticPassword!';const phc=await hashPassword(secret);
  for(const[id,email]of[[uid,'catalog-admin@example.test'],[sellerUid,'catalog-seller@example.test']])await admin.query('INSERT INTO app_private.app_user(id,email_normalized,password_hash) VALUES($1,$2,$3)',[id,email,phc]);
  for(const[cid,ruc]of[[c1,'7500000000001'],[c2,'7500000000002']])await admin.query("INSERT INTO app_private.company(id,trade_name,legal_name,ruc,tax_address,contact_email,contact_phone,status,activated_at) VALUES($1,'Synthetic','Synthetic',$2,'Synthetic','synthetic@example.test','+593999999999','ACTIVE',clock_timestamp())",[cid,ruc]);
  for(const[user,cid,role]of[[uid,c1,'COMPANY_ADMIN'],[uid,c2,'COMPANY_ADMIN'],[sellerUid,c1,'SELLER']])await admin.query('INSERT INTO app_private.membership(id,user_id,company_id,role) VALUES($1,$2,$3,$4)',[randomUUID(),user,cid,role]);
  const service=new AuthService(identity,limits,new AccessTokens(randomBytes(32)),phc);const port=new PrismaCatalogPort(tenantClient,randomBytes(32));
  const module=await Test.createTestingModule({imports:[AuthModule,CatalogModule]}).overrideProvider(AuthRuntime).useValue({ready:async()=>({service,identity,tenant})}).overrideProvider(CatalogRuntime).useValue({ready:async()=>port}).compile();
  app=module.createNestApplication({logger:false,bodyParser:false});app.setGlobalPrefix('api');app.use(authJsonMiddleware(true));await app.listen(0,'127.0.0.1');process.env.EXPO_PUBLIC_API_URL=await app.getUrl();
  const source=new URL('../src/',import.meta.url).href;
  hooks=registerHooks({resolve(specifier,context,next){if(context.parentURL?.startsWith(source)&&/^\.\.?\//.test(specifier)&&!path.extname(specifier))return next(new URL(`${specifier}.ts`,context.parentURL).href,context);return next(specifier,context);},load(url,context,next){if(url.startsWith(source)&&url.endsWith('.ts'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};return next(url,context);}});
  const{Session}=await import(new URL('../src/auth/session.ts',import.meta.url));const{CatalogStore}=await import(new URL('../src/catalog/store.ts',import.meta.url));const{request,NetworkError,ApiError}=await import(new URL('../src/api/client.ts',import.meta.url));
  let loseResponse=false;let productPosts=0;
  const transport=async(path,options)=>{const productPost=options?.method==='POST'&&path.endsWith('/products');if(productPost)productPosts++;const value=await request(path,options);if(loseResponse&&productPost){loseResponse=false;throw new NetworkError();}return value;};
  const memory=()=>{let saved=null;return{read:async()=>saved,write:async value=>{saved=value;},clear:async()=>{saved=null;}};};
  const session=new Session(memory(),transport);await session.login('catalog-admin@example.test',secret);await session.selectCompany(c1);
  const store=new CatalogStore(session);disconnects.push(store.connect());check(store.getSnapshot().canEdit,'admin_context_real');
  const cat=await store.saveCategory('Synthetic category');check(cat?.companyId===c1,'create_category_real201');
  check((await store.saveCategory('Renamed category',cat.id))?.name==='Renamed category','patch_category_real');
  await store.loadCategories();check(store.getSnapshot().categories[0]?.id===cat.id,'categories_contract_real');
  const input={name:'Synthetic product',code:'SKU',categoryId:cat.id,price:'0.10',description:null};
  const p=await store.saveProduct(input);check(p?.companyId===c1&&p.price==='0.10','create_product_real201_decimal_text');
  await store.loadDetail(p.id);check(store.getSnapshot().detail?.id===p.id,'detail_real');
  check((await store.saveProduct({...input,price:'0.01',description:'Changed'},p.id))?.price==='0.01','patch_product_real');
  check(await store.saveProduct(input)===null&&store.getSnapshot().message.includes('código'),'duplicate409_no_false_success');
  check(!store.getSnapshot().uncertain,'duplicate_not_uncertain');
  check((await store.deactivate(p.id))?.isActive===false,'deactivate_real');
  await store.loadProducts();check(store.getSnapshot().products.length===0,'active_excludes_deactivated');
  await store.loadProducts({q:'',categoryId:null,status:'inactive'});check(store.getSnapshot().products[0]?.id===p.id,'inactive_query_real');
  const seller=new Session(memory());await seller.login('catalog-seller@example.test',secret);await seller.selectCompany(c1);const sellerStore=new CatalogStore(seller);disconnects.push(sellerStore.connect());
  await sellerStore.loadDetail(p.id);check(sellerStore.getSnapshot().detail?.id===p.id&&!sellerStore.getSnapshot().canEdit,'seller_read_real');
  check(await sellerStore.saveProduct(input)===null,'seller_local_write_hidden');
  let forbidden=false;try{await seller.companyRequest(seller.companyContext(),'/products','POST',input);}catch(error){forbidden=error instanceof ApiError&&error.code==='FORBIDDEN';}check(forbidden,'seller_direct_api_denied_real');
  await admin.query(`INSERT INTO app_private.product(id,company_id,name,code,category_id,price,created_at,updated_at)
    SELECT gen_random_uuid(),$1,'Synthetic','PAGE-'||g,$2,0.10,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z' FROM generate_series(1,45)g`,[c1,cat.id]);
  const filters={q:'PAGE-',categoryId:cat.id,status:'active'};await store.loadProducts(filters);check(store.getSnapshot().products.length===20&&!!store.getSnapshot().productCursor,'page20_real_client');
  await store.loadProducts(filters,true);check(store.getSnapshot().products.length===40,'next_page20_real_client');
  await store.loadProducts(filters,true);check(store.getSnapshot().products.length===45&&store.getSnapshot().productCursor===null,'last_page5_real_client');
  const oldContext=session.companyContext();await session.selectCompany(c2);check(store.getSnapshot().products.length===0&&store.getSnapshot().companyId===c2,'company_switch_clears_real');
  let stale=false;try{await session.companyRequest(oldContext,'/products');}catch{stale=true;}check(stale,'stale_context_handle_rejected');
  let crossDenied=false;try{await session.companyRequest(session.companyContext(),`/products/${p.id}`);}catch(error){crossDenied=error instanceof ApiError&&error.code==='RESOURCE_NOT_FOUND';}check(crossDenied,'product_cross_company_denied_real');
  check(await store.saveProduct({...input,code:'CROSS'})===null,'cross_category_denied_real');
  await session.selectCompany(c1);loseResponse=true;const before=productPosts;
  check(await store.saveProduct({...input,code:'LOST'})===null&&store.getSnapshot().uncertain,'committed_response_lost_is_uncertain');
  check(await store.saveProduct({...input,code:'LOST'})===null&&productPosts===before+1,'no_replay_uncertain_write');
  await store.checkUncertain();check(!store.getSnapshot().uncertain,'explicit_read_allows_review');
  check((await admin.query("SELECT count(*)::int n FROM app_private.product WHERE company_id=$1 AND code='LOST'",[c1])).rows[0].n===1,'lost_response_created_once');
  await admin.query("UPDATE app_private.company SET status='SUSPENDED' WHERE id=$1",[c1]);await store.loadProducts();check(session.getSnapshot().company===null&&store.getSnapshot().products.length===0,'suspension_clears_private_catalog_real');
  check(session.getSnapshot().user?.id===uid,'suspension_preserves_identity_real');
  await session.selectCompany(c2);await store.loadProducts();session.suspendContext();check(store.getSnapshot().companyId===null&&store.getSnapshot().detail===null,'background_clears_real');
  await session.focus();check(session.getSnapshot().company?.id===c2,'foreground_reauthorizes_real');
  await session.logout();await seller.logout();check(session.getSnapshot().user===null&&store.getSnapshot().companyId===null,'logout_clears_real');
  console.log(`CATALOG_MOBILE_ISOLATED_OK checks=${checks}; real mobile TS/Nest/JWT/Prisma/PG17/Redis7; no DEV/native UI/email.`);
}catch{console.error(`CATALOG_MOBILE_ISOLATED_FAILED step=${step}; sanitized.`);process.exitCode=1;}
finally{
  disconnects.forEach(disconnect=>disconnect());await app?.close().catch(()=>{process.exitCode=1;});hooks?.deregister();redis?.disconnect();await Promise.allSettled(clients.map(c=>c.$disconnect()));await Promise.allSettled(pools.map(p=>p.end()));
  for(const name of started.reverse())try{docker(['stop','--time','2',name]);}catch{console.error('CATALOG_MOBILE_CLEANUP_FAILED');process.exitCode=1;}
}
