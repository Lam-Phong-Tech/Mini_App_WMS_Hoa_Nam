"""Real system Allow + production login taps, no text entry/auth/permission pre-grant."""
from pathlib import Path
import hashlib,json,os,signal,subprocess,time
from ios_ui_env import ui_environment


def interact(root, app_dir, uid, proof, save):
    driver=json.loads((root/'ios-ui-driver.json').read_text())
    assert driver['version']=='2.13.0' and driver['officialZipSha256']=='ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff'
    binary=Path(driver['bin']).resolve()
    assert binary.is_relative_to(root/'.qa-tools') and binary.is_file()
    env=ui_environment(os.environ)
    video=root/'ios-startup-ui.mp4'
    video_log=open(root/'ios-startup-video.log','wb')
    recording=subprocess.Popen(['xcrun','simctl','io',uid,'recordVideo','--codec=h264',str(video)],stdout=video_log,stderr=video_log)
    flows={}

    def flow(name):
        source=app_dir/'qa/ios'/f'{name}.yaml'
        text=source.read_text()
        assert all(command not in text for command in ['launchApp','clearState','clearKeychain','setPermissions','inputText','pressKey'])
        # Maestro confines screenshots to its own output directory. Keep this
        # name relative and copy the unchanged PNG after the flow completes.
        text=text.replace('__SCREENSHOT__',json.dumps('ios-first-notification-consent'))
        rendered=root/f'ios-ui-{name}.yaml';rendered.write_text(text)
        report=root/f'ios-ui-{name}.xml'
        with open(root/f'ios-ui-{name}.log','w') as log:
            result=subprocess.run([str(binary),'--device',uid,'test','--format','junit','--output',str(report),
                                   '--test-output-dir',str(root/'ios-ui-driver-output'),str(rendered)],
                                  env=env,cwd=root,stdout=log,stderr=subprocess.STDOUT,timeout=240)
        if result.returncode!=0:
            # The cloud app is fresh and no text/credentials are entered. Emit
            # bounded driver diagnostics so failures do not require another build.
            print('\n'.join((root/f'ios-ui-{name}.log').read_text(errors='replace').splitlines()[-45:]),flush=True)
        assert result.returncode==0, 'Production UI interaction failed: '+name
        if name=='consent-allow':
            shots=list((root/'ios-ui-driver-output').rglob('ios-first-notification-consent.png'))
            assert len(shots)==1, 'Expected one original system-consent screenshot'
            (root/'ios-first-notification-consent.png').write_bytes(shots[0].read_bytes())
        flows[name]={'passed':True,'junit':report.name,'flowSha256':hashlib.sha256(text.encode()).hexdigest()}
        proof['productionUiFlows']=flows;save()

    try:
        flow('consent-allow')
        subprocess.run(['xcrun','simctl','io',uid,'screenshot',str(root/'ios-login-after-consent.png')],check=True,timeout=30)
        # A real relaunch with TCC/user defaults retained; no permission shortcuts.
        subprocess.run(['xcrun','simctl','terminate',uid,'vn.info.lptech.wmshoanam'],check=True,timeout=30)
        subprocess.run(['xcrun','simctl','launch',uid,'vn.info.lptech.wmshoanam'],check=True,timeout=60)
        flow('login-links')
        subprocess.run(['xcrun','simctl','terminate',uid,'vn.info.lptech.wmshoanam'],check=True,timeout=30)
        subprocess.run(['xcrun','simctl','launch',uid,'vn.info.lptech.wmshoanam'],check=True,timeout=60)
        # Assert the unchanged login after an actual relaunch and tap the real field.
        flow('login-keyboard')
        subprocess.run(['xcrun','simctl','io',uid,'screenshot',str(root/'ios-root-password-keyboard.png')],check=True,timeout=30)
        proof['postConsentUiActionsCompleted']=True
        proof['notificationPermissionSelectedThroughSystemUi']='ALLOW'
        proof['productionLinkTapChecks']='BLANK_ROW_STAYS_LOGIN_TEXT_OPENS_RECOVERY'
        proof['productionPasswordTaps']=4
        proof['warehouseLoginSubmitted']=False
        save()
    finally:
        if recording.poll() is None:
            recording.send_signal(signal.SIGINT)
            try:recording.wait(timeout=30)
            except subprocess.TimeoutExpired:recording.terminate();recording.wait(timeout=10)
        video_log.close()
        proof['productionUiVideo']={'file':video.name,'bytes':video.stat().st_size if video.is_file() else 0}
        save()
