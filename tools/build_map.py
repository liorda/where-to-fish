#!/usr/bin/env python3
"""Rebuild the map background: map/detail.json (lakes, rivers, roads, towns, names) and map/relief.webp (shaded relief).
Sources, all open: US Census TIGERweb, Natural Earth, and the Mapzen terrain tiles on AWS.
Needs Pillow and numpy. Run from the repo root: python tools/build_map.py   (about 30 seconds)"""
import collections,concurrent.futures as cf,io,json,math,re,urllib.parse,urllib.request
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
P=json.load(open("places.json",encoding="utf8"))

# 1. rivers and built-up areas
B="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
N=["ne_10m_rivers_lake_centerlines","ne_10m_rivers_north_america","ne_10m_urban_areas"]
def pts(c):
    if not c: return
    if isinstance(c[0],(int,float)): yield c
    else:
        for x in c: yield from pts(x)
def go(n):
    t=''
    try: d=json.loads(urllib.request.urlopen(B+n+".geojson",timeout=50).read())
    except Exception as e: return n,str(e),[]
    k=[f for f in d["features"] if f["geometry"] and any(-124.6<p[0]<-114 and 32.4<p[1]<42.2 for p in pts(f["geometry"]["coordinates"]))]
    return n,'ok',k
with cf.ThreadPoolExecutor(4) as x: R=list(x.map(go,N))
for n,t,k in R:
    print(n,t,len(k))
    if not k: raise SystemExit('missing '+n)
NE={n:k for n,t,k in R}

# 2. lakes and highways
B="https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"
def j(u,q): return json.loads(urllib.request.urlopen(B+u+"?"+urllib.parse.urlencode(dict(f="json",**q)),timeout=60).read())
BB="-124.6,32.4,-114,42.2"
def q(s,i,wh,off,out="NAME,MTFCC"):
    F=[];o=0
    while True:
        d=j(f"{s}/MapServer/{i}/query",dict(where=wh,geometry=BB,geometryType="esriGeometryEnvelope",inSR=4326,outSR=4326,spatialRel="esriSpatialRelIntersects",outFields=out,returnGeometry="true",maxAllowableOffset=off,geometryPrecision=4,resultOffset=o,resultRecordCount=1000))
        if "error" in d: return d["error"]
        F+=d["features"]; o+=len(d["features"])
        if not d.get("exceededTransferLimit") or o>6000 or not d["features"]: return F
def job(a):
    try: return a[0],q(*a[1:])
    except Exception as e: return a[0],str(e)
N=[1,4,20,46,49,58,70,88,89,99,120,152,198,299]
wh="NAME IN ("+",".join(f"'State {k} {n}'" for n in N for k in("Rte","Hwy"))+",'Cabrillo Hwy','Shoreline Hwy','Pacheco Pass Hwy','Golden Chain Hwy','Golden Chain Hwy ')"
J=[("water","Hydro",1,"AREAWATER>2500000 AND MTFCC IN ('H2030','H2040','H2041')",.003,"NAME,MTFCC,AREAWATER"),("prim","Transportation",2,"1=1",.004),("sec","Transportation",3,"NAME LIKE 'US Hwy%'",.004),("st","Transportation",6,wh,.004)]
with cf.ThreadPoolExecutor(3) as x: TG=dict(x.map(job,J))
for n,r in TG.items():
    if not isinstance(r,list) or not r: raise SystemExit(f'{n}: {r}')
    print(n,len(r))

# 3. elevation, resampled to plain longitude and latitude
Z=7; W,E,S,N=-125.2,-113.6,32.0,42.6; n=2**Z
tx=lambda o:(o+180)/360*n; ty=lambda a:(1-math.asinh(math.tan(math.radians(a)))/math.pi)/2*n
X0,X1,Y0,Y1=int(tx(W)),int(tx(E)),int(ty(N)),int(ty(S))
def g(t):
    x,y=t; b=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png",timeout=30).read(); a=np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(float); return t,a[...,0]*256+a[...,1]+a[...,2]/256-32768
