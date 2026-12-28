#!/usr/bin/env python3
"""Collect the two California Fish and Wildlife pages a browser cannot read directly:
low-flow river closures and the trout planting schedule. Writes state.json. Standard library only."""
import json,re,html,time,urllib.request,urllib.parse,http.cookiejar,pathlib
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
NOW=datetime.now(ZoneInfo("America/Los_Angeles")); ROOT=pathlib.Path(__file__).resolve().parent.parent; fails=[]
UA={"User-Agent":"personal-fishing-forecast/1.0","Accept":"*/*"}
# spot id: water name in the state schedule, then @county where two waters share a name
PLANT={
 "lake-shasta": "^Shasta Lake",
 "whiskeytown": "Whiskeytown",
 "lewiston": "^Lewiston",
 "almanor": "Almanor",
 "oroville": "Oroville",
 "collins": "Collins",
 "donner": "Donner",
 "tahoe": "Tahoe",
 "pillsbury": "Pillsbury",
 "mendocino": "Lake Mendocino",
 "berryessa": "Berryessa",
 "alpine-bon-tempe": "Bon Tempe",
 "san-pablo": "San Pablo Res",
 "lafayette": "Lafayette",
 "contra-loma": "Contra Loma",
 "los-vaqueros": "Vaqueros",
 "chabot": "Lake Chabot|^Chabot@Alameda",
 "chabot-vallejo": "Lake Chabot|^Chabot@Solano",
 "temescal": "Temescal",
 "hidden-valley": "^Hidden Valley@Contra Costa",
 "herman": "Lake Herman|^Herman Lake",
 "lakeshore-park": "^Lakeshore Park@Alameda",
 "lagoon-valley": "Lagoon Valley",
 "ralphine": "Ralphine",
 "foothill-pond": "^Foothill Reg",
 "merced": "Merced Lake|Lake Merced",
 "quarry-lakes": "Quarry|Horseshoe Lake",
 "shadow-cliffs": "Shadow Cliff",
 "del-valle": "Del Valle",
 "coyote": "Coyote",
 "el-estero": "El Estero",
 "folsom": "Folsom Lake",
 "rancho-seco": "Rancho Seco",
 "amador": "Amador",
 "camanche": "Camanche",
 "new-melones": "Melones",
 "don-pedro": "Don Pedro",
 "mcclure": "McClure",
 "modesto-res": "Modesto Res",
 "eastman": "Eastman",
 "bass-lake": "^Bass Lake",
 "millerton": "Millerton",
 "shaver": "Shaver",
 "pine-flat": "Pine Flat Res|Pine Flat Lake",
 "kaweah": "Kaweah Res|Lake Kaweah",
 "pleasant-valley": "Pleasant Valley Res",
 "isabella": "Isabella",
 "san-antonio": "San Antonio",
 "santa-margarita": "Santa Margarita",
 "lopez": "Lopez",
 "cachuma": "Cachuma",
 "casitas": "Casitas",
 "castaic": "Castaic",
 "pyramid": "Pyramid",
 "silverwood": "Silverwood",
 "big-bear": "Big Bear",
 "perris": "Perris",
 "diamond-valley": "Diamond Valley",
 "dixon": "Dixon",
 "jennings": "Jennings",
 "san-joaquin": "San Joaquin River",
 "kings": "Kings River",
 "owens": "^Owens River",
 "kern": "Kern River"
}
def get(u,js=False):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40) as r: return r.read().decode("utf8","ignore")
        except Exception as e: err=e; time.sleep(3*(i+1))
    fails.append(f"{u} {err}"); return None
