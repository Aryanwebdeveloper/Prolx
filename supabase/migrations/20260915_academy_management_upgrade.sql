-- ═══════════════════════════════════════════════════════════════════════
-- PROLX ACADEMY MANAGEMENT SYSTEM UPGRADE
-- Migration: 20260915_academy_management_upgrade.sql
-- Idempotent script: Safe to run multiple times
-- ═══════════════════════════════════════════════════════════════════════

-- ── 1. ACADEMY PAYMENTS TABLE ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS academy_payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id   UUID REFERENCES academy_enrollments(id) ON DELETE CASCADE,
  student_id      UUID REFERENCES academy_students(id) ON DELETE SET NULL,
  payment_number  TEXT,
  amount          NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_type    TEXT DEFAULT 'installment',
  payment_method  TEXT DEFAULT 'cash',
  transaction_ref TEXT,
  payment_date    DATE DEFAULT CURRENT_DATE,
  status          TEXT DEFAULT 'completed',
  notes           TEXT,
  received_by     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- Ensure all columns exist on academy_payments if pre-existing
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS enrollment_id UUID REFERENCES academy_enrollments(id) ON DELETE CASCADE;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES academy_students(id) ON DELETE SET NULL;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS payment_number TEXT;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS amount NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS payment_type TEXT DEFAULT 'installment';
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash';
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS transaction_ref TEXT;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS payment_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'completed';
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE academy_payments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- ── 2. ACADEMY ATTENDANCE TABLE ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS academy_attendance (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id       UUID REFERENCES academy_courses(id) ON DELETE CASCADE,
  batch_id        UUID REFERENCES academy_batches(id) ON DELETE CASCADE,
  student_id      UUID REFERENCES academy_students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status          TEXT NOT NULL DEFAULT 'present',
  notes           TEXT,
  marked_by       UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT now(),
  UNIQUE (batch_id, student_id, attendance_date)
);

ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES academy_courses(id) ON DELETE CASCADE;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES academy_batches(id) ON DELETE CASCADE;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES academy_students(id) ON DELETE CASCADE;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS attendance_date DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'present';
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS marked_by UUID REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE academy_attendance ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- ── 3. EXTEND ACADEMY ENROLLMENTS ──────────────────────────────────────
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS fee NUMERIC(10,2) DEFAULT 0;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS discount NUMERIC(10,2) DEFAULT 0;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS final_fee NUMERIC(10,2) DEFAULT 0;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS remaining_amount NUMERIC(10,2) DEFAULT 0;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS registration_fee NUMERIC(10,2) DEFAULT 0;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS is_registration BOOLEAN DEFAULT false;
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS registration_status TEXT DEFAULT 'approved';
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS completion_status TEXT DEFAULT 'in_progress';
ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS completion_date DATE;

-- ── 4. EXTEND ACADEMY DEMO BOOKINGS ────────────────────────────────────
ALTER TABLE academy_demo_bookings DROP CONSTRAINT IF EXISTS academy_demo_bookings_status_check;
ALTER TABLE academy_demo_bookings ADD CONSTRAINT academy_demo_bookings_status_check 
  CHECK (status IN ('pending','confirmed','attended','not_attended','converted','completed','cancelled','rescheduled'));

ALTER TABLE academy_demo_bookings ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES academy_courses(id) ON DELETE SET NULL;
ALTER TABLE academy_demo_bookings ADD COLUMN IF NOT EXISTS converted_enrollment_id UUID REFERENCES academy_enrollments(id) ON DELETE SET NULL;
ALTER TABLE academy_demo_bookings ADD COLUMN IF NOT EXISTS attended_at TIMESTAMPTZ;

-- ── 5. EXTEND ACADEMY COURSES & BATCHES ────────────────────────────────
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS mode TEXT DEFAULT 'online';
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS available_seats INT DEFAULT 30;
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS total_seats INT DEFAULT 30;
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS syllabus TEXT[];
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS requirements TEXT[];

ALTER TABLE academy_batches ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE academy_batches ADD COLUMN IF NOT EXISTS available_seats INT DEFAULT 30;

-- ── 6. INDEXES FOR HIGH-PERFORMANCE SEARCH ─────────────────────────────
CREATE INDEX IF NOT EXISTS idx_acad_pay_enrollment ON academy_payments(enrollment_id);
CREATE INDEX IF NOT EXISTS idx_acad_pay_student ON academy_payments(student_id);
CREATE INDEX IF NOT EXISTS idx_acad_pay_date ON academy_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_acad_att_batch_date ON academy_attendance(batch_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_acad_att_student ON academy_attendance(student_id);
CREATE INDEX IF NOT EXISTS idx_acad_enr_is_reg ON academy_enrollments(is_registration);
CREATE INDEX IF NOT EXISTS idx_acad_enr_comp_status ON academy_enrollments(completion_status);

-- ── 7. ROW LEVEL SECURITY (RLS) ────────────────────────────────────────
ALTER TABLE academy_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access academy_payments" ON academy_payments;
CREATE POLICY "Admin full access academy_payments" ON academy_payments FOR ALL USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin','admin','hr_manager'))
);

DROP POLICY IF EXISTS "Admin full access academy_attendance" ON academy_attendance;
CREATE POLICY "Admin full access academy_attendance" ON academy_attendance FOR ALL USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('super_admin','admin','hr_manager'))
);

