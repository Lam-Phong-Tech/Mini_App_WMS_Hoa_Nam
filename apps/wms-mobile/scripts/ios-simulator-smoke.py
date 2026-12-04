"""Fresh cloud simulator only. No WMS login, inventory command or user data."""
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import base64
import hashlib
from ios_startup_screen import startup_screen
from ios_startup_interaction import interact

root = Path(os.environ['CM_BUILD_DIR'])
app = root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
state_file = root/'ios-simulator-device.json'
build = os.environ.get('BUILD_NUMBER','manual')
owned_name = 'HoaNam-Validation-'+build
prepare = '--prepare' in sys.argv
owned_uid = None
launch_started = None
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


def redact(text):
    text = re.sub(r'-----BEGIN [^-]*PRIVATE KEY-----.*?-----END [^-]*PRIVATE KEY-----','[redacted]',text,flags=re.S)
    text = re.sub(r'(?i)Bearer\s+[A-Za-z0-9._-]+','Bearer [redacted]',text)
    return re.sub(r'(?im)^.*(?:authorization|cookie|password|access_token|refresh_token|proof)["\s]*[:=].*$','[redacted credential diagnostic]',text)


def verify_simulator_signature():
    before = subprocess.run(['codesign','--verify','--deep','--strict',str(app)],capture_output=True)
    proof['simulatorSignatureBeforeValid'] = before.returncode==0
    if before.returncode:
        # An arm64 simulator executable also needs valid local code signatures.
        # Sign only our own test bundle, inside out. No OS security setting or
        # Apple distribution identity is changed by ad-hoc simulator signing.
        nested = list(app.rglob('*.framework'))+list(app.rglob('*.dylib'))
        for item in sorted(nested,key=lambda p:len(p.parts),reverse=True):
            assert item.resolve().is_relative_to(app.resolve()), 'External signing path forbidden'
            run('codesign','--force','--sign','-','--timestamp=none',str(item))
        run('codesign','--force','--sign','-','--timestamp=none',str(app))
    run('codesign','--verify','--deep','--strict',str(app))
    proof['simulatorSignatureVerified'] = True


