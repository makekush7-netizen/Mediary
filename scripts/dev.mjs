import {spawn} from 'node:child_process';
const children=[spawn(process.execPath,['--env-file-if-exists=.env.local','server/index.mjs'],{stdio:'inherit'}),spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit'})];
const stop=()=>children.forEach(c=>c.kill());process.on('SIGINT',stop);process.on('SIGTERM',stop);
for(const c of children)c.on('exit',code=>{stop();process.exitCode=code??0});