T=[(x,y) for x in range(X0,X1+1) for y in range(Y0,Y1+1)]; M=np.zeros(((Y1-Y0+1)*256,(X1-X0+1)*256))
with cf.ThreadPoolExecutor(4) as p:
    for (x,y),a in p.map(g,T): M[(y-Y0)*256:(y-Y0+1)*256,(x-X0)*256:(x-X0+1)*256]=a
H=1100; Wd=round(H*(E-W)/(N-S)*math.cos(math.radians(37.3)))
la=N-(np.arange(H)+.5)/H*(N-S); lo=W+(np.arange(Wd)+.5)/Wd*(E-W)
r=np.array([(ty(a)-Y0)*256-.5 for a in la]); c=np.array([(tx(o)-X0)*256-.5 for o in lo]); r0=r.astype(int);c0=c.astype(int);fr=(r-r0)[:,None];fc=(c-c0)[None]
D=M[np.ix_(r0,c0)]*(1-fr)*(1-fc)+M[np.ix_(r0+1,c0)]*fr*(1-fc)+M[np.ix_(r0,c0+1)]*(1-fr)*fc+M[np.ix_(r0+1,c0+1)]*fr*fc
print(len(T),"tiles",D.shape,"min/max m",D.min(),D.max(),"Whitney area",D[int((N-36.58)/(N-S)*H),int((-118.29-W)/(E-W)*Wd)])

# 4. simplify and write
W,E,S,N=-125.2,-113.6,32.0,42.6
def dp(p,t):
    if len(p)<3: return p
    keep=[False]*len(p); keep[0]=keep[-1]=True; st=[(0,len(p)-1)]
    while st:
        a,b=st.pop(); (x1,y1),(x2,y2)=p[a],p[b]; dx,dy=x2-x1,y2-y1; L=math.hypot(dx,dy); m,mi=0,0
        for i in range(a+1,b):
            x,y=p[i]; d=abs(dy*(x-x1)-dx*(y-y1))/L if L else math.hypot(x-x1,y-y1)
            if d>m: m,mi=d,i
        if m>t: keep[mi]=True; st+=[(a,mi),(mi,b)]
    return [q for q,k in zip(p,keep) if k]
def ring(p,t):
    if len(p)<5: return p
    h=len(p)//2; return dp(p[:h+1],t)[:-1]+dp(p[h:],t)
flat=lambda p:[round(v,3) for q in p for v in q]
inb=lambda p:any(W<x<E and S<y<N for x,y in p)
def area(p): return abs(sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p))))/2
# lakes: bays, rivers, salt ponds and dry sinks are left out
lakes=[]
for f in TG["water"]:
    n=f["attributes"]["NAME"] or ""
    if re.search(r"\bRiv\b|Slough|Evap|Bay|Sump|Sink|Channel|Cnl|Carson Lk|Humboldt Lk|Artesia|Dry|Big Water|Mallard|Foxtail|Pintail",n) or not n: continue
    r=max(f["geometry"]["rings"],key=area); q=ring(r,.0025)
    if len(q)>3 and -124.5<q[0][0]<-114.2 and (q[0][0]<-118.5 or q[0][1]<38 ) and area(q)>.0003: lakes.append(flat(q))
def lines(o,mn=.03,t=.004):
    out=[]
    for l in o:
        if inb(l):
            q=dp(l,t); 
            if sum(math.dist(a,b) for a,b in zip(q,q[1:]))>mn: out.append(q)
    return out
def merge(ls,eps=.004):
    ls=[list(map(tuple,l)) for l in ls]; ch=True
    while ch:
        ch=False
        for i in range(len(ls)):
            for j in range(len(ls)):
                if i!=j and math.dist(ls[i][-1],ls[j][0])<eps: ls[i]+=ls[j][1:]; del ls[j]; ch=True; break
                if i<j and math.dist(ls[i][-1],ls[j][-1])<eps: ls[i]+=ls[j][::-1][1:]; del ls[j]; ch=True; break
                if i<j and math.dist(ls[i][0],ls[j][0])<eps: ls[i]=ls[j][::-1]+ls[i][1:]; del ls[j]; ch=True; break
            if ch: break
    return ls
