// In-memory credentials for the signed-in user. Kept outside React state so a
// request retried after a token refresh never reuses a stale closure value.
// The refresh token is also persisted in SecureStore by the screen (native only).
let accessToken = "";
let refreshToken = "";
export const getToken = () => accessToken;
export const getRefresh = () => refreshToken;
export function setToken(value: string) {
  accessToken = value;
}
export function setRefresh(value: string) {
  refreshToken = value;
}
