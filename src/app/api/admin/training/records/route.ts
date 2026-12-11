// 개인별 교육현황 엑셀 (개발-70) — ?y=YYYY. 시트: 교육 기록(사내 + 외부) · 법정교육 이수표. 관리자만.
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { requireAdmin } from '@/lib/auth';
import { deny } from '@/lib/csv-response';
import { yearReport } from '@/lib/training-data';

const KIND: Record<string, string> = { law: '법정교육', inhouse: '사내교육', external: '외부교육', online: '온라인교육', license: '자격교육', past: '과거 이력' };

export async function GET(req: Request): Promise<Response> {
  if (!(await requireAdmin().catch(() => null))) return deny(403, 'forbidden');
  const y = new URL(req.url).searchParams.get('y');
  if (!y || !/^\d{4}$/.test(y)) return deny(400, 'invalid_input');
  const { people, records, law } = await yearReport(Number(y));
  const who = new Map(people.map((p) => [p.id, p]));
  const wb = new ExcelJS.Workbook();
  const list = wb.addWorksheet('교육 기록');
  list.addRow(['교육일', '종료일', '사번', '이름', '교육명', '구분', '교육기관', '시간', '이수', '수료증번호']);
  for (const r of records) {
    const p = who.get(r.employeeId);
    list.addRow([r.date ?? '', r.endDate ?? '', p?.employeeNo ?? '', p?.name ?? '', r.title, KIND[r.kind] ?? r.kind, r.provider ?? '', r.hours ?? '', r.completed ? '이수' : r.completed === false ? '미이수' : '미서명', r.certificateNo ?? '']);
  }
  const mat = wb.addWorksheet('법정교육 이수표');
  mat.addRow(['사번', '이름', ...law.flatMap(({ course, periods }) => periods.map((pr) => `${course.name}${pr === 'H1' ? ' 상반기' : pr === 'H2' ? ' 하반기' : ''}`))]);
  for (const p of people.filter((x) => x.active)) {
    mat.addRow([p.employeeNo ?? '', p.name, ...law.flatMap(({ cells }) => (cells.get(p.id) ?? []).map((c) => (c === null ? '대상 아님' : `${c.done ? '이수' : '미이수'}${c.need ? ` ${c.hours}/${c.need}h` : ''}`)))]);
  }
  for (const ws of [list, mat]) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 16));
  }
  list.getColumn(5).width = 36;
  return new Response((await wb.xlsx.writeBuffer()) as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="training-records.xlsx"; filename*=UTF-8''${encodeURIComponent(`개인별교육현황_${y}.xlsx`)}`,
      'cache-control': 'no-store',
      'x-request-id': randomUUID(),
    },
  });
}
