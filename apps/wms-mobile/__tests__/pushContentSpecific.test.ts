import {
  parsePushContent,
  pushContent,
  notificationItemContent,
  PUSH_TITLE,
  PUSH_BODY,
} from '../src/features/notifications/delivery/pushPolicy';

describe('Push notification hiển thị nội dung cụ thể thay vì câu mặc định', () => {
  it('giữ nguyên title và body cụ thể từ payload có xuống dòng hoặc tiếng Việt', () => {
    const title = 'Phiếu nhập kho PN-00123';
    const body = 'Đã hoàn tất kiểm đếm 10 thùng hàng.\nKho: Kho Tổng Hoa Nam.';
    const content = parsePushContent(title, body);
    expect(content).toBeDefined();
    expect(content?.title).toBe(title);
    expect(content?.body).toBe(body);
  });

  it('pushContent trích xuất title/body/docNo từ payload thay vì trả về PUSH_BODY mặc định', () => {
    const res = pushContent({
      docNo: 'XK-9988',
      message: 'Thủ kho đã duyệt phiếu xuất hàng.',
    });
    expect(res.title).toBe('Phiếu XK-9988');
    expect(res.body).toBe('Thủ kho đã duyệt phiếu xuất hàng.');
    expect(res.body).not.toBe(PUSH_BODY);
  });

  it('notificationItemContent trích xuất đúng thông tin phiếu và nội dung khi item không có title riêng', () => {
    const item = {
      id: '13000000-0000-4000-8000-000000000001',
      title: null,
      message: 'Có sự cố linh kiện tại line 3',
      documentNo: 'BH-4567',
      severity: null,
      read: false,
      readAt: null,
      createdAt: null,
      type: null,
      subject: null,
    };
    const content = notificationItemContent(item);
    expect(content).toBeDefined();
    expect(content?.title).toBe('Phiếu BH-4567');
    expect(content?.body).toBe('Có sự cố linh kiện tại line 3');
  });

  it('fallback về PUSH_TITLE / PUSH_BODY khi hoàn toàn không có thông tin', () => {
    const res = pushContent();
    expect(res.title).toBe(PUSH_TITLE);
    expect(res.body).toBe(PUSH_BODY);
  });
});
