const env=process.env;
for (const [name,key,url,headers] of [
 ['Groq',env.GROQ_API_KEY,'https://api.groq.com/openai/v1/models',{Authorization:'Bearer '+env.GROQ_API_KEY}],
 ['Gemini',env.GEMINI_API_KEY,'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',{'x-goog-api-key':env.GEMINI_API_KEY}]
]){
 if(!key){console.log(name+': not configured');continue}
 try{const r=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();console.log(name+': '+(d.data??d.models??[]).filter(m=>name!=='Gemini'||m.supportedGenerationMethods?.includes('generateContent')).map(m=>(m.id||m.name).replace(/^models\//,'')).join('\n'))}catch(e){console.log(name+': '+e.message)}
}
