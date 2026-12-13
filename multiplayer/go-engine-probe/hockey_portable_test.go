package main
import("testing";"os";"encoding/json";"github.com/dop251/goja")
func TestPortableHockeyGoja(t *testing.T){
 src,e:=os.ReadFile("hockey-portable.bundle.js");if e!=nil{t.Skip("explicit portable bundle not generated")}
 p,e:=goja.Compile("hockey-portable",string(src),false);if e!=nil{t.Fatal(e)}
 run:=func()string{vm:=goja.New();if _,e:=vm.RunProgram(p);e!=nil{t.Fatal(e)};f,ok:=goja.AssertFunction(vm.Get("hojaPortableHockeyCheck"));if !ok{t.Fatal("missing factory")};v,e:=f(goja.Undefined());if e!=nil{t.Fatal(e)};var x struct{Before struct{T int;M [][]int};Final struct{Decision string;WinnerID *string;Rows []json.RawMessage}};if e=json.Unmarshal([]byte(v.String()),&x);e!=nil||x.Before.T!=1200||len(x.Before.M)!=2||x.Final.Decision!="pending"||x.Final.WinnerID!=nil||len(x.Final.Rows)!=2{t.Fatalf("bad portable result: %v %s",e,v.String())};return v.String()}
 if run()!=run(){t.Fatal("goja repeat determinism differs")}
}
