"""Owned cloud iOS simulator: native geometry and real image decoder evidence.
No warehouse login, stock command, push send or user data is used."""
from pathlib import Path
import base64
import hashlib
import json
import os
import plistlib
import re
import subprocess
import time
from ios_simulator_signature import verify_owned_simulator_signature

root=Path(os.environ['CM_BUILD_DIR']).resolve()
app=root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
state=json.loads((root/'ios-simulator-device.json').read_text())
uid=state['udid'];bundle='vn.info.lptech.wmshoanam'
proof={'schema':'hn-ios-ui-regression-v1','status':'RUNNING','warehouseRequests':0,
       'physicalCameraTested':False,'physicalPushTested':False,'stages':{}}

def run(*args,timeout=60):
    try:return subprocess.check_output(args,text=True,stderr=subprocess.PIPE,timeout=timeout).strip()
    except subprocess.CalledProcessError as error:
        # Owned cloud simulator only; no account has been entered in this app.
        detail={'command':' '.join(args[:3]),'exitCode':error.returncode,'systemDiagnostic':(error.stderr or '')[:4000]}
        proof['nativeCommandFailure']=detail;save();print('Native cloud command failure: '+json.dumps(detail),flush=True);raise

def save():
    (root/'ios-ui-regression-result.json').write_text(json.dumps(proof,indent=2),encoding='utf8')

