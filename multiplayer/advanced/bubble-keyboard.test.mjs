import {createBubbleKeyboard} from "./bubble-keyboard.mjs";
function testKeyboard(make){
 let passed=0;const tests=[];const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}))};const near=(a,b)=>{if(Math.abs(a-b)>1e-8)throw Error(a+" != "+b)};const t=(name,fn)=>{fn();tests.push(name);passed++};
 let angle=0,enabled=true,isPocket=false,commands=[];const k=make({maxAngle:1,getAngle:()=>angle,setAngle:a=>angle=a,canInput:()=>enabled,pocket:()=>isPocket,send:c=>commands.push(c)});
 const reset=()=>{k.release();angle=0;enabled=true;isPocket=false;commands=[]};
 t("short tap and angle remains after keyup",()=>{reset();eq(k.down("KeyA"),true);near(angle,-.018);k.up("KeyA");eq(k.ownsAim(),true)});
 t("held aim bounded; capped frame time",()=>{reset();k.down("ArrowRight");k.frame(0);k.frame(1000);near(angle,.063);for(let i=1;i<50;i++)k.frame(1000+i*50);near(angle,1)});
 t("left/right cancel without double speed",()=>{reset();k.down("KeyD");k.down("ArrowRight");k.frame(0);k.frame(50);near(angle,.081);k.down("KeyA");let x=angle;k.frame(100);k.frame(150);near(angle,x)});
 t("fire uses current aim once",()=>{reset();k.down("KeyD");k.up("KeyD");k.down("KeyW");k.down("KeyW",true);eq(commands,[{action:"fire",angle:.018}]);eq(k.ownsAim(),false)});
 t("swap and skill and pocket use existing wire commands",()=>{reset();k.down("ArrowDown");k.down("KeyQ");isPocket=true;k.down("Slash");eq(commands,[{action:"swap",slot:"next"},{action:"skill"},{action:"swap",slot:"keep"}])});
 t("disconnect clears held keys and blocks actions",()=>{reset();k.down("KeyD");enabled=false;k.frame(50);eq(k.ownsAim(),false);eq(k.down("Space"),false);enabled=true;let a=angle;k.frame(100);near(angle,a);eq(commands,[])});
 t("explicit release and unrelated keys",()=>{reset();k.down("ArrowLeft");k.release();eq(k.ownsAim(),false);eq(k.down("Enter"),false);let a=angle;k.frame(100);near(angle,a)});
 return {passed,tests};
}
console.log(JSON.stringify(testKeyboard(createBubbleKeyboard),null,2));
