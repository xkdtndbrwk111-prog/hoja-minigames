package main
import("encoding/json";"bytes";"io";"errors")
func validateHockeyResult(raw json.RawMessage)error{
 var v struct{
 Schema,Round int;GameID,Mode,Reason,Decision,Stage string
 WinnerID *string
 Profile struct{W,H int}
 DurationTicks,BestRally,Pauses int
 Rewards struct{HallOfFame,Coins *bool}
 Rows []struct{ID,ClassID,Character,Outcome string; Number,Side,Score,Smash,Special int}
 }
 bad:=errors.New("invalid hockey result")
 d:=json.NewDecoder(bytes.NewReader(raw));d.DisallowUnknownFields()
 if d.Decode(&v)!=nil||d.Decode(new(any))!=io.EOF||v.Schema!=2||v.Round!=1||v.GameID!="air-hockey"||v.Mode!="duel"||v.Stage!="basic"||v.Profile.W!=1440||v.Profile.H!=760||v.DurationTicks<1||v.BestRally<0||v.Pauses<0||v.Rewards.HallOfFame==nil||*v.Rewards.HallOfFame||v.Rewards.Coins==nil||*v.Rewards.Coins||len(v.Rows)!=2{return bad}
 chars:=map[string]bool{"HOJA":true,"NAHANSANG":true,"SUMAKSAE":true,"CHILJIDO_ELDER":true,"MURYEONG_KING":true,"BANGASAYUSANG":true,"GWANGGAETO_KING":true}
 for i,p:=range v.Rows{if !safeSessionID.MatchString(p.ID)||p.ClassID!="A"||p.Number<1||p.Number>150||p.Side!=i||!chars[p.Character]||p.Score<0||p.Score>5||p.Smash<0||p.Special<0{return bad}}
 a,b:=v.Rows[0],v.Rows[1];if a.ID==b.ID||a.Number==b.Number{return bad}
 if v.Reason=="disconnect-timeout"||v.Reason=="teacher-stop"{if v.Decision!="pending"||v.WinnerID!=nil||a.Outcome!="undecided"||b.Outcome!="undecided"{return bad};return nil}
 if v.Decision!="final"||v.WinnerID==nil||a.Score==b.Score{return bad}
 switch v.Reason{case "score-5":if a.Score!=5&&b.Score!=5{return bad};case "time","golden-goal":default:return bad}
 if a.Score>b.Score{if *v.WinnerID!=a.ID||a.Outcome!="win"||b.Outcome!="loss"{return bad}}else if *v.WinnerID!=b.ID||b.Outcome!="win"||a.Outcome!="loss"{return bad}
 return nil
}
