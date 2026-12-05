"""Check the owned cloud archive before binary upload. Never print signing secrets."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import plistlib
import re
import subprocess
import tempfile
import zipfile

root = Path(os.environ['CM_BUILD_DIR'])
bundle = 'vn.info.lptech.wmshoanam'
team = 'J96LG552B6'
version = '1.0.132'
build = os.environ['IOS_BUILD_NUMBER']
assert re.fullmatch(r'[1-9][0-9]{0,8}', build), 'Invalid build number'
app = root / 'ios-release/WmsMobile.xcarchive/Products/Applications/WmsMobile.app'
assert app.is_dir(), 'Archive app missing'
subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)

def identity(info):
    assert info['CFBundleIdentifier'] == bundle, 'Unexpected application ID'
    assert info['CFBundleShortVersionString'] == version, 'Unexpected version'
    assert info['CFBundleVersion'] == build, 'Unexpected build number'
    assert info['CFBundleDisplayName'] == 'Hoa Nam Scanner', 'Unexpected display name'
    scene = info['UIApplicationSceneManifest']
    assert scene['UIApplicationSupportsMultipleScenes'] is False
    configurations = scene['UISceneConfigurations']['UIWindowSceneSessionRoleApplication']
    assert len(configurations)==1 and configurations[0]['UISceneConfigurationName']=='Default Configuration'
    assert configurations[0]['UISceneDelegateClassName']=='WmsMobile.SceneDelegate'

identity(plistlib.loads((app / 'Info.plist').read_bytes()))
assert b'WmsIOSRegressionEvidence' not in (app/'WmsMobile').read_bytes(), 'QA native module must not ship'
production_bundle=(app/'main.jsbundle').read_bytes()
assert all(marker not in production_bundle for marker in [b'HN_IOS_QA_ONLY',b'HN-IOS-QA-OPTICAL-20261204',b'IOSVisualRegression']), 'QA entry must not ship'
config=plistlib.loads((app/'GoogleService-Info.plist').read_bytes())
assert config['BUNDLE_ID']==bundle and config['PROJECT_ID']=='hoa-nam-scanner-devtest'
assert config['GOOGLE_APP_ID']=='1:57106079765:ios:bca7c864fa98cebc60ee1c'
signed_entitlements=subprocess.check_output(['codesign','-d','--entitlements',':-',str(app)],stderr=subprocess.PIPE)
def verify_keychain_entitlements(raw):
    ent=plistlib.loads(raw)
    assert ent['aps-environment']=='production'
    assert ent['application-identifier']==team+'.'+bundle
    assert ent['com.apple.developer.team-identifier']==team
    assert ent.get('get-task-allow') is False
    assert ent.get('keychain-access-groups',[team+'.'+bundle])==[team+'.'+bundle], 'Unexpected shared or wildcard Keychain scope'
verify_keychain_entitlements(signed_entitlements)
profile = plistlib.loads(subprocess.check_output([
    'security', 'cms', '-D', '-i', str(app / 'embedded.mobileprovision')
]))
assert profile['TeamIdentifier'] == [team], 'Unexpected Apple team'
assert profile['Entitlements']['application-identifier'] == team + '.' + bundle
assert profile['Entitlements'].get('aps-environment') == 'production', 'APNs entitlement missing'
assert profile['Entitlements'].get('get-task-allow') is False, 'Development profile forbidden'
assert not profile.get('ProvisionedDevices'), 'Ad-hoc/development profile forbidden'
assert not profile.get('ProvisionsAllDevices'), 'Enterprise profile forbidden'
assert profile['ExpirationDate'] > datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
sign_info = subprocess.run(['codesign', '-dv', '--verbose=4', str(app)],
                           check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
assert ('TeamIdentifier=' + team) in sign_info.stderr, 'Signature team mismatch'

ipas = list((root / 'build/ios/ipa').glob('*.ipa'))
assert len(ipas) == 1, 'Expected one exported IPA'
ipa = ipas[0]
with zipfile.ZipFile(ipa) as exported:
    infos = [n for n in exported.namelist() if re.fullmatch(r'Payload/[^/]+\.app/Info\.plist', n)]
    assert len(infos) == 1, 'Unexpected IPA application count'
    identity(plistlib.loads(exported.read(infos[0])))
    exported_config=exported.read(infos[0].removesuffix('Info.plist')+'GoogleService-Info.plist')
    assert exported_config==(app/'GoogleService-Info.plist').read_bytes(), 'Exported Firebase configuration differs from the verified archive'
    assert all(not n.startswith(('/', '\\')) and '..' not in Path(n).parts
               and '\\' not in n for n in exported.namelist()), 'Unsafe export path'
with tempfile.TemporaryDirectory(prefix='hoanam-ipa-verify-', dir=root) as temp:
    subprocess.run(['ditto', '-x', '-k', str(ipa), temp], check=True)
    final_app = Path(temp) / infos[0].removesuffix('/Info.plist')
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(final_app)], check=True)
    final_profile = plistlib.loads(subprocess.check_output([
        'security', 'cms', '-D', '-i', str(final_app / 'embedded.mobileprovision')
    ]))
    assert final_profile['TeamIdentifier'] == [team]
    assert final_profile['Entitlements']['application-identifier'] == team + '.' + bundle
    assert final_profile['Entitlements'].get('aps-environment') == 'production'
    assert final_profile['Entitlements'].get('get-task-allow') is False
    assert not final_profile.get('ProvisionedDevices') and not final_profile.get('ProvisionsAllDevices')
    final_signature = subprocess.run(['codesign', '-dv', '--verbose=4', str(final_app)],
                                    check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    assert ('TeamIdentifier=' + team) in final_signature.stderr
    verify_keychain_entitlements(subprocess.check_output(['codesign','-d','--entitlements',':-',str(final_app)],stderr=subprocess.PIPE))
sha = hashlib.sha256(ipa.read_bytes()).hexdigest()
manifest = {
    'bundleId': bundle, 'teamId': team, 'version': version, 'build': build,
    'sourceCommit': os.environ.get('CM_COMMIT'), 'ipaName': ipa.name, 'ipaSha256': sha,
    'archiveSignatureVerified': True, 'appStoreProfileVerified': True,
    'exportedIdentityVerified': True, 'exportedSignatureVerified': True,
    'sceneLifecycleConfigured': True,
    'firebaseResourceVerifiedInArchiveAndExport': True,
    'ownKeychainEntitlementsVerifiedInArchiveAndExport': True,
    'testFlightDeliveryClaimed': False,
    'limitations': ['Physical NFC not configured', 'Physical iPhone FCM receipt/display/tap pending',
                    'Real iPhone UAT not yet performed']
}
native_qa=json.loads((root/'ios-ui-regression-result.json').read_text())
assert native_qa['status'] in ('PASS_NATIVE_GEOMETRY_AND_IMAGE_DECODER','PASS_NATIVE_UI_KEYCHAIN_PHYSICAL_PENDING')
assert all(all(stage['checks'].values()) for stage in native_qa['stages'].values())
manifest['nativeUiStatus']=native_qa['status']
manifest['physicalKeychainChecksPending']=native_qa.get('pendingPhysicalKeychainChecks',[])
manifest['externalDistributionAllowed']=not bool(manifest['physicalKeychainChecksPending'])
if manifest['physicalKeychainChecksPending']:
    assert len(manifest['physicalKeychainChecksPending'])==9
    assert native_qa['stages']['device-trust']['status']=='PHYSICAL_RETEST_REQUIRED_NOT_PASS'
    manifest['limitations'].append('Internal TestFlight candidate only: physical OTP + Keychain persistence required before external distribution')
(root / 'ios-release-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
(root / 'ios-release.sha256').write_text(sha + '  ' + ipa.name + '\n', encoding='utf8')
print('Verified signed Hoa Nam IPA identity and App Store profile; Apple delivery still pending')
