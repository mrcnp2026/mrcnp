// 조직 엑셀 (개발-70) — ?g=부서 id(그 아래 포함, 비우면 전체). 시트: 조직(경로 · 유형 · 부서장 · 인원 · 시작일 · 종료일) · 부서원. 관리자만.
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { requireAdmin } from '@/lib/auth';
import { deny } from '@/lib/csv-response';
import { groupPath, groupScope, orgOptions } from '@/lib/org';
import { loadLeaders, loadOrgGroups } from '@/lib/org-data';
import { createAdminClient } from '@/lib/supabase/admin';
import { NOT_SYSTEM_ADMIN } from '@/lib/system-admin';
import { toKstDate } from '@/lib/time';

const KIND: Record<string, string> = { ceo: '대표', division: '본부', department: '부문', team: '팀', part: '파트', branch: '지점' };

export async function GET(req: Request): Promise<Response> {
  if (!(await requireAdmin().catch(() => null))) return deny(403, 'forbidden');
  const g = new URL(req.url).searchParams.get('g');
  const today = toKstDate(new Date());
  const [groups, leaders, { data: people }] = await Promise.all([
    loadOrgGroups(),
    loadLeaders(today),
    createAdminClient().from('profiles').select('id, employee_no, name, group_id, job_title, phone, email').or(NOT_SYSTEM_ADMIN).eq('active', true).order('name'),
  ]);
  if (g && !groups.some((x) => x.id === g)) return deny(400, 'invalid_input');
  const scope = g ? groupScope(groups, g) : null;
  const byId = new Map(groups.map((x) => [x.id, x]));
  const wb = new ExcelJS.Workbook();
  const org = wb.addWorksheet('조직');
  org.addRow(['조직', '유형', '부서장', '인원', '시작일', '종료일']);
  for (const o of orgOptions(groups)) {
    if (scope && !scope.has(o.id)) continue;
    const x = byId.get(o.id)!;
    org.addRow([o.label, x.kind ? KIND[x.kind] : '', leaders.get(o.id)?.name ?? '', (people ?? []).filter((p) => p.group_id === o.id).length, x.validFrom ?? '', x.validTo ?? '']);
  }
  const mem = wb.addWorksheet('부서원');
  mem.addRow(['조직', '사번', '이름', '직함', '부서장', '휴대폰', '메일']);
  for (const p of (people ?? []).filter((p) => (scope ? p.group_id && scope.has(p.group_id) : true))) {
    mem.addRow([groupPath(groups, p.group_id) ?? '미배정', p.employee_no ?? '', p.name, p.job_title ?? '', [...leaders.values()].some((l) => l.employeeId === p.id && l.groupId === p.group_id) ? '부서장' : '', p.phone ?? '', p.email ?? '']);
  }
  for (const ws of [org, mem]) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 16));
    ws.getColumn(1).width = 34;
  }
  return new Response((await wb.xlsx.writeBuffer()) as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="org.xlsx"; filename*=UTF-8''${encodeURIComponent(`조직_${today}.xlsx`)}`,
      'cache-control': 'no-store',
      'x-request-id': randomUUID(),
    },
  });
}
