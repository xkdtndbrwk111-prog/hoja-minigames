package main

import(
 "testing"
 "github.com/dop251/goja"
)
func TestHockeyTournamentGojaFoundation(t *testing.T){
 vm:=goja.New()
 if e:=vm.Set("hojaToken",hostToken);e!=nil{t.Fatal(e)}
 p,e:=compiledHostProgram();if e!=nil{t.Fatal(e)}
 if _,e=vm.RunProgram(p);e!=nil{t.Fatal(e)}
 // JS test exercises Goja's actual bundled admission, bracket and entropy.
 v,e:=vm.RunString(`
 const t=hojaCreateHockeyTournament(JSON.stringify({classes:[{id:'a',label:'1반',capacity:1,roster:[{number:7,name:'김호자'}]},{id:'b',label:'2반',capacity:1}]}));
 const [a,b]=t.invitations(),x=t.join(a.entryToken,7,'다른이름'),y=t.join(b.entryToken,1,'나한상');
 const v=t.freeze(5,2);
 if(x.name!=='김호자'||y.name!=='나한상'||x.color===y.color||v.rounds.length!==1||t.studentView(x.playerToken).selfId!==x.id)throw Error('roster or bracket');
 if(t.self(x.playerToken).color!==x.color)throw Error('identity changed');
 const [m]=t.bindRound([{slot:0,sessionId:'1'.repeat(48)}]);
 const done=t.acceptVerifiedResult({sessionId:m.sessionId,digest:'2'.repeat(64),winner:x.id,outcome:'win'});
 if(done.champion!==x.id||done.players.find(p=>p.id===x.id).color!==x.color)throw Error('result');
 'PASS';
 `)
 if e!=nil||v.String()!="PASS"{t.Fatalf("tournament foundation: %v %v",v,e)}
}
