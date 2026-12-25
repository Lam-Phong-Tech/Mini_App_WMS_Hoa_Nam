import sys,glob,cv2,qrcode
from PIL import Image,ImageDraw,ImageFont
v,out=sys.argv[1:3];url=f'https://zalo.me/s/1760850009175431684/?env=TESTING&version={v}'
q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,box_size=24,border=4);q.add_data(url);q.make(fit=True)
i=q.make_image(fill_color='black',back_color='white').convert('RGB')
f=ImageFont.truetype(glob.glob('/usr/share/fonts/**/DejaVuSans-Bold.ttf',recursive=True)[0],38)
o=Image.new('RGB',(i.width,i.height+90),'white');o.paste(i,(0,0));d=ImageDraw.Draw(o);t=f'Hoa Nam · bản thử {v}';d.text(((o.width-d.textlength(t,font=f))/2,i.height-20),t,font=f,fill='#0d1f29');o.save(out)
for k in (1,.5,.3):
    m=cv2.imread(out);m=cv2.resize(m,None,fx=k,fy=k,interpolation=cv2.INTER_AREA);r=cv2.QRCodeDetector().detectAndDecode(m)[0];print(k,r==url,r)
