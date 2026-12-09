import { describe, it, expect } from "vitest";
import { getSchoolYear, isSameSchoolYear, getSchoolYearStart, getSchoolYearEnd } from "./schoolYear";

describe("schoolYear", () => {
  it("3월부터 다음 해 2월까지를 같은 학년도로 본다", () => {
    expect(getSchoolYear(new Date(2026, 2, 1))).toBe(2026);
    expect(getSchoolYear(new Date(2026, 11, 9))).toBe(2026);
    expect(getSchoolYear(new Date(2027, 1, 28))).toBe(2026);
    expect(getSchoolYear(new Date(2026, 1, 28))).toBe(2025);
  });

  it("학년도 경계를 구분한다", () => {
    expect(isSameSchoolYear(new Date(2026, 1, 28), new Date(2026, 2, 1))).toBe(false);
    expect(isSameSchoolYear(new Date(2026, 3, 1), new Date(2027, 0, 15))).toBe(true);
  });

  it("학년도 시작과 끝 날짜", () => {
    expect(getSchoolYearStart(2026).getTime()).toBe(new Date(2026, 2, 1).getTime());
    expect(getSchoolYearEnd(2026).getTime()).toBe(new Date(2027, 2, 1).getTime());
  });
});
