import React,{useEffect,useRef,useState} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {loadMixamoAnimation} from './retarget.js';

const neutral=new THREE.Quaternion();
const animations={talking:'Talking (1).fbx'};
const faces={happy:'happy',thankful:'happy',laugh:'happy',sad:'sad',bashful:'sad',shock:'surprised',surprised:'surprised',angry:'angry'};
function lightPortrait(vrm){
  for(const material of vrm.materials || []){
    if(!material.isMToonMaterial || material.isOutline)continue;
    if(/_HAIR/i.test(material.name)){
      // Lift detail in the dark hair while keeping the original base texture.
      material.emissive.setRGB(.006,.005,.005);
      material.emissiveMap=null;
      material.parametricRimColorFactor.setRGB(.055,.05,.05);
      material.parametricRimFresnelPowerFactor=2.8;
      material.rimLightingMixFactor=.35;
    }
    if(/Face_.*SKIN/i.test(material.name)){
      material.shadeColorFactor.setRGB(.91,.70,.67);
      material.shadingToonyFactor=.55;
    }
  }
}

function Model({modelId,activity,emotion,action,mouthOpen,onStatus,modelUrl,assetBase}){
  const [vrm,setVrm]=useState(null),[fit,setFit]=useState({scale:1.7,y:-.65}),state=useRef({mixer:null,actions:{},current:null}),blink=useRef({elapsed:0,next:3.5,remaining:0});
  const asset=(file)=>assetBase.replace(/\/$/,'')+'/'+encodeURIComponent(file);
  useEffect(()=>{
    let alive=true,instance=null,mixer;
    state.current={mixer:null,actions:{},current:null};setVrm(null);onStatus('loading');
    const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));
    loader.loadAsync(modelUrl||asset(modelId==='male'?'malecharacter.vrm':'AvatarSample_I.vrm')).then(async gltf=>{
      instance=gltf.userData.vrm;
      if(!instance)throw Error('Asset is not a VRM');
      if(!alive){VRMUtils.deepDispose(instance.scene);return}
      VRMUtils.rotateVRM0(instance);
      lightPortrait(instance);
      instance.scene.traverse(obj=>{if(obj.isMesh)obj.frustumCulled=false});
      instance.scene.updateMatrixWorld(true);
      const head=instance.humanoid?.getNormalizedBoneNode('head'),hips=instance.humanoid?.getNormalizedBoneNode('hips');
      if(head&&hips){const h=head.getWorldPosition(new THREE.Vector3()),hip=hips.getWorldPosition(new THREE.Vector3());const scale=.91/Math.max(.35,h.y-hip.y);setFit({scale,y:1.74-h.y*scale});}
      mixer=new THREE.AnimationMixer(instance.scene);state.current.mixer=mixer;
      setVrm(instance);onStatus('ready');
      const names={idle:modelId==='male'?'Standard Idle.fbx':'Idle (3).fbx',...animations};
      await Promise.allSettled(Object.entries(names).map(async ([name,file])=>{
        const clip=await loadMixamoAnimation(asset(file),instance);
        if(alive)state.current.actions[name]=mixer.clipAction(clip);
      }));
      if(alive)onStatus('ready');
    }).catch(()=>{if(alive)onStatus('missing')});
    return()=>{alive=false;mixer?.stopAllAction();if(instance){mixer?.uncacheRoot(instance.scene);VRMUtils.deepDispose(instance.scene)}};
  },[modelId,modelUrl,assetBase]);
  function switchTo(name){
    const s=state.current, next=s.actions[name]||s.actions.idle;
    if(!next||s.current===next)return;
    next.reset().play();if(s.current)next.crossFadeFrom(s.current,0.3,true);s.current=next;
  }
  useFrame(({clock,camera},delta)=>{
    if(!vrm)return;
    const s=state.current;switchTo(action||(activity==='speaking'?'talking':'idle'));s.mixer?.update(delta);
    if(!s.current){const bone=(name)=>vrm.humanoid?.getNormalizedBoneNode(name);const l=bone('leftUpperArm'),r=bone('rightUpperArm'),sp=bone('spine'),head=bone('head');if(l)l.rotation.z=-1.15;if(r)r.rotation.z=1.15;if(sp)sp.rotation.x=.015*Math.sin(clock.elapsedTime*1.5);if(head)head.rotation.y=.025*Math.sin(clock.elapsedTime*.7);}
    // Retain natural gestures but steady the upper body for conversation.
    if(s.current){
      for(const joint of ['spine','chest','upperChest','neck','head']){
        const bone=vrm.humanoid?.getNormalizedBoneNode(joint);
        if(bone)bone.quaternion.slerp(neutral,joint==='head' ? .60 : .42);
      }
    }
    const em=vrm.expressionManager;
    for(const name of ['happy','sad','angry','surprised'])em?.setValue(name,faces[emotion]===name?1:0);
    em?.setValue('aa',Math.max(0,Math.min(1,mouthOpen??(activity==='speaking'?0.22+0.21*Math.sin(clock.elapsedTime*17):0))));
    const b=blink.current;b.elapsed+=delta;b.remaining=Math.max(0,b.remaining-delta);
    if(b.elapsed>b.next){b.elapsed=0;b.next=3+Math.random()*4;b.remaining=.12}
    em?.setValue('blink',b.remaining>0?1:0);
    em?.setValue('relaxed',activity==='idle' ? .16 : 0);
    if(vrm.lookAt)vrm.lookAt.target=camera;
    vrm.update(Math.min(delta,1/30));
  });
  if(!vrm)return null;
  return <primitive object={vrm.scene} scale={fit.scale} position={[0,fit.y,0]} />;
}
function FallbackModel({activity,emotion,mouthOpen}){
  const group=useRef(),jaw=useRef(),eyes=useRef();
  useFrame(({clock})=>{const t=clock.elapsedTime;
    if(group.current){group.current.position.y=.02*Math.sin(t*2);group.current.rotation.y=.08*Math.sin(t*.7)}
    if(jaw.current)jaw.current.scale.y=activity==='speaking'?Math.max(.2,4*(mouthOpen??(.2+.12*Math.sin(t*16)))):.2;
    if(eyes.current)eyes.current.scale.y=(t%5)<.09?.12:1;
  });
  const eye=emotion==='happy'?'#a9ffe6':activity==='thinking'?'#e8c97a':'#9de5ef';
  return <group ref={group} position={[0,0,0]}>
    <mesh position={[0,1.07,0]}><capsuleGeometry args={[.38,.58,8,24]}/><meshStandardMaterial color="#242b3e" metalness={.56} roughness={.28}/></mesh>
    <mesh position={[0,1.48,0]}><sphereGeometry args={[.57,32,24]}/><meshStandardMaterial color="#485263" metalness={.52} roughness={.25}/></mesh>
    <mesh position={[0,1.48,.39]} scale={[1,.76,.26]}><sphereGeometry args={[.53,32,24]}/><meshStandardMaterial color="#10121b" metalness={.25} roughness={.22}/></mesh>
    <group ref={eyes} position={[0,1.55,.52]}>{[-.19,.19].map(x=><mesh key={x} position={[x,0,0]}><capsuleGeometry args={[.043,.1,4,12]}/><meshBasicMaterial color={eye}/></mesh>)}</group>
    <mesh ref={jaw} position={[0,1.34,.521]}><boxGeometry args={[.14,.055,.025]}/><meshBasicMaterial color="#a6e0e7"/></mesh>
    <mesh position={[0,2.03,0]}><cylinderGeometry args={[.025,.025,.20,12]}/><meshStandardMaterial color="#899399" metalness={.6}/></mesh>
    <mesh position={[0,2.15,0]}><sphereGeometry args={[.075,16,12]}/><meshBasicMaterial color="#e8c97a"/></mesh>
    {[-.44,.44].map(x=><mesh key={x} position={[x,.96,0]} rotation={[0,0,x<0?-.25:.25]}><capsuleGeometry args={[.12,.44,8,16]}/><meshStandardMaterial color="#485263" metalness={.45} roughness={.35}/></mesh>)}
    <mesh position={[0,1.05,.36]}><circleGeometry args={[.085,24]}/><meshBasicMaterial color="#e8c97a"/></mesh>
  </group>
}
// Eye-level portrait crop adapted from NightShift. Shift the image plane
// down to include the coat without pointing the lens up at the jaw.
function Camera(){
  const {camera,size}=useThree();
  useEffect(()=>{
    const {width,height}=size;
    if(!width||!height)return;
    const eye=1.94;
    const span=Math.max(1.28,.89*height/width);
    const centre=2.175-span/2;
    const distance=span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    camera.position.set(0,eye,distance);
    camera.lookAt(0,eye,0);
    camera.setViewOffset(width,height,0,(eye-centre)*height/span,width,height);
    return ()=>camera.clearViewOffset();
  },[camera,size.width,size.height]);
  return null;
}
class Boundary extends React.Component{
  state={failed:false};static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onStatus('missing')}
  render(){return this.state.failed?null:this.props.children}
}
/** Standalone ARIA avatar; no Zustand, Tauri, WebSocket, or old backend. */
export default function Avatar({modelId='female',activity='idle',emotion='neutral',action=null,mouthOpen,modelUrl,assetBase='/avatars',className='',style}){
  const [status,setStatus]=useState('loading');
  return <section className={'avatar-stage '+className} style={{position:'relative',height:460,...style}} aria-label={'Avatar '+activity}>
    <Boundary onStatus={()=>setStatus('webgl-error')}><Canvas camera={{position:[0,1.88,3.16],fov:22}} dpr={[1,2]} style={{background:'transparent'}}>
      <hemisphereLight args={['#fffaf5','#d6dfea',.91]}/>
      <directionalLight position={[-3,3,4]} intensity={1.18} color="#fff4e9"/>
      <directionalLight position={[3,1.8,3]} intensity={.38} color="#f1f6ff"/>
      <directionalLight position={[1,3,-3]} intensity={.5} color="#eef4ff"/>
      <Camera/><Model {...{modelId,activity,emotion,action,mouthOpen,modelUrl,assetBase}} onStatus={setStatus}/>{status==='missing'&&<FallbackModel {...{activity,emotion,mouthOpen}}/>}
      
    </Canvas></Boundary>
    {status==='loading'&&<div className="avatar-fallback" role="status"><div className="avatar-orb"/><p>Loading avatar…</p></div>}{status==='missing'&&<div className="avatar-note" role="status">Live 3D fallback · custom Mediary VRM not installed</div>}{status==='webgl-error'&&<div className="avatar-fallback" role="status"><div className="avatar-orb"/><p>3D unavailable in this browser (WebGL).</p></div>}
  </section>
}