try:
    assert re.fullmatch(r'[0-9A-Fa-f-]{36}',uid)
    assert state['build']==os.environ.get('BUILD_NUMBER','manual')
    inventory=json.loads(run('xcrun','simctl','list','devices','-j'))['devices']
    matches=[d for devices in inventory.values() for d in devices if d['udid']==uid]
    assert len(matches)==1 and matches[0]['name']==state['name'] and matches[0].get('isAvailable') is True
    assert app.resolve().is_relative_to(root) and app.is_dir()
    info=plistlib.loads((app/'Info.plist').read_bytes())
    assert info['CFBundleIdentifier']==bundle
    run('xcrun','simctl','bootstatus',uid,'-b',timeout=300)
    proof['simulatorSignature']=verify_owned_simulator_signature(root,app,'qa')
    run('xcrun','simctl','install',uid,str(app),timeout=180)
    container=Path(run('xcrun','simctl','get_app_container',uid,bundle,'data')).resolve()
    cache=container/'Library/Caches'
    # Only artifacts from this fresh, owned simulator app are admitted.
    assert container.name and 'CoreSimulator' in str(container)
    alignment_helper=root/'ios-auth-alignment-helper'
    if not alignment_helper.is_file():
        run('swiftc',str(Path(__file__).with_name('ios-auth-alignment.swift')),'-o',str(alignment_helper),timeout=90)
    run('xcrun','simctl','launch',uid,bundle)
    deadline=time.monotonic()+150
    for stage in ['controls','dialog-wide','dialog-narrow','push-policy','device-trust','auth-align','auth-keyboard','vision','file-preflight']:
        source=cache/f'ios-ui-{stage}.json'
        while not source.exists():
            if time.monotonic()>deadline:raise RuntimeError('Native evidence stage timed out: '+stage)
            time.sleep(0.25)
        data=json.loads(source.read_text())
        # Preserve actual safe native metrics even when an acceptance check fails.
        target=root/f'ios-ui-{stage}.json';target.write_text(json.dumps(data,indent=2),encoding='utf8')
        assert data['schema']=='hn-ios-ui-regression-v1' and data['stage']==stage and data['warehouseRequests']==0
        m=data['metrics'];checks={}
        if stage=='vision':
            fixture=cache/'ios-ui-qr-proof.png'
            if fixture.is_file():
                # Original generated pixels only, never a resized proof image.
                (root/'ios-ui-optical-fixture.png').write_bytes(fixture.read_bytes())
        if stage=='controls':
            delta=abs(m['column']['y']+m['value']['y']+m['line']['y']+m['line']['height']/2-m['field']['height']/2)
            checks={'fieldHeight48':abs(m['field']['height']-48)<=1,'glyphCenterWithin4Points':delta<=4,
                    'disabledActionTouchHeight':m['disabled']['height']>=48,
                    'forgotLinkOwnsOnlyTextWidth':m['forgotLabel']['width']<m['forgotRow']['width']-80}
            data['glyphCenterDeltaPoints']=round(delta,3)
        elif stage.startswith('dialog-'):
            a,b=m['cancel'],m['confirm']
            checks={'sameButtonHeight':abs(a['height']-b['height'])<=1,
                    'sameButtonWidth':abs(a['width']-b['width'])<=1,
                    'touchTargetsAtLeast48':min(a['height'],b['height'])>=48,
                    'nonzeroLabelsSpace':min(a['width'],b['width'])>=100}
        elif stage=='auth-keyboard':
            cycles=m['authKeyboard']['cycles']
            checks={'fourFocusCycles':len(cycles)==4,'noAuthSubmission':m['authKeyboard']['authSubmissions']==0,
                    'focusedAfterEveryFirstRequest':all(c.get('focused') is True for c in cycles),
                    'keyboardStayedVisible':all(c.get('keyboardVisible') is True and c.get('keyboardHeight',0)>0 for c in cycles),
                    'noUnexpectedKeyboardHides':m['authKeyboard']['unexpectedHides']==0,
                    'sameNativeField':len({c.get('nativeTag') for c in cycles})==1 and cycles[0].get('nativeTag') is not None}
        elif stage=='device-trust':
            expected={'freshSimulatorNoSession','stableUuidV4','accountRoundTrip','accountsIsolated','clearOnlyOwnAccount','refreshRetained','trustRetainedAfterSessionClear','keychainThisDeviceOnly','keychainNotSynchronizable'}
            diagnostic=m.get('nativeDeviceTrustDiagnostic',{})
            unavailable=(proof['simulatorSignature'].get('entitlements')=={}
                         and diagnostic.get('readStatus')==-34018
                         and diagnostic.get('errorCode')=='SECURE_SESSION_READ_FAILED'
                         and diagnostic.get('cleanupErrorCode')=='DEVICE_TRUST_CLEAR_FAILED')
            if unavailable:
                # Preserve actual failed booleans in the stage JSON. This is not
                # a Keychain PASS. Distribution stays internal-only until the
                # correctly signed iPhone candidate passes real OTP + persistence.
                proof['pendingPhysicalKeychainChecks']=sorted(expected)
                proof['externalDistributionAllowed']=False
                proof['keychainLimitation']={'status':'NOT_TESTABLE_ON_THIS_UNSIGNED_SIMULATOR','osStatus':-34018,'physicalRetestRequired':True}
            else:
                assert set(m['nativeDeviceTrust'])==expected,'Native device trust methods failed: '+json.dumps(diagnostic)
                checks={key:value is True for key,value in m['nativeDeviceTrust'].items()}
        elif stage=='push-policy':
            expected={'validPacketAccepted','foreignBindingRejected','staleVersionRejected','expiredDisplayRejected','expiredTapStillOwnerBound','offSuppressesDisplayAndTap','offDisablesRegistration','loggedOutDisablesRegistration','loggedOutRejected','bridgePreferenceBooleans','bridgeStoreBindingBoolean','bridgeOffBoolean','bridgeOffClearsBinding','bridgeStalePreferenceRejected','bridgeLogoutBoolean'}
            assert set(m['pushPolicy'])==expected
            checks={key:value is True for key,value in m['pushPolicy'].items()}
        elif stage=='auth-align':
            fields=m['authFieldRects']['fields']
            checks={'twoEmptyNativeFields':len(fields)==2 and {f['kind'] for f in fields}=={'email','password'},
                    'fullTextFieldTouchFrameRetained':len(fields)==2 and all(f['frame']['height']>=42 for f in fields)}
        elif stage=='file-preflight':
            expected={'imagePickerNativePresent','jpgAliasCanonical','avatarSelectionAccepted','localSourceHashedWithoutFetch','nonOwnedSourceRejected','nativeHasherOffMainThread'}
            result=m['filePreflight'];assert set(result['checks'])==expected
            checks={k:v is True for k,v in result['checks'].items()}
            fixture=cache/'ios-ui-qr-proof.png';assert fixture.is_file()
            data_bytes=fixture.read_bytes()
            (root/'ios-ui-native-file-fixture.png').write_bytes(data_bytes)
            checks.update(nativeShaMatchesActualBytes=result.get('sha256')==hashlib.sha256(data_bytes).hexdigest(),
                          nativeByteCountMatchesActualFile=result.get('bytes')==len(data_bytes),
                          noFetchCalls=result.get('fetchCalls')==0,noWarehouseRequests=result.get('warehouseRequests')==0)
        else:
            checks={'realPixelQrDecoded':m['optical'].get('matched') is True,
                    'qrFormatReported':m['optical'].get('format')=='QR_CODE'}
        png=root/f'ios-ui-{stage}.png'
        run('xcrun','simctl','io',uid,'screenshot',str(png))
        if stage=='auth-align':
            alignment=json.loads(run(str(alignment_helper),str(png),str(target),timeout=30))
            (root/'ios-ui-auth-alignment-ocr.json').write_text(json.dumps(alignment,indent=2),encoding='utf8')
            rows={r['kind']:r for r in alignment.get('fields',[])}
            checks.update(ocrAvailable=alignment.get('available') is True,
                          emailInkCenterWithin2Points=rows.get('email',{}).get('aligned') is True,
                          passwordInkCenterWithin2Points=rows.get('password',{}).get('aligned') is True,
                          emailPlaceholderFullyVisible=rows.get('email',{}).get('fullPlaceholderObserved') is True and rows.get('email',{}).get('notVerticallyClipped') is True,
                          passwordPlaceholderFullyVisible=rows.get('password',{}).get('fullPlaceholderObserved') is True and rows.get('password',{}).get('notVerticallyClipped') is True)
            print('Native auth glyph alignment: '+json.dumps(alignment),flush=True)
        proof['stages'][stage]={'checks':checks,'window':data['window'],'pngSha256':hashlib.sha256(png.read_bytes()).hexdigest()}
        if stage=='device-trust' and proof.get('pendingPhysicalKeychainChecks'):
            proof['stages'][stage]['status']='PHYSICAL_RETEST_REQUIRED_NOT_PASS'
        save()
        (cache/f'ios-ui-{stage}.captured').write_text('captured',encoding='ascii')
        encoded=base64.b64encode(png.read_bytes()).decode()
        print('HN_UI_SCREENSHOT_BEGIN '+stage+' '+proof['stages'][stage]['pngSha256'],flush=True)
        for i,start in enumerate(range(0,len(encoded),12000)):
            print('HN_UI_SCREENSHOT_CHUNK '+stage+' '+str(i).zfill(4)+' '+encoded[start:start+12000],flush=True)
        print('HN_UI_SCREENSHOT_END '+stage,flush=True)
        print('Native UI metrics '+stage+': '+json.dumps(data),flush=True)
        print('Native UI checks '+stage+': '+json.dumps(checks),flush=True)
    failed=[name for name,value in proof['stages'].items() if not all(value['checks'].values())]
    assert not failed,'Native evidence acceptance failed: '+','.join(failed)
    proof['status']='PASS_NATIVE_UI_KEYCHAIN_PHYSICAL_PENDING' if proof.get('pendingPhysicalKeychainChecks') else 'PASS_NATIVE_GEOMETRY_AND_IMAGE_DECODER'
except Exception as error:
    proof.update(status='FAIL',errorType=type(error).__name__,message=str(error)[:500])
    save()
    raise
finally:
    subprocess.run(['xcrun','simctl','terminate',uid,bundle],capture_output=True,timeout=20)
save()
print('Native UI/image decoder acceptance: '+proof['status']+'; physical OTP/Keychain, camera/push and warehouse flows remain separate gates',flush=True)
