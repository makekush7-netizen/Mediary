import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const run=promisify(execFile);
const usingCli=()=>process.platform==='win32'&&process.env.STRIPE_SANDBOX_CLI==='1'&&process.env.NODE_ENV!=='production'&&!key();

async function cliRequest(endpoint,params,idempotency){
 const args=[params?'post':'get','/v1'+endpoint,'-H','Stripe-Version: 2025-09-30.clover'];
 if(idempotency)args.push('-i',idempotency);
 for(const [field,value] of Object.entries(params||{}))args.push('-d',field+'='+value);
 const env={};
 for(const name of ['SystemRoot','USERPROFILE','LOCALAPPDATA','APPDATA','PATH','TEMP','TMP','HOMEDRIVE','HOMEPATH']){
   if(process.env[name])env[name]=process.env[name];
 }
 const exe=path.join(env.LOCALAPPDATA,'Mediary','stripe-cli','stripe.exe');
 try{
   const {stdout}=await run(exe,args,{env,windowsHide:true,timeout:20000});
   const result=JSON.parse(stdout.slice(stdout.indexOf("{"),stdout.lastIndexOf("}")+1));
   if(result.livemode===false)return result;
 }catch{/* CLI diagnostics can contain private URLs. */}
 throw Error('Stripe sandbox unavailable. Check CLI pairing and sandbox permissions.');
}
// Stripe Checkout test-only rail; never send secret keys or real payments to the browser.
const key=()=>process.env.STRIPE_TEST_SECRET_KEY||'';
export const stripeConfigured=()=>usingCli()||/^(sk|rk)_test_/.test(key());
export function stripeMode(){if(key()&&!stripeConfigured())throw Error('Only Stripe test keys are accepted.');return stripeConfigured()?'stripe_test':'simulated'}
export async function stripeRequest(path,{params,idempotency,fetcher=fetch}={}){
 if(!stripeConfigured())throw Error('Stripe Sandbox test key is not configured.');
 if(usingCli())return cliRequest(path,params,idempotency);
 const response=await fetcher('https://api.stripe.com/v1'+path,{method:params?'POST':'GET',headers:{'Stripe-Version':'2025-09-30.clover',Authorization:'Bearer '+key(),...(params?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...(idempotency?{'Idempotency-Key':idempotency}:{})},body:params?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Stripe Sandbox request failed ('+response.status+'). Check test key, network and account settings.');
 const value=await response.json();if(value.livemode!==false)throw Error('Stripe response was not in test mode.');return value;
}
export async function createCheckout(d,payment,request=stripeRequest){
 if(!process.env.APP_ORIGIN && process.env.NODE_ENV==='production')throw Error('Configure APP_ORIGIN for sandbox Checkout.');
 const base=new URL(process.env.APP_ORIGIN||'http://127.0.0.1:'+(process.env.PORT||8787));
 if((base.protocol!=='https:' && !['127.0.0.1','localhost'].includes(base.hostname))||!['http:','https:'].includes(base.protocol)||base.username||base.password||base.search||base.hash)throw Error('Invalid APP_ORIGIN');
 const returnUrl=new URL('/',base);returnUrl.searchParams.set('deal',d.id);
 returnUrl.searchParams.set('checkout',payment.id);
 const session=await request('/checkout/sessions',{idempotency:payment.id,params:{mode:'payment','payment_method_types[0]':'card','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'inr','line_items[0][price_data][unit_amount]':String(payment.amount),'line_items[0][price_data][product_data][name]':'Mediary test '+(payment.action==='topup'?'top-up':'funding'),success_url:returnUrl.href,cancel_url:returnUrl.href,'metadata[payer]':payment.payer||'test','metadata[deal_id]':d.id,'metadata[payment_id]':payment.id,'metadata[target_id]':payment.target}});
 if(!session.id?.startsWith('cs_test_')||session.livemode!==false||!session.url?.startsWith('https://checkout.stripe.com/'))throw Error('Invalid Sandbox checkout response');
 return {sessionId:session.id,url:session.url};
}
export function verifyCheckout(session,d,payment){
 if(session.metadata?.payer!==payment.payer||session.livemode!==false||session.id!==payment.sessionId||session.mode!=='payment'||session.currency!=='inr'||session.amount_total!==payment.amount||session.metadata?.deal_id!==d.id||session.metadata?.payment_id!==payment.id||session.metadata?.target_id!==payment.target)throw Error('Stripe payment did not match the pending approved terms');
 return session.status==='complete'&&session.payment_status==='paid';
}
export const getCheckout=(id,request=stripeRequest)=>request('/checkout/sessions/'+encodeURIComponent(id));
export const expireCheckout=(id,request=stripeRequest)=>request('/checkout/sessions/'+encodeURIComponent(id)+'/expire',{params:{}});
