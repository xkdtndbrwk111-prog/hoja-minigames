// Node reference for the goja bench: same script, same seeds -> digest to compare with goja.
import vm from 'node:vm';import {buildScript} from './goja-script.mjs';
const S=buildScript(),CH=['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING'],ST=['basic','posts','patrol','speed','items'];
for(let i=0;i<7;i++){const c=vm.createContext({});vm.runInContext(S,c);vm.runInContext(`__init(${i+1},'${CH[i]}','${CH[(i+3)%7]}','${ST[i%5]}')`,c);
 vm.runInContext('for(var k=0;k<120*30;k++)__step(k)',c);
 const d=vm.runInContext('__digest()',c);console.log(`digest seed=${i+1} ${CH[i]} ${ST[i%5]} ${(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(d)).then(b=>Buffer.from(b).toString('hex'))).slice(0,16)} phase=${vm.runInContext('phase+" "+scores',c)}`);}
