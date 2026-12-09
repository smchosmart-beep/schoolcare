-- 학생 한 명의 방문 기록을 기간(학년도)과 이름으로 좁혀 조회한다.
-- 학년·반·번호는 해마다(또는 같은 해에도) 다른 학생에게 쓰일 수 있으므로,
-- 기간·이름·제외할 방문을 DB에서 먼저 거른 뒤 한도를 적용한다.
-- 이름은 비결정적 암호화라 복호화한 값으로 비교한다 (학년·반·번호·기간으로 먼저 좁힌 뒤라 대상이 적다).
create or replace function public.get_student_visits_in_range(
  p_teacher_id uuid,
  p_grade integer,
  p_class text,
  p_number integer,
  p_name text,
  p_start timestamptz,
  p_end timestamptz,
  p_exclude_id uuid default null,
  p_limit integer default 50
)
returns table(
  id uuid,
  teacher_id uuid,
  student_grade integer,
  student_class text,
  student_number integer,
  student_name text,
  visit_type text,
  health_issue text,
  treatment text,
  medication text,
  self_treatment_item text,
  status text,
  temperature text,
  visited_at timestamp with time zone,
  created_at timestamp with time zone,
  updated_at timestamp with time zone
)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, v.teacher_id, v.student_grade, v.student_class, v.student_number,
    extensions.pgp_sym_decrypt(extensions.dearmor(v.student_name), public.private_encryption_key())::text as student_name,
    v.visit_type, v.health_issue, v.treatment, v.medication,
    v.self_treatment_item, v.status, v.temperature, v.visited_at, v.created_at, v.updated_at
  from visits v
  where v.teacher_id = p_teacher_id
    and v.teacher_id = auth.uid()
    and v.student_grade = p_grade
    and v.student_class = p_class
    and v.student_number = p_number
    and v.visited_at >= p_start
    and v.visited_at < p_end
    and (p_exclude_id is null or v.id <> p_exclude_id)
    and extensions.pgp_sym_decrypt(extensions.dearmor(v.student_name), public.private_encryption_key())::text = p_name
  order by v.visited_at desc
  limit p_limit;
$$;

revoke execute on function public.get_student_visits_in_range(uuid, integer, text, integer, text, timestamptz, timestamptz, uuid, integer) from public, anon;
grant execute on function public.get_student_visits_in_range(uuid, integer, text, integer, text, timestamptz, timestamptz, uuid, integer) to authenticated;
