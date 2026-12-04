"""Check the owned target's resource membership before using a cloud worker."""
import re


def verify_firebase_resource(project: str):
    entries=re.findall(r'^\s*([A-F0-9]{24}) /\* GoogleService-Info\.plist in Resources \*/ = \{isa = PBXBuildFile; fileRef = ([A-F0-9]{24}); \};$',project,re.M)
    assert len(entries)==1, 'Expected one Firebase resource build-file reference'
    build_id,file_id=entries[0]
    reference=re.search(r'^\s*'+file_id+r' /\* GoogleService-Info\.plist \*/ = \{([^\n]+)\};$',project,re.M)
    assert reference and 'path = "WmsMobile/GoogleService-Info.plist";' in reference[1], 'Firebase resource path mismatch'
    target=re.search(r'^\s*([A-F0-9]{24}) /\* WmsMobile \*/ = \{\s*isa = PBXNativeTarget;(.*?)^\t\t\};',project,re.M|re.S)
    assert target, 'Owned WmsMobile application target missing'
    target_phases=re.search(r'buildPhases = \((.*?)\);',target[2],re.S)
    assert target_phases, 'Application build phases missing'
    section=re.search(r'/\* Begin PBXResourcesBuildPhase section \*/(.*?)/\* End PBXResourcesBuildPhase section \*/',project,re.S)
    assert section, 'Resource build phase missing'
    phases=re.findall(r'([A-F0-9]{24}) /\* Resources \*/ = \{.*?files = \((.*?)\);.*?\};',section[1],re.S)
    owned=[(phase,files) for phase,files in phases if phase in target_phases[1]]
    assert len(owned)==1, 'Expected one resource phase belonging to WmsMobile'
    phase,files=owned[0]
    assert files.count(build_id)==1, 'Firebase file is not included exactly once in the application resource phase'
    return {'targetId':target[1],'resourcePhaseId':phase,'resourceBuildFileId':build_id}
