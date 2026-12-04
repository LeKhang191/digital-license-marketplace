import { api, ApiError } from './client';
import { getToken, keycloak } from '../auth/keycloak';
export type SavedGame = { productId: string; createdAtUtc: string; product: { id: string; name: string; price: number } | null };
export type PriceAlert = { id: string; productId: string; name: string; oldPrice: number; newPrice: number; createdAtUtc: string; readAtUtc: string | null };
const path = '/catalog/wishlist';
async function accountApi<T>(subject: string, endpoint: string, method = 'GET') {
  if (keycloak.tokenParsed?.sub !== subject) throw new ApiError(401, 'Account changed');
  const token = await getToken();
  if (!token || keycloak.tokenParsed?.sub !== subject) throw new ApiError(401, 'Account changed');
  return api<T>(endpoint, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
}
export const getWishlist = (subject: string) => accountApi<SavedGame[]>(subject, path);
export const addWishlist = (subject: string, id: string) => accountApi<void>(subject, `${path}/${encodeURIComponent(id)}`, 'PUT');
export const removeWishlist = (subject: string, id: string) => accountApi<void>(subject, `${path}/${encodeURIComponent(id)}`, 'DELETE');
export const getPriceAlerts = (subject: string) => accountApi<PriceAlert[]>(subject, `${path}/alerts`);
export const readPriceAlert = (subject: string, id: string) => accountApi<void>(subject, `${path}/alerts/${encodeURIComponent(id)}`, 'PUT');
