// Bridge a new project's agent state to React. Legacy ARIA event names remain supported.
import {useEffect,useState} from 'react';
export function useAvatarEvents(){
 const [state,set]=useState({activity:'idle',emotion:'neutral',action:null,mouthOpen:0});
 useEffect(()=>{
  let timer,emotionTimer;
  const talking=e=>set(s=>({...s,activity:e.detail?'speaking':'idle',mouthOpen:e.detail?undefined:0}));
  const emotion=e=>{clearTimeout(emotionTimer);set(s=>({...s,emotion:e.detail||'neutral'}));emotionTimer=setTimeout(()=>set(s=>({...s,emotion:'neutral'})),3000)};
  const action=e=>{clearTimeout(timer);set(s=>({...s,action:e.detail}));timer=setTimeout(()=>set(s=>({...s,action:null})),({dance:8000,jumping_jacks:6000,victory:5000})[e.detail]||6000)};
  const morph=e=>{if(e.detail?.name==='mouthOpen')set(s=>({...s,mouthOpen:e.detail.value}))};
  const entries=[['aura:talking',talking],['aura:setEmotion',emotion],['aura:setAction',action],['aura:setMorph',morph]];
  entries.forEach(([n,f])=>window.addEventListener(n,f));
  return()=>{entries.forEach(([n,f])=>window.removeEventListener(n,f));clearTimeout(timer);clearTimeout(emotionTimer)};
 },[]);return state;
}
export const emitAvatar=(name,detail)=>window.dispatchEvent(new CustomEvent('aura:'+name,{detail}));
