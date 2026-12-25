import { readDeviceLocation } from '../src/features/profile/currentDeviceLocation';

test('reads one current location with accuracy, without caching', async () => {
  const getCurrentPosition = jest.fn((success, _failure, _options) => success({coords: {latitude: 10.77, longitude: 106.7, accuracy: 12}}));
  await expect(readDeviceLocation({getCurrentPosition})).resolves.toEqual({latitude: 10.77, longitude: 106.7, accuracy: 12});
  expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({maximumAge: 0, timeout: 15000});
});
test('denied, unavailable, and malformed location are never displayed as valid', async () => {
  await expect(readDeviceLocation(undefined)).rejects.toThrow('chưa hỗ trợ');
  await expect(readDeviceLocation({getCurrentPosition: (_ok, fail) => fail({code: 1})})).rejects.toThrow('quyền vị trí');
  await expect(readDeviceLocation({getCurrentPosition: ok => ok({coords:{latitude: 91, longitude: 0, accuracy: 5}})})).rejects.toThrow('Không xác minh');
});
