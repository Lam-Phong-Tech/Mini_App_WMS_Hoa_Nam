"""Fresh cloud simulator only. No WMS login, inventory command or user data."""
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import time
import unicodedata

root = Path(os.environ['CM_BUILD_DIR'])
app = root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
state_file = root/'ios-simulator-device.json'
build = os.environ.get('BUILD_NUMBER','manual')
owned_name = 'HoaNam-Validation-'+build
prepare = '--prepare' in sys.argv
owned_uid = None
proof = {'status':'PREPARING' if prepare else 'RUNNING', 'loginAttempted':False,
         'businessWrites':False, 'testFlightDeliveryClaimed':False, 'stageDurationsSeconds':{}}


def save_proof():
    (root/'ios-simulator-smoke.json').write_text(json.dumps(proof,indent=2),encoding='utf8')


def run(*args, timeout=60):
    stage = ' '.join(args[:3])
    started = time.monotonic()
    print('Simulator stage: '+stage, flush=True)
    try:
        return subprocess.check_output(args,text=True,timeout=timeout,stderr=subprocess.PIPE).strip()
    except Exception as error:
        detail = getattr(error,'stderr',None)
        if isinstance(detail,bytes): detail = detail.decode('utf8','replace')
        proof.update(status='FAIL',failedStage=stage,errorType=type(error).__name__,
                     systemDiagnostic=detail[:1600] if detail else None)
        if detail: print(detail[:1600],flush=True)
        raise
    finally:
        proof['stageDurationsSeconds'][stage] = round(time.monotonic()-started,3)
        save_proof()


def find_owned(uid):
    assert re.fullmatch(r'[0-9A-Fa-f-]{36}',uid), 'Invalid owned simulator UUID'
    inventory = json.loads(run('xcrun','simctl','list','devices','-j'))['devices']
    actual = [(rid,d) for rid,devices in inventory.items() for d in devices if d['udid']==uid]
    assert len(actual)==1 and actual[0][1]['name']==owned_name, 'Simulator owner mismatch'
    assert actual[0][0].startswith('com.apple.CoreSimulator.SimRuntime.iOS-')
    assert actual[0][1].get('isAvailable') is True, 'Owned simulator unavailable'
    return actual[0]


try:
    if prepare:
        types = json.loads(run('xcrun','simctl','list','devicetypes','-j'))['devicetypes']
        device = next((d for d in types if d['name']=='iPhone 17'),
                      next(d for d in types if d['name'].startswith('iPhone ')))
        # CoreSimulator chooses a compatible runtime. Choosing the largest OS
        # version ourselves can select an unrelated hardware-specific runtime.
        uid = run('xcrun','simctl','create',owned_name,device['identifier'])
        runtime_id,actual = find_owned(uid)
        reported = actual.get('deviceTypeIdentifier')
        assert reported is None or reported==device['identifier']
        state = {'build':build,'udid':uid,'name':owned_name,'deviceType':device['identifier'],
                 'deviceTypeReported':reported,'runtime':runtime_id,'runtimeSource':'CORE_SIMULATOR_CREATED_DEVICE'}
        state_file.write_text(json.dumps(state,indent=2),encoding='utf8')
        run('xcrun','simctl','boot',uid)
        proof.update(status='PREPARED',simulatorUDID=uid,deviceType=device['identifier'],runtime=runtime_id)
        print('Compatible fresh simulator started: '+json.dumps(state),flush=True)
    else:
        assert app.is_dir(), 'Native simulator application missing'
        state = json.loads(state_file.read_text(encoding='utf8'))
        assert state['build']==build and state['name']==owned_name, 'Simulator build mismatch'
        uid = state['udid']
        runtime_id,actual = find_owned(uid)
        assert runtime_id==state['runtime'], 'Simulator runtime changed'
        owned_uid = uid
        run('xcrun','simctl','bootstatus',uid,'-b',timeout=300)
        # This is an installation budget, not a WMS API timeout. No install retry.
        run('xcrun','simctl','install',uid,str(app),timeout=180)
        launch = run('xcrun','simctl','launch',uid,'vn.info.lptech.wmshoanam',timeout=90)
        container = Path(run('xcrun','simctl','get_app_container',uid,'vn.info.lptech.wmshoanam','data'))
        readiness = container/'Library/Caches/ios-bridge-readiness.json'
        marker = None
        for _ in range(20):
            if readiness.is_file():
                try: marker = json.loads(readiness.read_text(encoding='utf8'))
                except (ValueError,OSError): pass
            if marker: break
            time.sleep(3)
        run('xcrun','simctl','io',uid,'screenshot',str(root/'ios-login-smoke.png'))
        proof['nativeBridges'] = marker
        print('Native bridge presence: '+json.dumps(marker),flush=True)
        assert marker and all(marker['modules'].values()), 'Native bridges missing; do not publish'
        assert set(marker['modules'])=={'WmsSecureSession','P14RecoveryEntropy','P12Documents','P18Preview','WmsNfc','WmsMediaPermissions','HNImageQrScanner'}
        assert marker['bundleId']=='vn.info.lptech.wmshoanam' and marker['version']=='1.0.132'
        texts = json.loads(run('swift',str(Path(__file__).with_name('ios-login-ocr.swift')),
                               str(root/'ios-login-smoke.png'),timeout=90))
        normalized = unicodedata.normalize('NFKD',' '.join(texts).lower().replace('đ','d')).encode('ascii','ignore').decode()
        proof['loginScreenTextChecks'] = {'email':'email' in normalized,'password':'mat khau' in normalized,'login':'dang nhap' in normalized}
        print('Fresh login UI checks: '+json.dumps(proof['loginScreenTextChecks']),flush=True)
        assert all(proof['loginScreenTextChecks'].values()), 'Login UI missing; do not publish'
        pid = re.search(r':\s*([0-9]+)\s*$',launch)
        assert pid, 'App launch PID missing'
        os.kill(int(pid.group(1)),0)  # Probe only; sends no signal to the owned app.
        proof.update(status='PASS',simulatorUDID=uid,deviceType=state['deviceType'],runtime=runtime_id,launch=launch)
        print('Fresh login UI and native bridges verified; no WMS login performed',flush=True)
except Exception as error:
    proof.update(status='FAIL',errorType=type(error).__name__)
    raise
finally:
    if owned_uid:
        try:
            result = subprocess.run(['xcrun','simctl','shutdown',owned_uid],capture_output=True,timeout=30)
            proof['cleanup'] = 'SHUTDOWN' if result.returncode==0 else 'WORKER_CLEANUP_PENDING'
        except subprocess.TimeoutExpired:
            proof['cleanup'] = 'WORKER_CLEANUP_PENDING'
    save_proof()
