import { api } from './axios';
export type User = { id: number; email: string };
export const session = async () =>
  (await api.get<User | null>('/session')).data;
export const login = async (email: string, password: string) =>
  (await api.post<User>('/login', { email, password })).data;
export const register = async (email: string, password: string) =>
  (
    await api.post<{ user: User; recovery: string }>('/register', {
      email,
      password,
    })
  ).data;
export const resetPassword = async (
  email: string,
  recovery: string,
  password: string,
) =>
  (
    await api.post<{ recovery: string }>('/reset-password', {
      email,
      recovery,
      password,
    })
  ).data;
export const logout = () => api.post('/logout', {});
