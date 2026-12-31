import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { api, get } from './api.ts';
import type { Ability, Business, Category, Location, Mine } from './types.ts';

export const useMine = () => useQuery({ queryKey: ['mine'], queryFn: () => get<Mine>('/business/me') });
export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => get<{ items: Category[] }>('/vehicle-categories').then((r) => r.items), staleTime: Infinity });

interface Chosen { business: Business; location: Location | null; setLocation: (id: string) => void }
export const BusinessContext = createContext<Chosen>(null!);
export const useBusiness = () => {
  const c = useContext(BusinessContext), cache = useQueryClient();
  return {
    ...c, can: (a: Ability) => c.business.can.includes(a),
    /** Every settings route answers with the whole updated business. */
    save: async (method: 'POST' | 'PUT' | 'DELETE', path: string, body: unknown) => {
      const b = await api<Business>(method, path, body);
      cache.setQueryData(['business', b.id], b);
      return b;
    },
  };
};
