"""Prepare only the approved Hoa Nam profile on the cloud worker.

Apple credentials stay in Codemagic's integration. Only public certificates and
the owned profile are read. Private signing keys are never exported or printed.
"""
from pathlib import Path
import base64
import datetime
import hashlib
import json
import os
import plistlib
import re
import subprocess

BUNDLE = 'vn.info.lptech.wmshoanam'
TEAM = 'J96LG552B6'


def future(iso):
    return datetime.datetime.fromisoformat(iso.replace('Z', '+00:00')) > datetime.datetime.now(datetime.timezone.utc)


def api(*args):
    # Captured output may include profile data or authentication diagnostics.
    # Never echo it; never automatically replay a creation with unknown result.
    command = ['app-store-connect', *args, '--json', '--no-color',
               '--api-server-error-retries', '0', '--api-unauthorized-retries', '0']
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        raise RuntimeError('Apple operation timed out; do not replay profile creation') from None
    if result.returncode:
        raise RuntimeError('Apple operation failed; exit=' + str(result.returncode) + '; do not replay creation')
    return json.loads(result.stdout)


def select_certificate(resources, fingerprints):
    matches = []
    for resource in resources:
        attrs = resource['attributes']
        if attrs['certificateType'] not in ('DISTRIBUTION', 'IOS_DISTRIBUTION'):
            continue
        der = base64.b64decode(attrs['certificateContent'], validate=True)
        fingerprint = hashlib.sha1(der).hexdigest().upper()
        if fingerprint in fingerprints and future(attrs['expirationDate']):
            matches.append((resource, fingerprint))
    assert len(matches) == 1, 'Expected exactly one usable imported distribution identity'
    return matches[0]


def validate_profile(profile, name, fingerprint):
    assert profile['Name'] == name, 'Profile name mismatch'
    assert profile['TeamIdentifier'] == [TEAM], 'Profile team mismatch'
    assert profile['Entitlements']['application-identifier'] == TEAM + '.' + BUNDLE, 'Profile app mismatch'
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
    cert, fingerprint = select_certificate(api('certificates', 'list'), fingerprints)
    cert_id = cert['id']
    assert re.fullmatch(r'[A-Za-z0-9]+', cert_id)
    bundles = api('bundle-ids', 'list', '--bundle-id-identifier', BUNDLE, '--strict-match-identifier', '--platform', 'IOS')
    assert len(bundles) == 1 and bundles[0]['attributes']['identifier'] == BUNDLE
    bundle_id = bundles[0]['id']
    assert re.fullmatch(r'[A-Za-z0-9]+', bundle_id)
    name = 'HoaNam-AppStore-' + cert_id
    existing = [p for p in api('profiles', 'list', '--name', name) if p['attributes']['name'] == name]
    assert len(existing) <= 1, 'Ambiguous existing profile; do not create another'
    created = not existing
    if created:
        (root/'ios-profile-write-intent.json').write_text(json.dumps({
            'name': name, 'bundleId': BUNDLE, 'certificateId': cert_id,
            'state': 'CREATE_INTENT_NO_AUTOMATIC_RETRY'
        }), encoding='utf8')
        resource = api('profiles', 'create', bundle_id, '--certificate-ids', cert_id,
                       '--type', 'IOS_APP_STORE', '--name', name)
    else:
        resource = existing[0]
    attrs = resource['attributes']
    assert attrs['name'] == name and attrs['profileType'] == 'IOS_APP_STORE' and attrs['profileState'] == 'ACTIVE'
    if not attrs.get('profileContent'):
        resource = api('profiles', 'get', resource['id'])
        attrs = resource['attributes']
    assert attrs['name'] == name and attrs['profileType'] == 'IOS_APP_STORE' and attrs['profileState'] == 'ACTIVE'
    content = base64.b64decode(attrs['profileContent'], validate=True)
    staged = root/'hoanam-profile.mobileprovision'
    staged.write_bytes(content)
    profile = plistlib.loads(subprocess.check_output(['security', 'cms', '-D', '-i', str(staged)], stderr=subprocess.PIPE))
    validate_profile(profile, name, fingerprint)
    destination = Path.home()/'Library/MobileDevice/Provisioning Profiles'/(profile['UUID']+'.mobileprovision')
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(content)
    manifest = {'profileId':resource['id'], 'profileUuid':profile['UUID'], 'profileName':name,
                'bundleId':BUNDLE, 'teamId':TEAM, 'certificateId':cert_id,
                'certificateFingerprint':fingerprint, 'profileSha256':hashlib.sha256(content).hexdigest(),
                'createdThisRun':created, 'scopeAndSigningIdentityVerified':True,
                'privateSigningKeyExported':False, 'testFlightDelivered':False}
    (root/'ios-profile-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
    print('Verified approved Hoa Nam App Store profile and imported signing identity', flush=True)


if __name__ == '__main__':
    main()
