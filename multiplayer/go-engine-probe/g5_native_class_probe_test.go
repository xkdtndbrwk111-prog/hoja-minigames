package main

import (
 "encoding/json"
 "os"
 "testing"

 "github.com/dop251/goja"
)

// Run the exact probe scenario in the native Goja runtime, not a browser or
// fake network peer. The test adapter is never loaded by the served host.
func TestG5NativeClassProbe(t *testing.T) {
 bundle,err:=os.ReadFile("g5-hockey-class-probe.bundle.js")
 if err!=nil {t.Fatal(err)}
 vm:=goja.New()
 if err:=vm.Set("hojaToken",hostToken);err!=nil {t.Fatal(err)}
 if _,err:=vm.RunString(string(bundle));err!=nil {t.Fatal(err)}
 fn,ok:=goja.AssertFunction(vm.Get("hojaG5ClassProbe"))
 if !ok {t.Fatal("missing test-only probe")}
 result,err:=fn(goja.Undefined())
 if err!=nil {t.Fatal(err)}
 var rows []struct{Humans,Bots,Duels,HumanRows,CPUMotion int; MixedDecision *string}
 if err:=json.Unmarshal([]byte(result.String()),&rows);err!=nil {t.Fatal(err)}
 if len(rows)!=2||rows[0].Humans!=21||rows[0].Bots!=1||rows[0].Duels!=11||rows[0].HumanRows!=21||rows[0].CPUMotion<=20||rows[0].MixedDecision==nil||*rows[0].MixedDecision!="final"||rows[1].Humans!=22||rows[1].Bots!=0||rows[1].Duels!=11||rows[1].HumanRows!=22||rows[1].MixedDecision!=nil {t.Fatal("wrong probe results")}
 t.Logf("G5_NATIVE_CLASS_PROBE %s",result.String())
}
