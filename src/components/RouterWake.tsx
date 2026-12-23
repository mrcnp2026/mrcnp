'use client';
// 링크를 눌러 새 화면의 답이 다 왔는데도 화면이 그대로 멈춰 있던 것을 깨운다 (2026-12-23 의뢰인: 「누르면 반응이 엄청 느려」).
// 측정: Next 15.5.31에서 같은 틀 안의 이동(?tab= · 다음 직원)은 답이 온 뒤 React가 다시 그리라는 신호를 놓쳐, 다른 부품이 바뀔 때까지 13초 넘게 멈췄다.
// 아무 부품이나 한 번 다시 그리면 바로 풀린다 → 화면 이동의 답(_rsc)이 도착할 때마다 이 빈 부품을 다시 그린다.
// shortcut: 기반 프로그램의 결함을 돌아가는 방법, Next를 올린 뒤 이 부품 없이도 멈추지 않으면 지운다.
import { useEffect, useState } from 'react';

export function RouterWake() {
  const [, wake] = useState(0);
  useEffect(() => {
    if (!('PerformanceObserver' in window)) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const po = new PerformanceObserver((list) => {
      if (!list.getEntries().some((e) => e.name.includes('_rsc='))) return;
      // 답을 푸는 데 조금 걸릴 수 있어 몇 번 나눠 깨운다
      for (const ms of [0, 100, 400, 1200]) {
        const id = setTimeout(() => { timers.delete(id); wake((n) => n + 1); }, ms);
        timers.add(id);
      }
    });
    po.observe({ type: 'resource' });
    return () => {
      po.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);
  return null;
}
