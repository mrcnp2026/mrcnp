import { describe, expect, it } from 'vitest';
import { initialsOf, suggestEmployeeNo } from '../src/lib/employee-no';

describe('새 사번 제안 (이니셜 3글자 + 생일 4자리)', () => {
  it('한글 이름 이니셜 — 성은 흔한 영문 표기', () => {
    expect(initialsOf('이상준')).toBe('lsj');
    expect(initialsOf('강상목')).toBe('ksm');
    expect(initialsOf('정재호')).toBe('jjh');
    expect(initialsOf('박영희')).toBe('pyh');
    expect(initialsOf('김은아')).toBe('kea');
    expect(initialsOf('최지우')).toBe('cju');
  });
  it('영문 이름은 낱말 첫 글자', () => {
    expect(initialsOf('Nguyen Van An')).toBe('nva');
  });
  it('생일 월일 4자리를 붙인다, 생일이 없으면 제안하지 않는다', () => {
    expect(suggestEmployeeNo('이상준', '1980-03-04')).toBe('lsj-0304');
    expect(suggestEmployeeNo('이상준', null)).toBeNull();
    expect(suggestEmployeeNo('이상준', '03-04')).toBeNull();
  });
});
