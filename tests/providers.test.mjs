import test from 'node:test';import assert from 'node:assert/strict';import {chat,configured,normalizeMessages,speech} from '../server/providers.mjs';
const env={GROQ_API_KEY:'placeholder',GROQ_MODEL:'mock-groq',GEMINI_API_KEY:'placeholder',GEMINI_MODEL:'mock-gemini'};
const messages=[{role:'user',content:'hi'}];
test('health distinguishes fully configured providers',()=>assert.deepEqual(configured(env),{groq:true,gemini:true,cartesia:false}));
test('invalid messages rejected',()=>assert.throws(()=>normalizeMessages([{role:'private',content:'a'}])));
test('Groq adapter',async()=>{const r=await chat({provider:'groq',messages},env,async(url,opts)=>{assert.match(url,/groq/);assert.equal(JSON.parse(opts.body).model,'mock-groq');return {ok:true,json:async()=>({choices:[{message:{content:'hi'}}]})}});assert.deepEqual(r,{provider:'groq',text:'hi'})});
test('automatic fallback to Gemini',async()=>{const r=await chat({provider:'auto',messages},env,async(url)=>String(url).includes('groq')?{ok:false,status:429}:{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'fallback'}]}}]})});assert.equal(r.provider,'gemini');assert.equal(r.text,'fallback')});
test('missing credentials fail cleanly',()=>assert.rejects(chat({messages},{}),/Configure/));
test('Cartesia returns WAV bytes using server-side key',async()=>{const bytes=await speech('hello',{CARTESIA_API_KEY:'mock',CARTESIA_MODEL:'mock',CARTESIA_VERSION:'mock',CARTESIA_VOICE_ID:'mock'},async(url,opts)=>{assert.match(url,/cartesia/);assert.equal(opts.headers['X-API-Key'],'mock');return {ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}});assert.deepEqual([...bytes],[1,2,3])});
