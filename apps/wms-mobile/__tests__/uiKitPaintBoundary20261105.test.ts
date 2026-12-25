import fs from 'fs';import path from 'path';import crypto from 'crypto';import * as ts from 'typescript';
import {tokens} from '../src/theme/tokens';import {FIELD_FOCUS} from '../src/theme/fieldFocus';import {UI_KIT_COLORS as c} from '../src/theme/uiKitV3';
import {SCANNER_REFERENCE_PROFILE,SCANNER_REFERENCE_COLORS} from '../src/theme/reference/scannerReference';
import * as presenterPaintReferences from '../src/theme/reference/presenterPaints';
import {RECORD_TIME_DISPLAY_REFERENCE} from '../src/theme/reference/recordTimeDisplay';

// Independently pinned by the approved R5/presenter-paints-fix.json migration:
// 379 exact name/value bindings, with the two original SVG strings unchanged.
// recordTimeDisplay contains the timestamp suffix #000000, not black paint;
// the syntax scanner still sees it, so its exact audited bytes are pinned too.
const auditedPresenterSources:Readonly<Record<string,string>>=Object.freeze({
  'theme/reference/presenterPaints.ts':'fbcc5d2d78fbd2d3d908d1245b27eb27ef90783135f9b83de95e20ba1ea91158',
  'theme/reference/presenterArtwork.ts':'030b48f45f115d4272d864b7c8c48765887b85112ecf0e59a88d77cd4b9beda6',
  'theme/reference/recordTimeDisplay.ts':'5563da562913e49e99af4d8bd1fc6b0cac105ca9a95b4200c8662f9d0625595e',
});
function isAuditedPresenterSource(file:string,content:string):boolean {
  return Object.prototype.hasOwnProperty.call(auditedPresenterSources,file)&&
    crypto.createHash('sha256').update(content).digest('hex')===auditedPresenterSources[file];
}
test('runtime color and field contracts are immutable and focus uses supplied roles',()=>{expect(Object.isFrozen(tokens)).toBe(true);expect(Object.isFrozen(tokens.colors)).toBe(true);expect(Object.isFrozen(tokens.field)).toBe(true);expect(FIELD_FOCUS.soft).toBe(c['focus.ring']);expect(FIELD_FOCUS.width).toBe(2);expect((FIELD_FOCUS as any).offset).toBe(3);});
test('recursive theme paint boundary explicitly permits the requested 91-panel Scanner reference palette',()=>{
  const root=path.resolve(__dirname,'../src');
  const files=['web/main.tsx','ui/webFocus.ts'];
  // The latest user request selects the published Scanner colors. This exact
  // source file joins the generated kit and approved operation identity. R5's
  // named presenter references require their exact audited content; no component
  // or arbitrary nested theme palette receives an inline-paint waiver.
  const allowedPaintSources=new Set([
    'theme/kitV3/hn-tokens.ts',
    'theme/operationPalette.ts',
    'theme/reference/scannerReference.ts',
    ...Object.keys(auditedPresenterSources),
  ]);
  function collect(dir:string):void {
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const target=path.join(dir,entry.name);
      if(entry.isDirectory()) collect(target);
      else if(/\.[jt]sx?$/.test(entry.name)) files.push(path.relative(root,target).replaceAll('\\','/'));
    }
  }
  collect(path.join(root,'theme'));
  expect(files).toContain('theme/reference/scannerReference.ts');
  expect(files).toContain('theme/kitV3/hn-tokens.ts');
  const violations:Array<{file:string;line:number}>=[];
  const paintSources=new Set<string>();
  for(const file of files) {
    const content=fs.readFileSync(path.join(root,file),'utf8');
    const source=ts.createSourceFile(file,content,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    function visit(node:ts.Node):void {
      if((ts.isStringLiteralLike(node)||ts.isTemplateHead(node)||ts.isTemplateMiddle(node)||ts.isTemplateTail(node))&&
        /#[\da-f]{3,8}\b|rgba?\([\d\s.,]+\)|hsla?\([\d\s.,%]+\)/i.test(node.text)) {
        paintSources.add(file);
        if(!allowedPaintSources.has(file)||
          (Object.prototype.hasOwnProperty.call(auditedPresenterSources,file)&&!isAuditedPresenterSource(file,content)))
          violations.push({file,line:source.getLineAndCharacterOfPosition(node.getStart()).line+1});
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
  expect([...paintSources].sort()).toEqual([...allowedPaintSources].sort());
  expect(violations).toEqual([]);
});

test.each(Object.keys(auditedPresenterSources))('audited reference %s rejects changed content and unregistered palette paths',file=>{
  const root=path.resolve(__dirname,'../src');
  const content=fs.readFileSync(path.join(root,file),'utf8');
  expect(isAuditedPresenterSource(file,content)).toBe(true);
  expect(isAuditedPresenterSource(file,content+"\nexport const unreviewedPaint = '#ff00aa';\n")).toBe(false);
  expect(isAuditedPresenterSource(file,content.replace(/#[\da-f]{3,8}\b/i,'#ff00aa'))).toBe(false);
  expect(isAuditedPresenterSource('theme/reference/unreviewedPalette.ts',content)).toBe(false);
  expect(isAuditedPresenterSource('theme/nested/presenterPaints.ts',content)).toBe(false);
});

test('audited semantic presenter roles and the non-paint record-time marker remain immutable',()=>{
  for(const group of Object.values(presenterPaintReferences)) {
    expect(Object.isFrozen(group)).toBe(true);
    expect(Object.values(group).every(value=>typeof value==='string')).toBe(true);
  }
  expect(Object.isFrozen(RECORD_TIME_DISPLAY_REFERENCE)).toBe(true);
  expect(RECORD_TIME_DISPLAY_REFERENCE.unavailableSuffix).toBe('#000000');
});

test('Scanner reference paints declare their published source and exact logical frame',()=>{
  expect(SCANNER_REFERENCE_PROFILE.id).toBe('scanner-published-91-panels-494x950');
  expect(SCANNER_REFERENCE_PROFILE.source).toMatchObject({
    kind:'published-prototype',url:'https://duc-nguyen98.github.io/ScannerHNApp/review/',
    runtime:'docs/review/runtime/flows',panelCount:91,requestedAt:'2026-11-07',
  });
  expect(SCANNER_REFERENCE_PROFILE.frame).toEqual({width:494,height:950});
  for(const value of [SCANNER_REFERENCE_PROFILE,SCANNER_REFERENCE_PROFILE.source,SCANNER_REFERENCE_PROFILE.frame,
    SCANNER_REFERENCE_PROFILE.sources,SCANNER_REFERENCE_COLORS,...Object.values(SCANNER_REFERENCE_COLORS)]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
});
test('disabled controls use explicit kit paints rather than fading enabled colors',()=>{const root=path.resolve(__dirname,'../src/features'),found:any[]=[];function scan(dir:string){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory()){scan(file);continue;}if(!file.endsWith('.tsx')||file.endsWith('P10BeforeSnapshot.tsx'))continue;const s=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);function visit(n:ts.Node){if(ts.isPropertyAssignment(n)&&n.name.getText(s)==='opacity'){const expr=n.initializer.getText(s),parent=ts.isPropertyAssignment(n.parent.parent)?n.parent.parent.name.getText(s):'';if((/disabled|busy/.test(expr)&&!/^[1]$/.test(expr))||(/^disabled/.test(parent)&&expr!=='1'))found.push({file:path.relative(root,file),line:s.getLineAndCharacterOfPosition(n.getStart()).line+1});}if(ts.isBinaryExpression(n)&&n.getText(s)==="ink + '80'")found.push({file:path.relative(root,file),line:s.getLineAndCharacterOfPosition(n.getStart()).line+1});ts.forEachChild(n,visit);}visit(s);}}scan(root);expect(found).toEqual([]);});
