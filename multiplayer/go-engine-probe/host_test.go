package main
import("testing";"encoding/json")
func TestHostAdmission(t *testing.T){
 h,e:=newMatchHost(30,30000);if e!=nil{t.Fatal(e)};defer h.shutdown()
 r,e:=h.call("invitations","",nil);if e!=nil||!r.OK{t.Fatalf("invitations: %v %s",e,r.Error)}
 var inv struct{Classes []struct{EntryToken string `json:"entryToken"`}};if e=json.Unmarshal(r.Body,&inv);e!=nil||len(inv.Classes)!=2{t.Fatal("invalid invitations")}
 join:=func(num int,name string)hostReply{raw,_:=json.Marshal(map[string]any{"entryToken":inv.Classes[0].EntryToken,"number":num,"name":name});r,e:=h.call("join","",raw);if e!=nil{t.Fatal(e)};return r}
 if r=join(1,"가");!r.OK{t.Fatalf("Korean admission rejected: %s",r.Error)}
 if r=join(2,"가나다라마");!r.OK{t.Fatalf("five graphemes rejected: %s",r.Error)}
 if r=join(3,"가나다라마바");r.OK{t.Fatal("six graphemes accepted")}
 if r=join(3,"가");!r.OK{t.Fatalf("NFC admission rejected: %s",r.Error)}
 if r=join(1,"나");r.OK{t.Fatal("duplicate accepted")}
}
