import {documentFileMetadata} from '../src/features/documents/p12/uiPresentation';
test.each([
 ['2026-11-23T04:09:58Z','23/11/2026 11:09:58'],
 ['2026-11-23 04:09:58+00','23/11/2026 11:09:58'],
 ['2026-11-23 11:09:58.123456+07','23/11/2026 11:09:58'],
 ['2026-11-23 11:09:58+0700','23/11/2026 11:09:58'],
])('attachment metadata preserves source instant %s in Vietnam time', (raw,expected)=>{
 const value=documentFileMetadata('image/jpeg',2202009,raw);
 expect(value).toContain('JPEG · 2.1 MB');
 expect(value).toContain(expected);
});
test.each([null,''])('missing uploaded time %j remains explicit and never becomes current time',raw=>{
 expect(documentFileMetadata('application/pdf',0,raw)).toContain('Chưa ghi nhận thời gian');
});
test.each(['2026-11-23 11:09:58','2026-11-23T11:09:58.123456'])(
 'legacy civil timestamp %s preserves supplied clock without guessing an offset',raw=>{
 expect(documentFileMetadata('image/jpeg',2202009,raw)).toContain('23/11/2026 11:09:58 (giờ máy chủ)');
 });

test.each(['2026-02-30T00:00:00Z','2026-02-30 11:09:58','2026-11-23 25:09:58','IMG_20261123_110958.jpg',0,true])(
 'invalid attachment time %j never borrows filename/document/current time',raw=>{
 const value=documentFileMetadata('application/pdf',null,raw);
 expect(value).toContain('Chưa xác minh thời gian');
 expect(value).toContain('Chưa rõ dung lượng');
 expect(value).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
 });
