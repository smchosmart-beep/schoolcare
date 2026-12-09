import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";

type Resolver = (v: { data: unknown; error: unknown }) => void;
const rpcCalls: { fn: string; args: Record<string, unknown>; resolve: Resolver }[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) =>
      new Promise((resolve) => rpcCalls.push({ fn, args, resolve })),
    from: () => ({
      select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [] }) }) }),
    }),
  },
}));

import VisitRecordModal from "../VisitRecordModal";

const visit = (id: string, num: number, visited_at = "2026-12-09T01:00:00Z") => ({
  id,
  student_name: id,
  student_grade: 4,
  student_class: "매",
  student_number: num,
  health_issue: null,
  treatment: null,
  medication: null,
  temperature: null,
  visited_at,
});

const record = (id: string, issue: string, student_name = "a") => ({
  id,
  student_name,
  visited_at: "2026-11-01T01:00:00Z",
  health_issue: issue,
  treatment: null,
  temperature: null,
  visit_type: "teacher_visit",
  self_treatment_item: null,
});

const props = { onClose: () => {}, onSave: () => {}, teacherId: "t1" };

describe("VisitRecordModal 이전 방문 기록", () => {
  beforeEach(() => {
    rpcCalls.length = 0;
  });

  it("같은 학년도 범위로 조회하고 현재 방문은 제외한다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    const call = rpcCalls.find((c) => c.fn === "get_student_visits_in_range")!;
    expect(call.args).toMatchObject({
      p_number: 66,
      p_name: "a",
      p_exclude_id: "a",
      p_start: new Date(2026, 2, 1).toISOString(),
      p_end: new Date(2027, 2, 1).toISOString(),
      p_limit: 50,
    });
  });

  it("다른 방문으로 바뀐 뒤 늦게 도착한 이전 응답은 표시하지 않는다", async () => {
    const { rerender } = render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    rerender(<VisitRecordModal {...props} open visit={visit("b", 67)} />);
    const [callA, callB] = rpcCalls.filter((c) => c.fn === "get_student_visits_in_range");
    expect(callB.args.p_number).toBe(67);

    await act(async () => callB.resolve({ data: [record("rb", "B학생기록", "b")], error: null }));
    await act(async () => callA.resolve({ data: [record("ra", "A학생기록")], error: null }));

    expect(screen.getByText(/B학생기록/)).toBeInTheDocument();
    expect(screen.queryByText(/A학생기록/)).not.toBeInTheDocument();
  });

  it("새 DB 함수가 없으면 기존 함수 결과를 같은 학년도로 거른다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    await act(async () => rpcCalls[0].resolve({ data: null, error: { code: "PGRST202", message: "not found" } }));
    const fallback = rpcCalls.find((c) => c.fn === "get_student_visits_decrypted")!;
    await act(async () =>
      fallback.resolve({
        data: [
          { ...record("old", "작년기록"), visited_at: "2025-11-01T01:00:00Z" },
          record("new", "올해기록"),
          { ...record("a", "현재방문"), visited_at: "2026-12-09T01:00:00Z" },
          record("other", "같은번호다른학생", "다른학생"),
        ],
        error: null,
      })
    );
    expect(screen.getByText(/올해기록/)).toBeInTheDocument();
    expect(screen.queryByText(/작년기록/)).not.toBeInTheDocument();
    expect(screen.queryByText(/현재방문/)).not.toBeInTheDocument();
    expect(screen.queryByText(/같은번호다른학생/)).not.toBeInTheDocument();
  });

  it("새 DB 함수가 다른 이유로 실패하면 기존 함수로 넘어가지 않고 오류와 다시 시도를 보여 준다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    await act(async () => rpcCalls[0].resolve({ data: null, error: { code: "57014", message: "timeout" } }));
    expect(rpcCalls.some((c) => c.fn === "get_student_visits_decrypted")).toBe(false);
    expect(screen.getByText("이전 방문 기록을 불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.queryByText("이전 방문 기록이 없습니다")).not.toBeInTheDocument();

    await act(async () => screen.getByRole("button", { name: "다시 시도" }).click());
    const retry = rpcCalls.filter((c) => c.fn === "get_student_visits_in_range");
    expect(retry).toHaveLength(2);
    await act(async () => retry[1].resolve({ data: [record("r1", "재시도기록")], error: null }));
    expect(screen.getByText(/재시도기록/)).toBeInTheDocument();
  });

  it("함수 내부 오류(42883)는 미배포로 보지 않고 오류와 다시 시도를 보여 준다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    await act(async () =>
      rpcCalls[0].resolve({ data: null, error: { code: "42883", message: "function extensions.dearmor(text) does not exist" } })
    );
    expect(rpcCalls.some((c) => c.fn === "get_student_visits_decrypted")).toBe(false);
    expect(screen.getByText("이전 방문 기록을 불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });

  it("대체 경로의 기존 함수도 실패하면 오류를 보여 준다", async () => {
    render(<VisitRecordModal {...props} open visit={visit("a", 66)} />);
    await act(async () => rpcCalls[0].resolve({ data: null, error: { code: "PGRST202", message: "not found" } }));
    const fallback = rpcCalls.find((c) => c.fn === "get_student_visits_decrypted")!;
    await act(async () => fallback.resolve({ data: null, error: { code: "500", message: "down" } }));
    expect(screen.getByText("이전 방문 기록을 불러오지 못했습니다")).toBeInTheDocument();
  });
});
