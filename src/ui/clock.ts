import { useLayoutEffect, useState } from 'react';

/** Текущее время для таймера. С началом нового этапа (key) берём его сразу, ещё до отрисовки: иначе первую секунду
 *  таймер показывал бы больше полного времени — «45:01», а после долгого чтения вступления и «46:00». */
export function useNow(active: boolean, key: string) {
  const [now, setNow] = useState(Date.now());
  useLayoutEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active, key]);
  return now;
}

/** Оставшееся время «м:сс»; после окончания стоит на 0:00, а не уходит в минус. */
export function clock(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