rv=[]
for k in("ne_10m_rivers_lake_centerlines","ne_10m_rivers_north_america"):
    for f in NE[k]:
        g=f["geometry"]; c=g["coordinates"] if g["type"].startswith("Multi") else [g["coordinates"]]
        if f["properties"].get("name") in("Reese","Humboldt","Quinn","Bruneau","Owyhee","White","Meadow Valley","Muddy","Virgin"): continue
        rv+=[[tuple(p[:2]) for p in l] for l in c]
rivers=[flat(q) for q in lines(merge(rv))]
# roads: divided highways are drawn as two lines in the source, so keep one of any near-parallel pair
def cls(n):
    if n in("Cabrillo Hwy","Shoreline Hwy"): return "S1"
    if n=="Pacheco Pass Hwy": return "S152"
    if (n or "").startswith("Golden Chain"): return "S49"
    m=re.match(r"I- ?(\d+)$",n or ""); 
    if m: return "I"+m[1]
    m=re.match(r"US Hwy (6|50|95|97|101|199|395)( [NSEW])?$|US Hwy (101)N$",n or "")
    if m: return "U"+(m[1] or m[3])
    m=re.match(r"State (?:Rte|Hwy) (99|299|58|46|152|1|49|89|70|20|198|4|88|120)( [NS])?$",n or "")
    return "S"+m[1] if m else None
C=.012; seen={}; roads={}
cand=[(cls(f["attributes"]["NAME"]),l) for s in("prim","sec","st") for f in TG[s] for l in f["geometry"]["paths"]]
by={}
for k,l in cand:
    if k and inb([tuple(p) for p in l]): by.setdefault(k,[]).append([tuple(p) for p in l])
