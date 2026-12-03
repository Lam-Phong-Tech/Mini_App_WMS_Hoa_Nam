"""Fresh cloud simulator, no login, inventory command, secret or pre-existing user data."""
from pathlib import Path
import subprocess,json,os,re,time
root=Path(os.environ['CM_BUILD_DIR']);app=root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
assert app.is_dir()
def run(*args,timeout=60):return subprocess.check_output(args,text=True,timeout=timeout).strip()
types=json.loads(run('xcrun','simctl','list','devicetypes','-j'))['devicetypes']
runtime=[x for x in json.loads(run('xcrun','simctl','list','runtimes','-j'))['runtimes'] if x.get('isAvailable') and x['identifier'].startswith('com.apple.CoreSimulator.SimRuntime.iOS-')]
assert runtime,'No installed iOS simulator runtime'
target=max(runtime,key=lambda x:tuple(int(p) for p in x['version'].split('.')))
device=next((x for x in types if x['name']=='iPhone 17'),next(x for x in types if x['name'].startswith('iPhone ')))
uid=run('xcrun','simctl','create','HoaNam-Validation-'+os.environ.get('BUILD_NUMBER','manual'),device['identifier'],target['identifier'])
assert re.fullmatch(r'[0-9A-Fa-f-]{36}',uid)
run('xcrun','simctl','boot',uid);run('xcrun','simctl','bootstatus',uid,'-b',timeout=240)
run('xcrun','simctl','install',uid,str(app));launch=run('xcrun','simctl','launch',uid,'vn.info.lptech.wmshoanam')
marker=None
container=Path(run('xcrun','simctl','get_app_container',uid,'vn.info.lptech.wmshoanam','data'))
readiness=container/'Library/Caches/ios-bridge-readiness.json'
for _ in range(12):
 if readiness.is_file():
  try:marker=json.loads(readiness.read_text(encoding='utf8'))
  except (ValueError,OSError):pass
 if marker:break
 time.sleep(3)
run('xcrun','simctl','io',uid,'screenshot',str(root/'ios-login-smoke.png'))
assert marker and all(marker['modules'].values()),'Native iOS bridges did not register; do not publish'
assert marker['bundleId']=='vn.info.lptech.wmshoanam' and marker['version']=='1.0.132'
proof={'simulatorUDID':uid,'deviceType':device['identifier'],'runtime':target['identifier'],'launch':launch,
 'nativeBridges':marker,'loginAttempted':False,'businessWrites':False,'testFlightDeliveryClaimed':False}
(root/'ios-simulator-smoke.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
run('xcrun','simctl','shutdown',uid)
print('Fresh simulator launch and native bridge registration verified; login not performed')
