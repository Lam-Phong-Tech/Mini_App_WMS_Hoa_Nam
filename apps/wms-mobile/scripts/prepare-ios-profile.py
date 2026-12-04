"""Prepare only the approved Hoa Nam profile on the cloud worker.

Verify the exact imported profile. If it predates the approved APNs capability,
read only the same regenerated Apple profile resource; never create certificates,
profiles, keys or permissions. Private keys are never exported.
"""
from pathlib import Path
import datetime
import hashlib
import json
import os
import plistlib
import re
import subprocess
import tempfile

BUNDLE = 'vn.info.lptech.wmshoanam'
TEAM = 'J96LG552B6'


def validate_profile(profile, name, fingerprint):
    assert profile['Name'] == name, 'Profile name mismatch'
    assert profile['TeamIdentifier'] == [TEAM], 'Profile team mismatch'
    assert profile['Entitlements']['application-identifier'] == TEAM + '.' + BUNDLE, 'Profile app mismatch'
    assert profile['Entitlements'].get('aps-environment') == 'production', 'APNs production entitlement missing'
    assert profile['Entitlements'].get('get-task-allow') is False, 'Development profile forbidden'
    assert not profile.get('ProvisionedDevices'), 'Ad-hoc profile forbidden'
    assert not profile.get('ProvisionsAllDevices'), 'Enterprise profile forbidden'
    assert profile['ExpirationDate'] > datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    assert re.fullmatch(r'[0-9A-Fa-f-]{36}', profile['UUID']), 'Invalid profile UUID'
    certs = {hashlib.sha1(cert).hexdigest().upper() for cert in profile['DeveloperCertificates']}
    assert certs == {fingerprint}, 'Profile must contain exactly the selected signing certificate'


def main():
    root = Path(os.environ['CM_BUILD_DIR'])
    output = subprocess.check_output(['security', 'find-identity', '-v', '-p', 'codesigning'], text=True)
    fingerprints = set(re.findall(r'[0-9]+\) ([A-F0-9]{40}) "Apple Distribution: [^"\n]+ \(' + TEAM + r'\)"', output))
    assert len(fingerprints) == 1, 'Expected one imported Hoa Nam distribution identity'
    fingerprint = next(iter(fingerprints))
    cert_id = 'T4F6AH7L3Y'
    name = 'HoaNam-AppStore-' + cert_id
    selected = Path(os.environ['HOANAM_PROFILE_PATH']).expanduser().resolve(strict=True)
    allowed = (Path.home()/'Library/MobileDevice/Provisioning Profiles').resolve(strict=True)
    assert selected.is_relative_to(allowed), 'Imported profile outside Codemagic profile directory'
    assert selected.is_file() and selected.suffix == '.mobileprovision', 'Imported profile missing'
    assert 0 < selected.stat().st_size <= 262144, 'Unexpected imported profile size'
    content = selected.read_bytes()
    profile = plistlib.loads(subprocess.check_output(['security', 'cms', '-D', '-i', str(selected)], stderr=subprocess.PIPE))
    refreshed = False
    if profile['Entitlements'].get('aps-environment') != 'production':
        # The old imported copy predates Apple's approved regeneration. Retrieve
        # only this exact resource using the existing Codemagic integration.
        with tempfile.TemporaryDirectory(prefix='hoanam-profile-', dir=root) as temp:
            result = subprocess.run(['app-store-connect', 'profiles', 'get', 'K3F43A3LSS',
                                     '--save', '--profiles-dir', temp, '--silent'],
                                    capture_output=True, text=True, timeout=90)
            assert result.returncode == 0, 'Could not read regenerated Hoa Nam profile; do not sign with old entitlement'
            candidates = list(Path(temp).glob('*.mobileprovision'))
            assert len(candidates) == 1, 'Expected only the requested Hoa Nam profile'
            content = candidates[0].read_bytes()
            fresh = plistlib.loads(subprocess.check_output(['security', 'cms', '-D', '-i', str(candidates[0])], stderr=subprocess.PIPE))
            validate_profile(fresh, name, fingerprint)
            selected.write_bytes(content)
            profile = fresh
            refreshed = True
    validate_profile(profile, name, fingerprint)
    manifest = {'approvedProfileResourceId':'K3F43A3LSS', 'profileUuid':profile['UUID'], 'profileName':name,
                'bundleId':BUNDLE, 'teamId':TEAM, 'certificateId':cert_id,
                'certificateFingerprint':fingerprint, 'profileSha256':hashlib.sha256(content).hexdigest(),
                'createdThisRun':False, 'scopeAndSigningIdentityVerified':True,
                'verificationSource':'APPROVED_PROFILE_CMS_AND_KEYCHAIN', 'appleProfileReadRequested':refreshed,
                'privateSigningKeyExported':False, 'testFlightDelivered':False}
    (root/'ios-profile-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
    print('Verified approved Hoa Nam App Store profile and imported signing identity', flush=True)


if __name__ == '__main__':
    main()
