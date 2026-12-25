# Đăng nhập zmp-cli bằng QR: tự nhập App ID, chọn QR, xuất ảnh ra `.tmp/zalo/qr.png`, ghi trạng thái ra `.tmp/zalo/state`.
import os,pty,re,select,struct,fcntl,termios,time,sys
from PIL import Image,ImageDraw
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'));D=R+'/.tmp/zalo/';os.makedirs(D,exist_ok=True)
def state(s): open(D+'state','w').write(s)
for n in('qr.png','state'):
    if os.path.exists(D+n): os.remove(D+n)
pid,fd=pty.fork()
if pid==0:
    os.chdir(R); os.execvp('npx',['npx','zmp-cli','login'])
fcntl.ioctl(fd,termios.TIOCSWINSZ,struct.pack('HHHH',120,200,0,0))
buf='';step=0;end=time.time()+110
while time.time()<end:
    if select.select([fd],[],[],1)[0]:
        try:d=os.read(fd,65536)
        except OSError:break
        if not d:break
        buf+=d.decode('utf8','replace')
    t=re.sub(r'\x1b\[[0-9;?]*[A-Za-z]','',buf)
    if step==0 and '? Mini App ID' in t and 'Login Via QR' not in t: time.sleep(.4);os.write(fd,b'1760850009175431684\r');step=1
    elif step<2 and 'Login Via QR' in t: time.sleep(.4);os.write(fd,b'\r');step=2
    elif step==2:
        L=[l.strip('\r') for l in t.split('\n')]
        L=[l for l in L if len(l)>=25 and set(l)<=set('▄▀█ ')]
        if len(L)>=20 and len(L)*2>=len(L[0]) and 'Time out' in t[t.rfind(L[-1]):]:
            w=max(map(len,L));im=Image.new('RGB',(w,len(L)*2),'black');p=im.load()
            for y,l in enumerate(L):
                for x,c in enumerate(l):
                    if c in'▀█':p[x,2*y]=(255,)*3
                    if c in'▄█':p[x,2*y+1]=(255,)*3
            im=im.resize((w*16,len(L)*32),0);o=Image.new('RGB',(im.width+160,im.height+160),'white');o.paste(im,(80,80));o.save(D+'qr.tmp.png');os.rename(D+'qr.tmp.png',D+'qr.png');state('waiting');step=3
    if 'Login Success' in t: state('success');time.sleep(2);break
    if re.search(r'Login failed|Token Invalid|imeout exceeded',t): state('failed');break
else: state('timeout')
if not os.path.exists(D+'state') or open(D+'state').read()=='waiting': state('ended')
tail=re.sub(r'\x1b\[[0-9;?]*[A-Za-z]','',buf)[-300:];open(D+'tail','w').write(tail)
try: os.kill(pid,15)
except OSError: pass
