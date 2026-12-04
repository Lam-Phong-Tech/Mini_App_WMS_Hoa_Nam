"""Pinned official Maestro CLI, only on the owned cloud Mac; no account/cloud upload."""
from pathlib import Path
import hashlib,json,os,re,subprocess,sys,zipfile
from ios_ui_env import ui_environment

assert sys.platform=='darwin', 'UI runner is for the owned cloud Mac only'
assert os.environ.get('CM_BUILD_ID') or os.environ.get('GITHUB_ACTIONS')=='true', 'Cloud worker required'
root=Path(os.environ['CM_BUILD_DIR']).resolve()
target=root/'.qa-tools/maestro-2.13.0'
assert target.resolve().is_relative_to(root)
target.mkdir(parents=True,exist_ok=False)
archive=target/'official-maestro.zip'
expected='ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff'
subprocess.run(['curl','--fail','--location','--connect-timeout','20','--max-time','180',
 'https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip','--output',str(archive)],check=True)
assert hashlib.sha256(archive.read_bytes()).hexdigest()==expected, 'Official UI runner checksum mismatch'
with zipfile.ZipFile(archive) as z:
 for name in z.namelist():
  assert not name.startswith(('/','\\')) and '..' not in Path(name).parts and '\\' not in name
subprocess.run(['unzip','-q',str(archive),'-d',str(target/'unpacked')],check=True)
bins=list((target/'unpacked').rglob('bin/maestro'))
assert len(bins)==1 and bins[0].resolve().is_relative_to(target)
java=subprocess.run(['java','-version'],capture_output=True,text=True,check=True)
match=re.search(r'version "(\d+)',java.stderr)
assert match and int(match[1])>=17, 'UI runner requires existing Java 17+'
env=ui_environment(os.environ)
version=subprocess.check_output([str(bins[0]),'--version'],env=env,text=True,timeout=90).strip()
assert '2.13.0' in version
(root/'ios-ui-driver.json').write_text(json.dumps({'version':'2.13.0','officialZipSha256':expected,'bin':str(bins[0]),'cloudOnly':True},indent=2))
print('Verified official Maestro 2.13.0 checksum; owned simulator UI testing only')
