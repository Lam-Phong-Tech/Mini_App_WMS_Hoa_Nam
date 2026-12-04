"""Select a new build number from the authorized Apple app. Never expose API credentials."""
import json, os, re, subprocess, plistlib
from pathlib import Path
from ios_firebase_resources import verify_firebase_resource
root=Path(os.environ['CM_BUILD_DIR'])
app=root/os.environ['APP_DIR']
verify_firebase_resource((app/'ios/WmsMobile.xcodeproj/project.pbxproj').read_text())
info=plistlib.loads((app/'ios/WmsMobile/Info.plist').read_bytes())
assert info['FirebaseMessagingInstallationIdEnabled'] is False, 'Server contract requires FCM token mode, not FID routing'
config=plistlib.loads((app/'ios/WmsMobile/GoogleService-Info.plist').read_bytes())
assert config['PROJECT_ID']=='hoa-nam-scanner-devtest'
assert config['BUNDLE_ID']=='vn.info.lptech.wmshoanam'
assert config['GOOGLE_APP_ID']=='1:57106079765:ios:bca7c864fa98cebc60ee1c'
assert config['GCM_SENDER_ID']=='57106079765'
assert isinstance(config.get('API_KEY'),str) and re.fullmatch(r'AIza[A-Za-z0-9_-]{35}',config['API_KEY']), 'Missing or invalid Firebase client key'
result=subprocess.run(['app-store-connect','get-latest-testflight-build-number','6842485295'],text=True,capture_output=True,timeout=90)
assert result.returncode==0, 'Apple build number read failed; no duplicate upload attempt'
latest=result.stdout.strip()
assert re.fullmatch(r'[0-9]{1,9}',latest), 'Unexpected Apple build number response'
number=max(int(latest)+1,int(os.environ['BUILD_NUMBER']))
assert 6<number<1000000000
with open(os.environ['CM_ENV'],'a') as env:env.write('IOS_BUILD_NUMBER='+str(number)+'\n')
(root/'ios-build-number.json').write_text(json.dumps({'appleAppId':'6842485295','previousBuildNumber':int(latest),'selectedBuildNumber':number,'sourceCommit':os.environ.get('CM_COMMIT'),'appleReadOnly':True},indent=2))
print('Verified unique new Hoa Nam build number:',number)
