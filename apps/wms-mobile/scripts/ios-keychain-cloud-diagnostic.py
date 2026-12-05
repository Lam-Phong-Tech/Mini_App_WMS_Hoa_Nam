"""Small native probe on a fresh owned cloud Simulator; no WMS code/data/account.
Diagnose signing/Keychain before spending time compiling the full React Native app.
Every variant is restricted to its own synthetic probe bundle and keychain item.
"""
from pathlib import Path
import datetime
import json
import os
import plistlib
import re
import subprocess
import time

root=Path(os.environ['CM_BUILD_DIR']).resolve(strict=True)
work=root/'ios-keychain-probe';work.mkdir(exist_ok=False)
build=os.environ.get('BUILD_NUMBER','manual')
assert re.fullmatch(r'[A-Za-z0-9-]{1,30}',build)
name='HoaNam-Keychain-Probe-'+build
team='J96LG552B6';uid=None
proof={'scope':'FRESH_CLOUD_SIMULATOR_SYNTHETIC_ITEMS_ONLY','warehouseRequests':0,'appleSigningIdentityUsed':False,'cases':{}}
def save(): (root/'ios-ui-keychain-cloud-diagnostic.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
def run(*args,timeout=60):return subprocess.check_output(args,text=True,stderr=subprocess.PIPE,timeout=timeout).strip()
native=r'''#import <UIKit/UIKit.h>
#import <Security/Security.h>
@interface ProbeDelegate:NSObject<UIApplicationDelegate>
@property(strong,nonatomic)UIWindow *window;
@end
@implementation ProbeDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
 self.window=[[UIWindow alloc]initWithFrame:UIScreen.mainScreen.bounds];
 UIViewController *vc=[UIViewController new];vc.view.backgroundColor=UIColor.whiteColor;
 UILabel *label=[[UILabel alloc]initWithFrame:CGRectMake(20,100,350,150)];label.numberOfLines=0;label.text=@"Synthetic Keychain cloud diagnostic. No WMS account.";[vc.view addSubview:label];self.window.rootViewController=vc;[self.window makeKeyAndVisible];
 NSDictionary *q=@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,(__bridge id)kSecAttrService:@"vn.info.lptech.wmshoanam.qa-keychain",(__bridge id)kSecAttrAccount:@"SYNTHETIC_PROBE_ONLY"};
 NSMutableDictionary *entry=[q mutableCopy];entry[(__bridge id)kSecValueData]=[@"NOT_A_CREDENTIAL" dataUsingEncoding:NSUTF8StringEncoding];entry[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;entry[(__bridge id)kSecAttrSynchronizable]=@NO;
 OSStatus add=SecItemAdd((__bridge CFDictionaryRef)entry,NULL);
 NSMutableDictionary *read=[q mutableCopy];read[(__bridge id)kSecReturnAttributes]=@YES;read[(__bridge id)kSecMatchLimit]=(__bridge id)kSecMatchLimitOne;
 CFTypeRef attrs=NULL;OSStatus status=SecItemCopyMatching((__bridge CFDictionaryRef)read,&attrs);NSDictionary *a=attrs?CFBridgingRelease(attrs):@{};
 BOOL protected=[a[(__bridge id)kSecAttrAccessible] isEqual:(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly];BOOL nonsync=![a[(__bridge id)kSecAttrSynchronizable] boolValue];OSStatus clear=SecItemDelete((__bridge CFDictionaryRef)q);
 NSDictionary *result=@{@"addStatus":@(add),@"readStatus":@(status),@"clearStatus":@(clear),@"thisDeviceOnly":@(protected),@"notSynchronizable":@(nonsync),@"warehouseRequests":@0};
 NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;[NSFileManager.defaultManager createDirectoryAtURL:cache withIntermediateDirectories:YES attributes:nil error:nil];[[NSJSONSerialization dataWithJSONObject:result options:0 error:nil] writeToURL:[cache URLByAppendingPathComponent:@"probe.json"] atomically:YES];return YES;
}
@end
int main(int argc,char **argv){@autoreleasepool{return UIApplicationMain(argc,argv,nil,NSStringFromClass(ProbeDelegate.class));}}
'''
try:
 proof['xcode']=run('xcodebuild','-version');proof['macos']=run('sw_vers','-productVersion')
 kinds=json.loads(run('xcrun','simctl','list','devicetypes','-j'))['devicetypes'];device=next((d for d in kinds if d['name']=='iPhone 17'),next(d for d in kinds if d['name'].startswith('iPhone ')))
 uid=run('xcrun','simctl','create',name,device['identifier']);assert re.fullmatch(r'[0-9A-Fa-f-]{36}',uid)
 run('xcrun','simctl','boot',uid);run('xcrun','simctl','bootstatus',uid,'-b',timeout=300)
 sdk=run('xcrun','--sdk','iphonesimulator','--show-sdk-path')
 variants=['unsigned-entitlements','full-own-scope','app-identifier-only','own-scope-no-team']
 for index,variant in enumerate(variants):
  bundle='vn.info.lptech.wmshoanam.qa-keychain-'+str(index);appid=team+'.'+bundle
  app=work/(variant+'.app');app.mkdir();source=work/(variant+'.m');source.write_text(native,encoding='utf8')
  info={'CFBundleIdentifier':bundle,'CFBundleName':'Probe','CFBundleDisplayName':'Hoa Nam Keychain QA','CFBundleExecutable':'Probe','CFBundlePackageType':'APPL','CFBundleVersion':'1','CFBundleShortVersionString':'1.0','MinimumOSVersion':'16.0','DTPlatformName':'iphonesimulator','CFBundleSupportedPlatforms':['iPhoneSimulator'],'UIDeviceFamily':[1,2],'UILaunchScreen':{}}
  (app/'Info.plist').write_bytes(plistlib.dumps(info))
  run('xcrun','--sdk','iphonesimulator','clang','-arch','arm64','-isysroot',sdk,'-mios-simulator-version-min=16.0','-fobjc-arc','-framework','UIKit','-framework','Foundation','-framework','Security',str(source),'-o',str(app/'Probe'),timeout=120)
  ent={} if index==0 else {'application-identifier':appid}
  if index in (1,3):ent.update({'keychain-access-groups':[appid],'get-task-allow':False})
  if index==1:ent['com.apple.developer.team-identifier']=team
  path=work/(variant+'.plist');path.write_bytes(plistlib.dumps(ent))
  cmd=['codesign','--force','--sign','-','--timestamp=none']
  if ent:cmd+=['--entitlements',str(path)]
  run(*cmd,str(app));run('codesign','--verify','--deep','--strict',str(app))
  run('xcrun','simctl','install',uid,str(app),timeout=90)
  item={'bundle':bundle,'entitlements':ent,'launch':'PENDING'};proof['cases'][variant]=item;save()
  result=subprocess.run(['xcrun','simctl','launch',uid,bundle],capture_output=True,text=True,timeout=30)
  item['launchExit']=result.returncode
  if result.returncode:
   item.update(launch='FAILED',systemDiagnostic=result.stderr[:4000])
  else:
   item['launch']='SUCCEEDED';container=Path(run('xcrun','simctl','get_app_container',uid,bundle,'data')).resolve();assert 'CoreSimulator' in str(container)
   output=container/'Library/Caches/probe.json';deadline=time.monotonic()+12
   while not output.exists() and time.monotonic()<deadline:time.sleep(.2)
   if output.exists():item['native']=json.loads(output.read_text())
   else:item['nativeEvidence']='NOT_WRITTEN'
  subprocess.run(['xcrun','simctl','terminate',uid,bundle],capture_output=True,timeout=15)
  print('SYNTHETIC_KEYCHAIN_CASE '+variant+' '+json.dumps(item),flush=True);save()
 proof['status']='DIAGNOSTIC_COMPLETED_NOT_WMS_NATIVE_PASS';save()
except Exception as error:
 proof.update(status='DIAGNOSTIC_FAILED',errorType=type(error).__name__,systemDiagnostic=str(getattr(error,'stderr',''))[:4000]);save();print(json.dumps(proof),flush=True);raise
finally:
 if uid:subprocess.run(['xcrun','simctl','shutdown',uid],capture_output=True,timeout=30)
 print('SYNTHETIC_KEYCHAIN_FINAL '+json.dumps(proof),flush=True)
