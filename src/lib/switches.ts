// 통합설정 스위치 (2026-10-19 의뢰인: 알림 · 요청 · 고급옵션 등을 PC에서 켜고 끌 수 있게). 서버 전용.
// 값은 회사 정보 이력(company_profile_versions)의 switches 칸에 함께 남는다 — 바꿀 때마다 한 줄, 누가 언제 바꿨는지 남는다.
// 저장된 값이 없으면 켜짐(지금까지의 동작). 여기 없는 항목은 법 · 계산에 걸려 있어 화면에서 「고정」으로만 보인다.
import 'server-only';
import { ApiError } from '@/lib/api';
import { companyProfile, putCompanyProfile } from '@/lib/company';

export const SWITCHES = [
  'notify.notice', // 새 공지를 앱을 열 때 팝업으로
  'notify.request', // 관리자 메뉴의 대기 요청 숫자
  'notify.push', // 폰 알림 보내기 (출퇴근 · 휴가 · 정정)
  'request.punch', // 출퇴근 장소 밖 출근/퇴근 요청 (끄면 장소 밖에서는 찍히지 않는다)
  'request.correction', // 출퇴근기록 정정 요청 (시각 수정 · 무효)
  'request.missing', // 미출근 · 미퇴근 요청 = 빠진 출근 · 퇴근 넣기 (2026-11-04 의뢰인: 정정과 따로 켜고 끈다)
  'request.shift', // 근무일정 생성 요청
  'request.leave', // 휴가 신청
  'request.leaveDelete', // 휴가 삭제 요청
  'request.work', // 외근 · 출장 · 재택 신청
  'leave.hourly', // 시간 단위 휴가 신청
  'leave.payoutAllowances', // 연차수당 계산에 통상임금 수당 포함 (끄면 계약 시급만, 2026-10-20)
  'message.translate', // 공지 번역 초안
  'report.week52', // 직원 · 관리자 홈의 주 52시간 표시
  'advanced.homeCards', // 직원이 홈 카드를 켜고 끄기
  'advanced.brand', // 상단 줄 · 로그인 화면의 회사 로고
  // 승인이 최고관리자까지 가는가 (권한-15, 2026-12-20 의뢰인) — 끄면 사업부장 승인이 최종(사업부장 없는 사업부는 최고관리자)
  'approval.top.shift', 'approval.top.correction', 'approval.top.punch', 'approval.top.work', 'approval.top.leave', 'approval.top.leaveDelete', 'approval.top.overtime',
] as const;
export type SwitchKey = (typeof SWITCHES)[number];
export const isSwitchKey = (k: unknown): k is SwitchKey => typeof k === 'string' && (SWITCHES as readonly string[]).includes(k);
/** 저장한 적 없으면 꺼짐인 스위치 — 권한-15: 근무일정 · 정정 · 출퇴근 요청 · 외근은 사업부장에서 끝 */
const DEFAULT_OFF: readonly SwitchKey[] = ['approval.top.shift', 'approval.top.correction', 'approval.top.punch', 'approval.top.work'];

/** 지금 스위치 값 — 저장한 적 없으면 켜짐(DEFAULT_OFF는 꺼짐) */
export async function switches(): Promise<Record<SwitchKey, boolean>> {
  const saved = (await companyProfile()).switches ?? {};
  return Object.fromEntries(SWITCHES.map((k) => [k, saved[k] ?? !DEFAULT_OFF.includes(k)])) as Record<SwitchKey, boolean>;
}
export async function switchOn(k: SwitchKey): Promise<boolean> {
  return (await switches())[k];
}

export async function putSwitch(k: SwitchKey, on: boolean, actorId: string): Promise<void> {
  const saved = (await companyProfile()).switches ?? {};
  await putCompanyProfile({ switches: { ...saved, [k]: on } }, actorId);
}

/** 명세서 산출방식(계산 방법) 보이기 (2026-10-30 의뢰인) — 관리자가 「내 급여 조회」에서 켜고 끈다. 켜면 직원 화면 · 급여명세서 PDF에 계산 방법이 나오고,
 *  끄면 화면에서 숨기고 PDF에서는 계산 방법 칸이 통째로 빠진다. 다른 스위치와 달리 저장한 적 없으면 꺼짐 */
export const SLIP_CALC = 'payslip.calcMethod';
export async function slipCalcShown(): Promise<boolean> {
  return (await companyProfile()).switches?.[SLIP_CALC] === true;
}
export async function putSlipCalc(on: boolean, actorId: string): Promise<void> {
  const saved = (await companyProfile()).switches ?? {};
  await putCompanyProfile({ switches: { ...saved, [SLIP_CALC]: on } }, actorId);
}

/** 직원 요청 API 입구 — 스위치가 꺼져 있으면 403 (화면은 단추를 숨기지만 주소로 바로 보내는 것도 막는다) */
export async function requireSwitch(k: SwitchKey, code = 'feature_off'): Promise<void> {
  if (!(await switchOn(k))) throw new ApiError(403, code);
}
