import {AppError} from '../src/errors/AppError';
import {classifyLoginError,classifyLoginOtpError} from '../src/services/wms/auth';
import {beginSubmit,failSubmit,initialLoginForm,setEmail,setPassword} from '../src/features/auth/loginForm';

test.each([new TypeError('Network request failed'),new AppError({kind:'network',message:'transport diagnostic'})])('connection failure is retryable, preserves form data, and gives operator guidance without developer setup instructions',error=>{
 const failure=classifyLoginError(error);expect(failure.kind).toBe('network');expect(failure.message).toContain('Wi-Fi');expect(failure.message).not.toMatch(/CORS|proxy|local|transport diagnostic/i);
 const form=setPassword(setEmail(initialLoginForm,'fixture@example.invalid'),'fixture-only-password');
 const failed=failSubmit(beginSubmit(form).next,failure.message);
 expect(failed.email).toBe(form.email);expect(failed.password).toBe(form.password);
});
test('timeout explains slow response and does not imply invalid credentials',()=>{
 const failure=classifyLoginError(new AppError({kind:'timeout',message:'deadline'}));expect(failure.kind).toBe('network');expect(failure.message).toContain('phản hồi quá lâu');
 expect(failure.message).not.toMatch(/CORS|proxy|local|mật khẩu/i);
});
test('device OTP network failure remains a connection failure without consuming or fabricating attempt information',()=>{
 const failure=classifyLoginOtpError(new TypeError('Network request failed'));expect(failure.message).toContain('Wi-Fi');expect(failure.message).not.toMatch(/CORS|proxy|local/i);expect(failure.expired).toBe(false);expect(failure.locked).toBe(false);expect(failure.attemptsLeft).toBeUndefined();
});