def dens(l,d=.004):
    o=[]
    for a,b in zip(l,l[1:]):
        n=max(1,int(math.dist(a,b)/d)); o+=[(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(n)]
    return o+[l[-1]]
for k,ls in by.items():
    grid={}; out=[]
    if k=="S99": # the source names a stretch of I-5 both ways
        for l in by["I5"]:
            for p in dens(l): grid.setdefault((int(p[0]/C),int(p[1]/C)),[]).append(p)
    for i,l in enumerate(sorted(ls,key=lambda l:-sum(math.dist(a,b) for a,b in zip(l,l[1:])))):
        cur=[]; mine=[]
        for p in dens(l):
            c=(int(p[0]/C),int(p[1]/C)); near=any(math.dist(p,q)<C*.8 for x in(-1,0,1) for y in(-1,0,1) for q in grid.get((c[0]+x,c[1]+y),()))
            if near:
                if len(cur)>1: cur.append(p); out.append(cur)
                cur=[p]
            else: cur.append(p); mine.append(p)
        if len(cur)>1: out.append(cur)
        for p in mine: grid.setdefault((int(p[0]/C),int(p[1]/C)),[]).append(p)
    roads[k]=[flat(q) for q in lines(merge(out,.014),.03,.004)]
ln=lambda v:sum(math.dist(r[i:i+2],r[i+2:i+4]) for r in v for i in range(0,len(r)-2,2))
print('length',{k:round(ln(v),2) for k,v in roads.items()})
roads={k:v for k,v in roads.items() if ln(v)>(.7 if k[0]=='S' else .12)}
urban=[]
for f in NE["ne_10m_urban_areas"]:
    g=f["geometry"]; c=g["coordinates"] if g["type"]=="MultiPolygon" else [g["coordinates"]]
    for p in c:
        r=[tuple(q[:2]) for q in p[0]]
        if area(r)>.004 and inb(r): urban.append(flat(ring(r,.006)))
peaks=[["Mt Shasta",41.409,-122.195,14179],["Lassen Peak",40.488,-121.505,10457],["Mt Whitney",36.579,-118.292,14505],["Mt Diablo",37.882,-121.914,3849],["Mt Tamalpais",37.929,-122.578,2572],["Mt Hamilton",37.342,-121.643,4265],["Half Dome",37.746,-119.533,8842],["Junipero Serra Peak",36.145,-121.419,5862],["Mt Pinos",34.813,-119.145,8847],["Mt San Antonio",34.289,-117.646,10064],["San Gorgonio",34.099,-116.825,11503],["White Mountain",37.634,-118.256,14252],["Mt St Helena",38.669,-122.633,4342],["Sutter Buttes",39.206,-121.82,2122]]
areas=[["Sierra Nevada",38.25,-119.95],["Sierra Nevada",36.9,-118.75],["Sacramento Valley",39.45,-122.0],["San Joaquin Valley",36.55,-120.05],["Coast Ranges",39.6,-123.2],["Diablo Range",37.0,-121.2],["Klamath Mountains",41.3,-123.2],["Mojave Desert",35.0,-116.9],["Santa Lucia Range",36.05,-121.3],["Cascades",41.0,-121.7],["Modoc Plateau",41.5,-120.8],["Transverse Ranges",34.65,-119.3],["Nevada",39.3,-118.3],["Sacramento Valley",38.95,-121.9],["Sacramento Valley",39.9,-122.15],["San Joaquin Valley",37.2,-120.75],["San Joaquin Valley",35.7,-119.4],["Coast Ranges",38.9,-122.95],["Coast Ranges",40.4,-123.5],["Coast Ranges",36.3,-121.0],["Sierra Nevada",39.5,-120.75],["Sierra Nevada",37.6,-119.5],["Sierra Nevada",38.6,-120.3],["Nevada",38.6,-119.0],["Mojave Desert",35.1,-117.9],["Santa Cruz Mtns",37.12,-122.0]]
json.dump(dict(box=[W,E,S,N],lakes=lakes,rivers=rivers,roads=roads,urban=urban,peaks=peaks,areas=areas),open("map/detail.json","w"),separators=(",",":"))
print("lakes",len(lakes),"rivers",len(rivers),"roads",{k:len(v) for k,v in roads.items()},"urban",len(urban))
# relief: light from the north-west, black = shade, white = light, strength in the alpha channel
D=np.maximum(D,-90); H,Wd=D.shape
cy=(N-S)/H*111200; cx=(E-W)/Wd*111200*math.cos(math.radians(37.3)); gy,gx=np.gradient(D,cy,cx); z=7
nx,ny,nz=-gx*z,gy*z,np.ones_like(D); L=np.sqrt(nx**2+ny**2+nz**2); lx,ly,lz=-.5,.5,.7071
sh=(nx*lx+ny*ly+nz*lz)/L-lz; hyp=np.clip((D-300)/3200,0,1)**.8
dark=np.clip(-sh*.85,0,.62); lite=np.clip(sh*1.25,0,.55); dark=np.maximum(dark,0)+hyp*.10
a=np.where(dark>=lite,dark,lite); v=np.where(dark>=lite,0,255).astype("uint8")
m=Image.new("L",(Wd*2,H*2),0); d=ImageDraw.Draw(m)
for rs in P["land"].values():
    for r in rs: d.polygon([((r[i]-W)/(E-W)*Wd*2,(N-r[i+1])/(N-S)*H*2) for i in range(0,len(r),2)],fill=255)
m=np.asarray(m.resize((Wd,H)).filter(ImageFilter.MaxFilter(3)))/255.
A=Image.fromarray((np.clip(a*m,0,1)*255).astype("uint8")); I=Image.merge("LA",(Image.fromarray(v),A)).convert("RGBA"); I=I.resize((round(Wd*.8),round(H*.8)),Image.LANCZOS); I.save("map/relief.webp",quality=20,alpha_quality=35,method=6)
