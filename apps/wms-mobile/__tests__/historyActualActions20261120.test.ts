import {historyAction,historyStatus} from '../src/features/history/historyPresentation';
import {timelineEventTitle} from '../src/features/documents/p12/timeline';

// Actual action keys observed through read-only warehouse history queries.
test.each([
  ['post_issue','Ghi sổ phiếu xuất'],['post_receipt','Ghi sổ phiếu nhập'],
  ['scan_start','Bắt đầu quét'],['cancel','Hủy'],
  ['RECEIVE','Tiếp nhận'],['CHECK','Kiểm tra'],['REPAIR','Sửa chữa'],
  ['COMPLETE','Hoàn tất sửa chữa'],['RETURN','Trả khách'],
  ['ASSIGN_ITEM_NFC','Gán thẻ NFC'],['REVOKE_ITEM_NFC','Thu hồi thẻ NFC'],
])('actual history action %s has its business label', (action,label)=>{
  expect(historyAction(action)).toBe(label);
});
test('history SCANNING is presented as waiting for Web while the stored enum is unchanged',()=>{
  const event={status:'SCANNING'};expect(historyStatus(event.status)).toBe('Chờ xử lý trên Web');expect(event.status).toBe('SCANNING');
  expect(historyStatus('POSTED')).toBe('Đã ghi sổ');
});
test.each([
  ['post_issue','outbound','Ghi sổ phiếu xuất'],['post_receipt','inbound','Ghi sổ phiếu nhập'],
  ['RECEIVE','warranty','Tiếp nhận bảo hành'],['COMPLETE','warranty','Hoàn tất sửa chữa'],
  ['ASSIGN_ITEM_NFC','nfc','Gán thẻ NFC'],
])('document timeline preserves the same real action %s', (action,source,label)=>{
  expect(timelineEventTitle(action,source)).toBe(label);
});
