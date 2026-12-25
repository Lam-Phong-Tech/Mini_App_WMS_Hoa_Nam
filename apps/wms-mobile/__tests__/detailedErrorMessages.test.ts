import { AppError, extractErrorMessage, messageForUser } from '../src/errors/AppError';

describe('Thông báo lỗi chi tiết thay vì thông báo chung chung', () => {
  it('trích xuất chi tiết validation errors từ body phản hồi backend', () => {
    const laravelBody = {
      message: 'The given data was invalid.',
      errors: {
        warehouse_id: ['Kho không hợp lệ.'],
        sku: ['Mã SKU không tồn tại trong hệ thống.'],
      },
    };
    const extracted = extractErrorMessage(laravelBody);
    expect(extracted).toContain('warehouse_id: Kho không hợp lệ.');
    expect(extracted).toContain('sku: Mã SKU không tồn tại trong hệ thống.');
  });

  it('trích xuất từ detail, description nếu message rỗng', () => {
    expect(extractErrorMessage({ detail: 'Phiếu đã đóng, không thể sửa.' })).toBe(
      'Phiếu đã đóng, không thể sửa.',
    );
    expect(extractErrorMessage({ description: 'Không tìm thấy máy in.' })).toBe(
      'Không tìm thấy máy in.',
    );
  });

  it('messageForUser hiển thị đúng nội dung lỗi cụ thể từ server (HTTP 400, 422,...) thay vì "Yêu cầu không hợp lệ"', () => {
    const error400 = new AppError({
      kind: 'http',
      status: 400,
      code: 'OUT_OF_STOCK',
      message: 'Số lượng xuất (10) vượt quá tồn kho khả dụng (5).',
    });
    const msg = messageForUser(error400);
    expect(msg).toContain('Số lượng xuất (10) vượt quá tồn kho khả dụng (5).');
    expect(msg).toContain('OUT_OF_STOCK');
    expect(msg).not.toBe('Yêu cầu không hợp lệ.');
  });

  it('messageForUser hiển thị fieldErrors cụ thể', () => {
    const validationError = new AppError({
      kind: 'http',
      status: 422,
      message: 'Dữ liệu không hợp lệ',
      fieldErrors: {
        password: ['Mật khẩu phải từ 8 ký tự trở lên.'],
      },
    });
    const msg = messageForUser(validationError);
    expect(msg).toContain('password: Mật khẩu phải từ 8 ký tự trở lên.');
  });

  it('giữ nguyên các câu fallback khi hoàn toàn không có thông điệp từ server', () => {
    expect(messageForUser(new AppError({ kind: 'http', status: 400, message: '' }))).toBe(
      'Yêu cầu không hợp lệ.',
    );
    expect(messageForUser(new AppError({ kind: 'http', status: 500, message: '' }))).toBe(
      'Máy chủ đang gặp sự cố. Thử lại sau.',
    );
  });
});
test('P08 unavailable semantic group is not reported as a missing API server configuration',()=>{
  for(const code of ['P08_STATUS_GROUP_NOT_APPLICABLE','P08_STATUS_GROUP_UNAVAILABLE']){
    const result=messageForUser(new AppError({kind:'config',code,message:'internal guard'}));
    expect(result).toContain('Nhóm trạng thái');expect(result).not.toContain('chưa được cấu hình máy chủ');
  }
  expect(messageForUser(new AppError({kind:'config',message:'missing origin'}))).toBe('Ứng dụng chưa được cấu hình máy chủ. Liên hệ quản trị.');
});
