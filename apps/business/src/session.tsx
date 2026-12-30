import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, api, get, refresh, setAccess, whenSignedOut } from './api.ts';
import type { Me } from './types.ts';

type Stage = 'starting' | 'offline' | 'signedOut' | 'signedIn';
interface Session { stage: Stage; me: Me | null; start: () => void; signedIn: (r: { accessToken: string; user: Me }) => void; setMe: (m: Me) => void; signOut: () => Promise<void>; /** The account itself is gone, so there is nothing left to sign out of. */ ended: () => void }
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('washout-session');

export function SessionProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>('starting'), [me, setMe] = useState<Me | null>(null), cache = useQueryClient();
  const out = useCallback(() => { setAccess(null); setMe(null); cache.clear(); setStage('signedOut'); }, [cache]);
  const start = useCallback(() => {
    setStage('starting');
    refresh().then(() => get<Me>('/me')).then((m) => { setMe(m); setStage('signedIn'); })
      .catch((e) => { if (e instanceof ApiError && e.status === 401) out(); else setStage('offline'); });
  }, [out]);
  useEffect(() => {
    whenSignedOut(out);
    if (channel) channel.onmessage = out;
    start();
  }, [start, out]);
  const value = useMemo<Session>(() => ({
    stage, me, start, setMe,
    signedIn: (r) => { cache.clear(); setAccess(r.accessToken); setMe(r.user); setStage('signedIn'); },
    signOut: async () => {
      // An expired session is already signed out; anything else must be told to the person.
      await api('POST', '/auth/logout', {}).catch((e) => { if (!(e instanceof ApiError && e.status === 401)) throw e; });
      channel?.postMessage('out'); out();
    },
    ended: () => { channel?.postMessage('out'); out(); },
  }), [stage, me, start, out, cache]);
  return <Ctx value={value}>{children}</Ctx>;
}
