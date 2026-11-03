import axios from 'axios';
export const api = axios.create({ baseURL: '/api', timeout: 10000 });
export function message(error: unknown) {
  if (axios.isAxiosError(error))
    return String(
      error.response?.data?.error || 'Unable to reach Rentora. Please retry.',
    );
  return 'Unable to complete the request.';
}
