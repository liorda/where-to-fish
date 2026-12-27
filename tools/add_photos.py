#!/usr/bin/env python3
"""Download queued Wikimedia Commons photos, a few at a time, and rebuild photos/thumbs.jpg.
Needs Pillow. Run from the repo root: python tools/add_photos.py [how many, default 15]
Wikimedia limits downloads (about 10 to 20 per 10 minutes). This stops when told to wait. Run it again later.
Look at every new photo before committing: some queued files may not show the right water."""
import io,json,pathlib,sys,time,urllib.error,urllib.request
from PIL import Image,ImageOps
R=pathlib.Path(__file__).resolve().parent.parent; PJ=R/"photos/photos.json"; O=json.loads(PJ.read_text(encoding="utf-8")); Q=json.loads((R/"tools/photo_queue.json").read_text(encoding="utf-8"))
UA={"User-Agent":"where-to-fish/1.0 (https://github.com/liorda/where-to-fish)"}; want=int(sys.argv[1]) if len(sys.argv)>1 else 15; got=[]
for q in Q:
    if len(got)>=want: break
    if q["id"] in O: continue
    try: b=urllib.request.urlopen(urllib.request.Request(q["url"],headers=UA),timeout=60).read()
    except urllib.error.HTTPError as e:
        if e.code==429: print("Asked to wait",e.headers.get("retry-after"),"seconds. Run this again later."); break
        print(q["id"],"failed",e.code); continue
    im=ImageOps.exif_transpose(Image.open(io.BytesIO(b))).convert("RGB"); im.thumbnail((820,560)); f=f"photos/{q['id']}-1.jpg"; im.save(R/f,quality=74,progressive=True)
    O[q["id"]]=dict(n=0,p=[dict(f=f,c=q["caption"],by=q["by"],l=q["license"],u=q["page"])]); got.append(q["id"]); print("added",f); time.sleep(3)
ids=[k for k in O if k!="_rows"]; rows=(len(ids)+11)//12; S=Image.new("RGB",(12*96,rows*96))
for n,k in enumerate(ids): O[k]["n"]=n; S.paste(ImageOps.fit(Image.open(R/O[k]["p"][0]["f"]).convert("RGB"),(96,96),Image.LANCZOS),(n%12*96,n//12*96))
O["_rows"]=rows; S.save(R/"photos/thumbs.jpg",quality=78); PJ.write_text(json.dumps(O,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
print(len(got),"added,",sum(q["id"] not in O for q in Q),"still queued,",len(ids),"spots have photos")
