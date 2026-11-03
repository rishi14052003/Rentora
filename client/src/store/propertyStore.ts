import { useQuery } from '@tanstack/react-query';
import { properties, building } from '../api/property.api';
export const useProperties = (owner: number) =>
  useQuery({ queryKey: ['properties', owner], queryFn: properties });
export const useBuilding = (owner: number, id: number) =>
  useQuery({
    queryKey: ['properties', owner, id],
    queryFn: () => building(id),
    enabled: id > 0,
  });
