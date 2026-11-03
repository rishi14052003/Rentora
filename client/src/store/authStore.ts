import { useQuery } from '@tanstack/react-query';
import { session } from '../api/auth.api';
export const useSession = () =>
  useQuery({ queryKey: ['session'], queryFn: session });
