import {readdir,copyFile,mkdir,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const source=process.argv[2];
if(!source){console.log('Usage: npm run assets -- "path/to/authorized-avatar-folder"');process.exit(1)}
const dest=resolve('public/avatars');await mkdir(dest,{recursive:true});
const names=['AvatarSample_I.vrm','malecharacter.vrm','Idle (3).fbx','Standard Idle.fbx','Talking (1).fbx','Hip Hop Dancing.fbx','Jumping Jacks.fbx','Victory.fbx'];
const available=await readdir(resolve(source));
let imported=0;
for(const name of names){if(!available.includes(name))continue;const file=join(resolve(source),name);if(!(await stat(file)).isFile())continue;await copyFile(file,join(dest,name));imported++;console.log('Imported:',name)}
if(!imported){console.error('No matching filenames found; use modelUrl for a custom model.');process.exitCode=1}
console.log('Only import assets you have permission to use. Use modelUrl to load another VRM.');
