# Tải danh sách sản phẩm thật của máy chủ thử (chỉ đọc, công khai) về .tmp/audit/that/sp.json cho lib/offline.cjs và lib/chi-tiet.cjs.
import json,urllib.request,time,os
D=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..','.tmp','audit','that'));os.makedirs(D+'/img',exist_ok=True)
base='https://khohoanamdev.lptech.info.vn/api/v1/public/products'
out=[];cur=None;n=0
while True:
    u=base+'?limit=50'+(f'&cursor={cur}' if cur else '')
    req=urllib.request.Request(u,headers={'User-Agent':'qa-read-only','Accept':'application/json'})
    d=json.load(urllib.request.urlopen(req,timeout=30)); n+=1
    data=d['data']; items=data if isinstance(data,list) else data.get('items') or data.get('products')
    out+=items
    pg=data.get('page_info') or {}
    cur=pg.get('next_cursor')
    if n==1: print(json.dumps(pg)[:300], list(items[0].keys()))
    if not cur or n>30: break
    time.sleep(.25)
json.dump(out,open(D+'/sp.json','w'),ensure_ascii=False)
print(len(out),n)
