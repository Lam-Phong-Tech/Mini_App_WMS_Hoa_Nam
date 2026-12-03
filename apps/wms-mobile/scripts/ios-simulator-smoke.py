"""Fresh cloud simulator, no login, inventory command, secret or pre-existing user data."""
from pathlib import Path
import subprocess,json,os,re,time,unicodedata
root=Path(os.environ['CM_BUILD_DIR']);app=root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
assert app.is_dir()
proof={'status':'RUNNING','loginAttempted':False,'businessWrites':False,'testFlightDeliveryClaimed':False,'stageDurationsSeconds':{}}
def run(*args,timeout=60):
 stage=' '.join(args[:3]);start=time.monotonic()
 print('Simulator stage: '+stage,flush=True)
 try:return subprocess.check_output(args,text=True,timeout=timeout,stderr=subprocess.PIPE).strip()
 except Exception as error:
  proof.update(status='FAIL',failedStage=stage,errorType=type(error).__name__);raise
 finally:
  proof['stageDurationsSeconds'][stage]=round(time.monotonic()-start,3)
  (root/'ios-simulator-smoke.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
types=json.loads(run('xcrun','simctl','list','devicetypes','-j'))['devicetypes']
runtime=[x for x in json.loads(run('xcrun','simctl','list','runtimes','-j'))['runtimes'] if x.get('isAvailable') and x['identifier'].startswith('com.apple.CoreSimulator.SimRuntime.iOS-')]
assert runtime,'No installed iOS simulator runtime'
target=max(runtime,key=lambda x:tuple(int(p) for p in x['version'].split('.')))
device=next((x for x in types if x['name']=='iPhone 17'),next(x for x in types if x['name'].startswith('iPhone ')))
uid=run('xcrun','simctl','create','HoaNam-Validation-'+os.environ.get('BUILD_NUMBER','manual'),device['identifier'],target['identifier'])
assert re.fullmatch(r'[0-9A-Fa-f-]{36}',uid)
run('xcrun','simctl','boot',uid);run('xcrun','simctl','bootstatus',uid,'-b',timeout=300)
# Installation on a fresh cloud simulator has its own budget and no retry.
# This does not change any WMS API request timeout or authentication behavior.
run('xcrun','simctl','install',uid,str(app),timeout=180);launch=run('xcrun','simctl','launch',uid,'vn.info.lptech.wmshoanam',timeout=90)
marker=None
container=Path(run('xcrun','simctl','get_app_container',uid,'vn.info.lptech.wmshoanam','data'))
readiness=container/'Library/Caches/ios-bridge-readiness.json'
for _ in range(20):
 if readiness.is_file():
  try:marker=json.loads(readiness.read_text(encoding='utf8'))
  except (ValueError,OSError):pass
 if marker:break
 time.sleep(3)
run('xcrun','simctl','io',uid,'screenshot',str(root/'ios-login-smoke.png'))
proof.update(status='FAIL',nativeBridges=marker)
(root/'ios-simulator-smoke.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
assert marker and all(marker['modules'].values()),'Native iOS bridges did not register; do not publish'
assert set(marker['modules'])=={'WmsSecureSession','P14RecoveryEntropy','P12Documents','P18Preview','WmsNfc','WmsMediaPermissions','HNImageQrScanner'}
assert marker['bundleId']=='vn.info.lptech.wmshoanam' and marker['version']=='1.0.132'
texts=json.loads(run('swift',str(Path(__file__).with_name('ios-login-ocr.swift')),str(root/'ios-login-smoke.png'),timeout=90))
normalized=unicodedata.normalize('NFKD',' '.join(texts).lower().replace('đ','d')).encode('ascii','ignore').decode()
proof['loginScreenTextChecks']={'email':'email' in normalized,'password':'mat khau' in normalized,'login':'dang nhap' in normalized}
assert all(proof['loginScreenTextChecks'].values()),'Fresh login UI did not render; do not publish'
launch_pid=re.search(r':\s*([0-9]+)\s*$',launch)
assert launch_pid,'App launch PID not observed'
os.kill(int(launch_pid.group(1)),0)  # Probe only; sends no signal to the owned app.
proof.update(status='PASS',simulatorUDID=uid,deviceType=device['identifier'],runtime=target['identifier'],launch=launch,
 nativeBridges=marker,loginAttempted=False,businessWrites=False,testFlightDeliveryClaimed=False)
(root/'ios-simulator-smoke.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
run('xcrun','simctl','shutdown',uid)
print('Fresh simulator launch and native bridge registration verified; login not performed')
