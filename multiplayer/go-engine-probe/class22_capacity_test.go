package main
import "testing"
func TestClass22CapacityBoundary(t *testing.T){
 for _,n:=range []int{2,20,22}{c,e:=newHockeyClassControl(hostToken(),n,t.TempDir());if e!=nil{t.Fatalf("capacity %d: %v",n,e)};c.close()}
 for _,n:=range []int{1,21,23,24}{if c,e:=newHockeyClassControl(hostToken(),n,t.TempDir());e==nil{c.close();t.Fatalf("unexpected capacity %d",n)}}
 c,e:=newHockeyClass(22,t.TempDir());if e!=nil{t.Fatal(e)};defer c.shutdown();if len(c.duels)!=11{t.Fatal("missing eleventh duel")}
}
