import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
// ===== BONE MAP =====
const mixamoVRMRigMap = {
    mixamorigHips: 'hips', mixamorigSpine: 'spine',
    mixamorigSpine1: 'chest', mixamorigSpine2: 'upperChest',
    mixamorigNeck: 'neck', mixamorigHead: 'head',
    mixamorigLeftShoulder: 'leftShoulder', mixamorigLeftArm: 'leftUpperArm',
    mixamorigLeftForeArm: 'leftLowerArm', mixamorigLeftHand: 'leftHand',
    mixamorigRightShoulder: 'rightShoulder', mixamorigRightArm: 'rightUpperArm',
    mixamorigRightForeArm: 'rightLowerArm', mixamorigRightHand: 'rightHand',
    mixamorigLeftUpLeg: 'leftUpperLeg', mixamorigLeftLeg: 'leftLowerLeg',
    mixamorigLeftFoot: 'leftFoot', mixamorigRightUpLeg: 'rightUpperLeg',
    mixamorigRightLeg: 'rightLowerLeg', mixamorigRightFoot: 'rightFoot',
};

// ===== RETARGET FUNCTION =====
export function loadMixamoAnimation(url, vrm) {
    const loader = new FBXLoader();
    return loader.loadAsync(url).then((asset) => {
        const clip = THREE.AnimationClip.findByName(asset.animations, 'mixamo.com') || asset.animations[0];
        if (!clip) throw Error('No animation clip in ' + url);
        const tracks = [];
        const restRotationInverse = new THREE.Quaternion();
        const parentRestWorldRotation = new THREE.Quaternion();
        const _quatA = new THREE.Quaternion();
        clip.tracks.forEach((track) => {
            const trackSplitted = track.name.split('.');
            const mixamoRigName = trackSplitted[0];
            const vrmBoneName = mixamoVRMRigMap[mixamoRigName];
            if (!vrmBoneName) return; // skip if not in map

            const vrmNode = vrm.humanoid?.getNormalizedBoneNode(vrmBoneName);
            const vrmNodeName = vrmNode?.name;
            const mixamoRigNode = asset.getObjectByName(mixamoRigName);

            if (vrmNodeName && mixamoRigNode) {
                const propertyName = trackSplitted[1];
                mixamoRigNode.getWorldQuaternion(restRotationInverse).invert();
                mixamoRigNode.parent.getWorldQuaternion(parentRestWorldRotation);

                if (track instanceof THREE.QuaternionKeyframeTrack) {
                    for (let i = 0; i < track.values.length; i += 4) {
                        const flatQuat = track.values.slice(i, i + 4);
                        _quatA.fromArray(flatQuat);
                        _quatA.premultiply(parentRestWorldRotation).multiply(restRotationInverse);
                        _quatA.toArray(flatQuat);
                        flatQuat.forEach((v, index) => { track.values[index + i] = v; });
                    }
                    tracks.push(new THREE.QuaternionKeyframeTrack(
                        `${vrmNodeName}.${propertyName}`, track.times,
                        track.values.map((v, i) => (vrm.meta?.metaVersion === '0' && i % 2 === 0 ? -v : v))
                    ));
                }
                // Keep the VRM's rest hip height. Mixamo root motion moves the portrait out of frame.
            }
        });
        return new THREE.AnimationClip(url, clip.duration, tracks);
    });
}

