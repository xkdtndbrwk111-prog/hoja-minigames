package main
import("encoding/json";"errors")
func validExtraGame(game string,n int)bool{
 switch game{case "infinite-stairs":return n>=2&&n<=30;case "fish-bread":return n==2||n==4;case "dance","air-hockey":return n==2};return false
}
func validateExtraResult(game string,raw json.RawMessage)error{
 if game=="air-hockey"{return validateHockeyResult(raw)}
 var v struct{Schema int;GameID string;Round int;Mode,Reason string;Rows []struct{ID,ClassID string;Number int;Score,Rank *int};Metrics map[string]json.RawMessage}
 if json.Unmarshal(raw,&v)!=nil||v.Schema!=2||v.GameID!=game||v.Round!=1||!validExtraGame(game,len(v.Rows)){return errors.New("invalid extra result")}
 ids:=map[string]bool{};numbers:=map[int]bool{};class:=v.Rows[0].ClassID
 for _,r:=range v.Rows{if r.ID==""||r.ClassID==""||r.ClassID!=class||r.Number<1||r.Number>150||ids[r.ID]||numbers[r.Number]{return errors.New("invalid result seat")};ids[r.ID]=true;numbers[r.Number]=true
 if game=="infinite-stairs"{if r.Score==nil||*r.Score<0||r.Rank==nil||*r.Rank<1||*r.Rank>len(v.Rows){return errors.New("invalid race score")}}else if r.Score!=nil||r.Rank!=nil{return errors.New("individual score not allowed for coop")}
 }
 if game=="infinite-stairs"{if v.Mode!="race"||v.Reason!="race-complete"||v.Metrics!=nil{return errors.New("invalid race outcome")};return nil}
 if v.Mode!="coop"||v.Reason!="cooperative-complete"{return errors.New("invalid coop outcome")}
 keys:=[]string{"score","combo","miss"};if game=="fish-bread"{keys=[]string{"earned","served","lost","combo"}}
 if len(v.Metrics)!=len(keys){return errors.New("invalid coop metrics")};for _,k:=range keys{var n *int;if json.Unmarshal(v.Metrics[k],&n)!=nil||n==nil||*n<0{return errors.New("invalid coop metric")}}
 return nil
}
