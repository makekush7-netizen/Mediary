import {authHeaders} from './supabase.js';
import {useEffect,useRef,useState} from 'react';
export function useNarration(cartesia){
 const [muted,setMuted]=useState(true),[activity,setActivity]=useState('idle'),[mouthOpen,setMouth]=useState(0),[audioMode,setMode]=useState('Muted');
 const running=useRef(null),generation=useRef(0);
 function stop(){generation.current++;const r=running.current;if(r){r.audio?.pause();r.context?.close().catch(()=>{});if(r.url)URL.revokeObjectURL(r.url);cancelAnimationFrame(r.raf);running.current=null}window.speechSynthesis?.cancel();setActivity('idle');setMouth(0)}
 useEffect(()=>()=>{stop()},[]);
 async function play(text,force=false){if(!text||muted&&!force)return;stop();let id=generation.current;setActivity('thinking');
  if(cartesia){try{
   const r=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json',...await authHeaders()},body:JSON.stringify({text})});if(!r.ok)throw Error('TTS unavailable');const blob=await r.blob();if(id!==generation.current)return;
   const url=URL.createObjectURL(blob),audio=new Audio(url),context=new AudioContext(),source=context.createMediaElementSource(audio),analyser=context.createAnalyser();analyser.fftSize=256;source.connect(analyser);analyser.connect(context.destination);const data=new Uint8Array(analyser.fftSize);const run={audio,context,url,raf:null};running.current=run;await context.resume();await audio.play();if(id!==generation.current)return;setActivity('speaking');setMode('Cartesia speech');function frame(){analyser.getByteTimeDomainData(data);let rms=Math.sqrt(data.reduce((n,x)=>n+((x-128)/128)**2,0)/data.length);setMouth(Math.min(1,rms*5));run.raf=requestAnimationFrame(frame)}frame();audio.onended=()=>{if(id===generation.current)stop()};audio.onerror=()=>{if(id===generation.current)stop()};return;
  }catch{if(id!==generation.current)return;stop();id=generation.current}}
  if(!window.speechSynthesis){setMode('Captions only');setActivity('idle');return}
  const u=new SpeechSynthesisUtterance(text);u.lang='en-IN';u.rate=.93;const voices=speechSynthesis.getVoices();const preferred=voices.find(v=>/female|zira|samantha|neerja|swara/i.test(v.name)&&v.lang.startsWith('en'))||voices.find(v=>v.lang==='en-IN');if(preferred)u.voice=preferred;u.onstart=()=>{if(id===generation.current){setActivity('speaking');setMouth(undefined);setMode('Browser voice · fallback')}};u.onend=u.onerror=()=>{if(id===generation.current){setActivity('idle');setMouth(0)}};speechSynthesis.speak(u);
 }
 function toggle(text){if(muted){setMuted(false);play(text,true)}else{setMuted(true);stop();setMode('Muted')}}
 return {muted,activity,mouthOpen,audioMode,play,toggle,stop}
}
