export type DeviceLocation = { latitude: number; longitude: number; accuracy: number };
export type BrowserLocation = { getCurrentPosition(success: (position: {coords: DeviceLocation}) => void, failure: (error: {code: number}) => void, options: {enableHighAccuracy: boolean; timeout: number; maximumAge: number}): void };
/** One user-initiated reading, kept in memory and never sent to a third party. */
export function readDeviceLocation(geo: BrowserLocation | undefined): Promise<DeviceLocation> {
  if (!geo) return Promise.reject(new Error('Thiết bị chưa hỗ trợ lấy vị trí tại đây.'));
  return new Promise((resolve, reject) => geo.getCurrentPosition(
    position => {
      const {latitude, longitude, accuracy} = position.coords;
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(accuracy) || accuracy < 0) {
        reject(new Error('Không xác minh được vị trí thiết bị.')); return;
      }
      resolve({latitude, longitude, accuracy});
    },
    error => reject(new Error(error.code === 1 ? 'Chưa được cấp quyền vị trí. Hãy cho phép vị trí trong trình duyệt.' : error.code === 3 ? 'Lấy vị trí quá thời gian. Hãy thử lại.' : 'Không lấy được vị trí thiết bị.')),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 0},
  ));
}
