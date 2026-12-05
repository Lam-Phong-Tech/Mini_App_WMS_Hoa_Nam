"""Ad-hoc sign only the owned cloud Simulator bundle without restricted rights.

This never signs an iphoneos archive or uses an Apple private signing identity.
https://developer.apple.com/documentation/security/errsecmissingentitlement
"""
from pathlib import Path
import json
import os
import plistlib
import subprocess

BUNDLE='vn.info.lptech.wmshoanam'
TEAM='J96LG552B6'
APP_ID=TEAM+'.'+BUNDLE
# macOS 26.5.1 / Xcode 26.6 on this cloud image denies Simulator launch when
# restricted application-id entitlements are attached to an ad-hoc signature.
# Empty entitlements allow UI testing, but Keychain returns -34018. That gate
# must stay explicitly PENDING on the signed physical-device candidate.
EXPECTED={}


def entitlements(app):
    result=subprocess.run(['codesign','-d','--entitlements',':-',str(app)],capture_output=True)
    if result.returncode or not result.stdout.strip():return {}
    return plistlib.loads(result.stdout)


def verify_owned_simulator_signature(root,app,phase):
    root=Path(root).resolve(strict=True);app=Path(app).resolve(strict=True)
    assert os.environ.get('CM_BUILD_DIR') and root==Path(os.environ['CM_BUILD_DIR']).resolve()
    assert phase in ('qa','production-startup')
    assert app==root/'ios-build/Build/Products/Release-iphonesimulator/WmsMobile.app'
    assert app.is_relative_to(root) and not (app/'embedded.mobileprovision').exists()
    info=plistlib.loads((app/'Info.plist').read_bytes())
    assert info['CFBundleIdentifier']==BUNDLE and info['DTPlatformName']=='iphonesimulator'
    assert info['CFBundleSupportedPlatforms']==['iPhoneSimulator']
    before=entitlements(app)
    valid=subprocess.run(['codesign','--verify','--deep','--strict',str(app)],capture_output=True).returncode==0
    proof={'scope':'OWNED_CLOUD_SIMULATOR_ONLY','phase':phase,'signatureBeforeValid':valid,
           'beforeOwnAppIdentifier':before.get('application-identifier')==APP_ID,
           'beforeOwnKeychainGroup':before.get('keychain-access-groups')==[APP_ID],
           'appleDistributionSigningIdentityUsed':False}
    if not valid or any(before.get(k)!=v for k,v in EXPECTED.items()):
        for item in sorted(list(app.rglob('*.framework'))+list(app.rglob('*.dylib')),key=lambda p:len(p.parts),reverse=True):
            assert item.resolve().is_relative_to(app)
            subprocess.run(['codesign','--force','--sign','-','--timestamp=none',str(item)],check=True,capture_output=True)
        path=root/('ios-ui-simulator-'+phase+'-entitlements.plist')
        path.write_bytes(plistlib.dumps(EXPECTED))
        subprocess.run(['codesign','--force','--sign','-','--timestamp=none',str(app)],check=True,capture_output=True)
    subprocess.run(['codesign','--verify','--deep','--strict',str(app)],check=True,capture_output=True)
    after=entitlements(app)
    assert after==EXPECTED,'Unsigned Simulator must not claim restricted entitlements'
    proof.update(signatureVerified=True,keychainScopePresent=False,entitlements=after,
                 keychainAcceptance='PHYSICAL_SIGNED_DEVICE_REQUIRED_NOT_A_SIMULATOR_PASS')
    (root/('ios-ui-simulator-'+phase+'-signature.json')).write_text(json.dumps(proof,indent=2),encoding='utf8')
    print('Owned Simulator signature: '+json.dumps(proof),flush=True)
    return proof