def startup_diagnostics(uid):
    diagnostic = {'freshOwnedSimulator':True,'wmLoginAttempted':False,'crashReports':[]}
    try:
        logs = subprocess.run(['xcrun','simctl','spawn',uid,'log','show','--last','3m',
                               '--style','compact','--predicate','process == "WmsMobile"'],
                              capture_output=True,text=True,timeout=30)
        lines = [line for line in logs.stdout.splitlines()
                 if re.search(r'error|exception|fatal|failed|dyld|HN_IOS_BRIDGES|bundle',line,re.I)]
        diagnostic['appErrors'] = redact('\n'.join(lines[-24:]))[-7000:]
    except Exception as error:
        diagnostic['logErrorType'] = type(error).__name__
    reports = Path.home()/'Library/Logs/DiagnosticReports'
    if reports.is_dir():
        recent = [p for p in reports.glob('WmsMobile*.ips')
                  if p.stat().st_mtime >= (launch_started or time.time())-10]
        for report in sorted(recent,key=lambda p:p.stat().st_mtime,reverse=True)[:2]:
            try:
                raw = report.read_text(encoding='utf8',errors='replace')[:2000000]
                header,end = json.JSONDecoder().raw_decode(raw)
                remaining = raw[end:].lstrip()
                data = json.JSONDecoder().raw_decode(remaining)[0] if remaining else header
                if data.get('bundleInfo',{}).get('CFBundleIdentifier')!='vn.info.lptech.wmshoanam': continue
                frames = data.get('threads',[])
                index = data.get('faultingThread',0)
                fault = frames[index].get('frames',[]) if isinstance(index,int) and index<len(frames) else []
                diagnostic['crashReports'].append({'file':report.name,'exception':data.get('exception'),
                    'termination':data.get('termination'),'applicationSpecificInfo':redact(json.dumps(data.get('asi',{})))[:3000],
                    'faultSymbols':[f.get('symbol') for f in fault[:12]]})
            except Exception as error:
                diagnostic['crashParseErrorType'] = type(error).__name__
    safe = json.dumps(diagnostic,indent=2)
    (root/'ios-startup-diagnostic.json').write_text(safe,encoding='utf8')
    print('Fresh app startup diagnostic: '+safe,flush=True)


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
        # Owned ephemeral cloud worker only; no user's phone preferences change.
        run('defaults','write','com.apple.iphonesimulator','ConnectHardwareKeyboard','-bool','false')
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
        verify_simulator_signature()
        # This is an installation budget, not a WMS API timeout. No install retry.
        run('xcrun','simctl','install',uid,str(app),timeout=180)
        launch_started = time.time()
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
        # The unchanged fresh-login screenshot is also readable from the owned
        # build console when a browser cannot download the storage artifact.
        # No WMS credentials have been entered on this disposable simulator.
        screenshot = (root/'ios-login-smoke.png').read_bytes()
        proof['screenshotSha256'] = hashlib.sha256(screenshot).hexdigest()
        encoded = base64.b64encode(screenshot).decode('ascii')
        print('HN_LOGIN_SCREENSHOT_BEGIN '+proof['screenshotSha256'],flush=True)
        for offset in range(0,len(encoded),12000):
            print('HN_LOGIN_SCREENSHOT_CHUNK '+str(offset//12000).zfill(4)+' '+encoded[offset:offset+12000],flush=True)
        print('HN_LOGIN_SCREENSHOT_END',flush=True)
        proof['nativeBridges'] = marker
        print('Native bridge presence: '+json.dumps(marker),flush=True)
        assert marker and all(marker['modules'].values()), 'Native bridges missing; do not publish'
        assert set(marker['modules'])=={'WmsSecureSession','P14RecoveryEntropy','P12Documents','P18Preview','WmsNfc','WmsMediaPermissions','HNImageQrScanner'}
        assert marker['bundleId']=='vn.info.lptech.wmshoanam' and marker['version']=='1.0.132'
        if (root/os.environ['APP_DIR']/'ios/WmsMobile/GoogleService-Info.plist').is_file():
            assert (app/'GoogleService-Info.plist').is_file(), 'Firebase configuration missing from built application resources'
            assert marker.get('pushConfigured') is True, 'Native Firebase configuration did not initialize; do not publish'
        pid = re.search(r':\s*([0-9]+)\s*$',launch)
        assert pid, 'App launch PID missing'
        os.kill(int(pid.group(1)),0)  # Probe only; sends no signal to the owned app.
        proof['appProcessStillRunning'] = True
        try:
            result = subprocess.run(['swift',str(Path(__file__).with_name('ios-login-ocr.swift')),
                                    str(root/'ios-login-smoke.png')],capture_output=True,text=True,timeout=90)
            ocr = json.loads(result.stdout) if result.returncode==0 else {'available':False,'helperExit':result.returncode}
        except (subprocess.TimeoutExpired,json.JSONDecodeError):
            ocr = {'available':False,'reason':'VM_OCR_UNAVAILABLE'}
        if ocr.get('available') is True:
            screen=startup_screen(ocr['texts'],marker.get('pushConfigured'))
            proof['initialScreenObservation']=screen
        if (app/'GoogleService-Info.plist').is_file():
            # The UI driver must tap the actual system Allow button and then
            # exercise real production controls. A modal screenshot alone is
            # never a substitute for post-consent login verification.
            interact(root,root/os.environ['APP_DIR'],uid,proof,save_proof)
            result=subprocess.run(['swift',str(Path(__file__).with_name('ios-login-ocr.swift')),
                                   str(root/'ios-login-after-consent.png')],capture_output=True,text=True,timeout=90)
            assert result.returncode==0, 'Post-consent login OCR did not complete'
            after=json.loads(result.stdout)
            assert after.get('available') is True, 'Post-consent login requires real UI/OCR evidence'
            checks=startup_screen(after['texts'],True)['loginScreenTextChecks']
            proof['loginScreenTextChecks']=checks
            print('Actual post-consent login checks: '+json.dumps(checks),flush=True)
            assert all(checks.values()), 'Full login missing after actual notification Allow; do not publish'
            assert proof['productionUiVideo']['bytes']>10000, 'UI video missing'
            proof['postConsentInteractionVerified']=True
            proof['uiValidationStatus']='PASS_REAL_SYSTEM_ALLOW_RELAUNCH_AND_PRODUCTION_LOGIN_TAPS'
        elif ocr.get('available') is True:
            proof.update(screen)
            assert all(screen['loginScreenTextChecks'].values()), 'Login UI missing; do not publish'
            proof['uiValidationStatus']='PASS_AUTOMATED_OCR'
        else:
            proof['uiValidationStatus'] = 'MANUAL_VISUAL_REVIEW_REQUIRED'
            proof['ocrAvailable'] = False
            print('Cloud OCR unavailable. Native startup verified; manually inspect the real screenshot before TestFlight distribution.',flush=True)
        proof.update(status='PASS',simulatorUDID=uid,deviceType=state['deviceType'],runtime=runtime_id,launch=launch)
        proof['validationScope'] = 'NATIVE_STARTUP_ONLY'
        print('Fresh native startup verified; UI status: '+proof['uiValidationStatus']+'; no WMS login performed',flush=True)
except Exception as error:
    proof.update(status='FAIL',errorType=type(error).__name__)
    if owned_uid and launch_started: startup_diagnostics(owned_uid)
    raise
finally:
    if owned_uid:
        try:
            result = subprocess.run(['xcrun','simctl','shutdown',owned_uid],capture_output=True,timeout=30)
            proof['cleanup'] = 'SHUTDOWN' if result.returncode==0 else 'WORKER_CLEANUP_PENDING'
        except subprocess.TimeoutExpired:
            proof['cleanup'] = 'WORKER_CLEANUP_PENDING'
    save_proof()
