import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const base = new URL('../',import.meta.url);
const policy = readFileSync(new URL('src/policy.js',base),'utf8').replace(/^export (?=(const|function) )/gm,'');
const index = readFileSync(new URL('src/index.js',base),'utf8').replace(/^import \{[\s\S]*?\} from '\.\/policy\.js';\n/,'').replace(/^export (?=function )/gm,'');
mkdirSync(new URL('dist/',base),{recursive:true});
writeFileSync(new URL('dist/worker.js',base),policy+'\n'+index);
