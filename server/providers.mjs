export const configured=(env=process.env)=>({groq:!!(env.GROQ_API_KEY&&env.GROQ_MODEL),gemini:!!(env.GEMINI_API_KEY&&env.GEMINI_MODEL),cartesia:!!(env.CARTESIA_API_KEY&&env.CARTESIA_MODEL&&env.CARTESIA_VOICE_ID&&env.CARTESIA_VERSION)});
export async function requestJson(url,options,fetcher=fetch){
  const res=await fetcher(url,{...options,signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('Provider HTTP '+res.status);
  return res.json();
}
export function normalizeMessages(input){
  if(!Array.isArray(input)||!input.length||input.length>30)throw Error('Expected 1–30 messages');
  return input.map(m=>{if(!['user','assistant','system'].includes(m?.role)||typeof m.content!=='string'||!m.content.trim()||m.content.length>12000)throw Error('Invalid message');return {role:m.role,content:m.content}});
}
export async function chat({provider,messages},env=process.env,fetcher=fetch){
  messages=normalizeMessages(messages);
  const ready=configured(env);
  const choices=provider==='auto'||!provider?['groq','gemini'].filter(p=>ready[p]):[provider];
  if(!choices.length)throw Error('Configure Groq or Gemini in .env.local');
  let last;
  for(const p of choices){
    try{
      if(!ready[p]||!['groq','gemini'].includes(p))throw Error('Provider not configured');
      if(p==='groq'){
        const data=await requestJson('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'content-type':'application/json'},body:JSON.stringify({model:env.GROQ_MODEL,messages,max_tokens:700})},fetcher);
        const text=data.choices?.[0]?.message?.content;if(!text)throw Error('Empty provider response');return {provider:p,text};
      }
      const systems=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
      const contents=messages.filter(m=>m.role!=='system').map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}));
      const data=await requestJson('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(env.GEMINI_MODEL)+':generateContent',{method:'POST',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'content-type':'application/json'},body:JSON.stringify({contents,...(systems?{systemInstruction:{parts:[{text:systems}]}}:{}),generationConfig:{maxOutputTokens:1200,thinkingConfig:{thinkingBudget:0},responseMimeType:"application/json"}})},fetcher);
      const text=data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('');if(!text)throw Error('Empty provider response');return {provider:p,text};
    }catch(e){last=e}
  }
  throw last||Error('No provider available');
}
export async function speech(text,env=process.env,fetcher=fetch){
  if(!configured(env).cartesia)throw Error('Cartesia not configured');
  if(typeof text!=='string'||!text.trim()||text.length>3000)throw Error('Expected 1–3000 characters');
  const res=await fetcher('https://api.cartesia.ai/tts/bytes',{method:'POST',headers:{'X-API-Key':env.CARTESIA_API_KEY,'Cartesia-Version':env.CARTESIA_VERSION,'Content-Type':'application/json'},body:JSON.stringify({model_id:env.CARTESIA_MODEL,transcript:text,voice:{mode:'id',id:env.CARTESIA_VOICE_ID},output_format:{container:'wav',encoding:'pcm_f32le',sample_rate:24000},language:'en'}),signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('Cartesia HTTP '+res.status);return Buffer.from(await res.arrayBuffer());
}
