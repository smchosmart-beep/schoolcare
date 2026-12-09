/**
 * 한국 학교 학년도: 3월 1일에 시작해 다음 해 2월 말에 끝난다.
 * 학생 명단과 방문 기록에는 학년도 정보가 없으므로,
 * 학년·반·번호가 같은 다른 해 학생과 섞이지 않도록 날짜로 학년도를 구분한다.
 */
export function getSchoolYear(date: Date): number {
  return date.getMonth() >= 2 ? date.getFullYear() : date.getFullYear() - 1;
}

/** 해당 학년도의 시작(3월 1일 0시, 로컬 시간) */
export function getSchoolYearStart(schoolYear: number): Date {
  return new Date(schoolYear, 2, 1);
}

/** 해당 학년도의 끝(다음 해 3월 1일 0시, 이 시각은 포함하지 않음) */
export function getSchoolYearEnd(schoolYear: number): Date {
  return new Date(schoolYear + 1, 2, 1);
}

export function isSameSchoolYear(a: Date, b: Date): boolean {
  return getSchoolYear(a) === getSchoolYear(b);
}
