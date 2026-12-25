# python3 -I luoi.py out.png cot rong img… : lưới ảnh, có tên
import sys,os
from PIL import Image,ImageDraw,ImageFont
import glob
out,cot,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);fs=sys.argv[4:]
F=ImageFont.truetype(glob.glob('/usr/share/fonts/**/DejaVuSans-Bold.ttf',recursive=True)[0],15)
im=[Image.open(f).convert('RGB') for f in fs];im=[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in im]
rows=[im[i:i+cot] for i in range(0,len(im),cot)];hs=[max(i.height for i in r)+22 for r in rows]
c=Image.new('RGB',(cot*(w+10),sum(hs)),'#777');d=ImageDraw.Draw(c);y=0;k=0
for r,h in zip(rows,hs):
    x=0
    for i in r:
        d.text((x+3,y+2),'/'.join(fs[k].split('/')[-2:])[:-4],font=F,fill='white');c.paste(i,(x,y+20));x+=w+10;k+=1
    y+=h
c.save(out);print(c.size,len(fs))