LOWUP=[]
def lowflow():
    out={}
    for p in("North-Coast","Central-Coast","South-Central-Coast"):
        t=get("https://wildlife.ca.gov/Fishing/Inland/Low-Flow/"+p,js=False) or ""
        rows=[[re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]+>","",c))).strip() for c in re.findall(r"(?s)<t[hd][^>]*>(.*?)</t[hd]>",x)] for x in re.findall(r"(?s)<tr.*?</tr>",t)]
        head=next((x for x in rows if x and x[0]=="Date"),None)
        if not head: fails.append("low flow table missing: "+p); continue
        for x in rows:
            if re.match(r"\d+/\d+/\d{4}$",x[0] if x else ""):
                d=datetime.strptime(x[0],"%m/%d/%Y").strftime("%Y-%m-%d")
                try: LOWUP.append(datetime.strptime(x[1],"%m/%d/%Y %I:%M %p").isoformat()[:16])
                except ValueError: pass
                for h,v in list(zip(head,x))[2:]: out.setdefault(h.split(" /")[0].strip(),{}).setdefault(d,v)
    return out
def plants():
    """CDFW planting schedule, last 45 days and next 2 weeks"""
    op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); op.addheaders=[("User-Agent","Mozilla/5.0")]
    try:
        t=op.open("https://nrm.dfg.ca.gov/fishplants/",timeout=40).read().decode("utf8","ignore")
        tok=re.search(r'name="__RequestVerificationToken"[^>]*value="([^"]+)"',t).group(1)
        q=[("draw",1),("start",0),("length",3000),("order[0][column]",0),("order[0][dir]","desc"),("search[value]",""),("PlantTimeFrame",1),("StartDate",(NOW-timedelta(days=45)).strftime("%Y-%m-%d")),("EndDate",(NOW+timedelta(days=14)).strftime("%Y-%m-%d")),("__RequestVerificationToken",tok)]
        for i,c in enumerate(["WeekOfPlant","","","WaterName","Counties","FishType","FishSize","Program"]): q+=[(f"columns[{i}][data]",c),(f"columns[{i}][orderable]","true"),(f"columns[{i}][searchable]","true")]
        d=json.loads(op.open("https://nrm.dfg.ca.gov/FishPlants/PublicPlantSearch/PlantsResults",urllib.parse.urlencode(q).encode(),timeout=60).read())
        return d.get("data",[])
    except Exception as e: fails.append(f"plants {e}"); return []

PIERS="https://services2.arcgis.com/Uq9r85Potqm3MfRV/arcgis/rest/services/biosds3090_fmu/FeatureServer/0/query?where=1%3D1&outFields=pier,notes&returnGeometry=false&f=json"
def piers():
    """What changed in the state's pier list since scripts/piers.json was last reviewed"""
    try: now={x["attributes"]["pier"].strip():"closed" in (x["attributes"]["pier"]+(x["attributes"]["notes"] or "")).lower() for x in json.loads(get(PIERS))["features"]}
    except Exception as e: fails.append(f"piers {e}"); return None
    if len(now)<100: fails.append(f"pier list too short: {len(now)}"); return None
    known=json.loads((ROOT/"scripts/piers.json").read_text(encoding="utf-8"))
    return {"changed":[f"new: {n}" for n in now if n not in known]+[f"gone: {n}" for n in known if n not in now]+[("closed: " if now[n] else "reopened: ")+n for n in now if n in known and now[n]!=known[n]]}

def main():
    f=ROOT/"state.json"; old=json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    low=lowflow(); pl=plants(); now=NOW.isoformat()[:16]; new=dict(old)
    # a failed page keeps its last good copy and its old date
    if len(low)>=15: new.update(low=low,lowUpdated=max(LOWUP) if LOWUP else None,lowMade=now)
    if pl:
        ok=lambda p:"Trout" in (p.get("FishType") or "") or "Salmon" in (p.get("FishType") or "")
        hit=lambda p,v:re.search(v.split("@")[0],p.get("WaterName") or "",re.I) and v.partition("@")[2] in (p.get("Counties") or "")
        new.update(plants={k:sorted({(p.get("WeekOfPlant") or "").strip() for p in pl if ok(p) and hit(p,v)}) for k,v in PLANT.items()},plantsMade=now)
    pr=piers()
    if pr: new.update(piers=pr,piersMade=now)
    f.write_text(json.dumps(new,separators=(",",":"),ensure_ascii=False),encoding="utf-8"); print("low",len(low),"plants",len(pl),"piers",pr and pr["changed"],"fails",fails)
main()
