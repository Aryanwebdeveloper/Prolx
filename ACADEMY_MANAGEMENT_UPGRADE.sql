-- ═══════════════════════════════════════════════════════════════════════
-- PROLX ACADEMY MANAGEMENT SYSTEM UPGRADE
-- File: ACADEMY_MANAGEMENT_UPGRADE.sql
-- Run this in your Supabase SQL Editor
-- Safe to run multiple times (Idempotent SQL)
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
-- ── 8. ACADEMY INSTRUCTORS TABLE ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS academy_instructors (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name         TEXT NOT NULL,
  title             TEXT NOT NULL,
  bio               TEXT,
  avatar_url        TEXT,
  email             TEXT,
  phone             TEXT,
  specialization    TEXT,
  experience_years  INT DEFAULT 3,
  rating            NUMERIC(3,2) DEFAULT 4.90,
  students_count    INT DEFAULT 0,
  courses_count     INT DEFAULT 0,
  linkedin_url      TEXT,
  portfolio_url     TEXT,
  is_active         BOOLEAN DEFAULT true,
  sort_order        INT DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS specialization TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS experience_years INT DEFAULT 3;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS rating NUMERIC(3,2) DEFAULT 4.90;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS students_count INT DEFAULT 0;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS courses_count INT DEFAULT 0;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS linkedin_url TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS portfolio_url TEXT;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS sort_order INT DEFAULT 0;
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE academy_instructors ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES academy_instructors(id) ON DELETE SET NULL;
ALTER TABLE academy_batches ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES academy_instructors(id) ON DELETE SET NULL;

ALTER TABLE academy_instructors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active instructors" ON academy_instructors;
CREATE POLICY "Public can read active instructors" ON academy_instructors
  FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS "Admin full access instructors" ON academy_instructors;
CREATE POLICY "Admin full access instructors" ON academy_instructors
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin','super_admin'))
  );

-- Seed default instructors if table is empty
INSERT INTO academy_instructors (full_name, title, bio, specialization, experience_years, rating, sort_order)
SELECT 'Eman Choudhary', 'Senior UI/UX & Graphic Design Trainer', 'Industry designer specializing in design systems, Figma, branding, and human-centered user experiences.', 'UI/UX Design & Branding', 5, 4.90, 1
WHERE NOT EXISTS (SELECT 1 FROM academy_instructors WHERE full_name = 'Eman Choudhary');

INSERT INTO academy_instructors (full_name, title, bio, specialization, experience_years, rating, sort_order)
SELECT 'Aryan M Yaseen', 'Principal Architect & Full Stack Lead', 'Full-stack software engineer and tech educator specializing in scalable cloud applications, React, Next.js, and backend engineering.', 'Full Stack Engineering', 6, 4.95, 2
WHERE NOT EXISTS (SELECT 1 FROM academy_instructors WHERE full_name = 'Aryan M Yaseen');

INSERT INTO academy_instructors (full_name, title, bio, specialization, experience_years, rating, sort_order)
SELECT 'Hamza Ali', 'Mobile App Development Specialist', 'Cross-platform mobile developer specializing in Flutter, React Native, and native Android architectures.', 'Mobile App Development', 4, 4.85, 3
WHERE NOT EXISTS (SELECT 1 FROM academy_instructors WHERE full_name = 'Hamza Ali');

INSERT INTO academy_instructors (full_name, title, bio, specialization, experience_years, rating, sort_order)
SELECT 'Ayesha Noor', 'Digital Growth & Performance Marketer', 'Certified digital strategist with expertise in Meta Ads, Google PPC, SEO optimization, and growth funnels.', 'Digital Marketing & SEO', 4, 4.88, 4
WHERE NOT EXISTS (SELECT 1 FROM academy_instructors WHERE full_name = 'Ayesha Noor');

-- ── 9. MAP EXISTING COURSES TO CATEGORIES ────────────────────────────────
UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'full-stack-development' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%Full Stack%' OR title ILIKE '%Web Development%');

UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'mobile-app-development' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%Mobile%');

UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'graphic-design' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%Graphic Design%');

UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'ui-ux-design' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%UI/UX%' OR title ILIKE '%UI%');

UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'data-science-ai' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%AI%' OR title ILIKE '%Machine Learning%' OR title ILIKE '%Data%');

UPDATE academy_courses 
SET category_id = (SELECT id FROM academy_categories WHERE slug = 'freelancing-business' LIMIT 1)
WHERE category_id IS NULL AND (title ILIKE '%Commerce%' OR title ILIKE '%Freelancing%');

UPDATE academy_courses
SET instructor_id = (SELECT id FROM academy_instructors WHERE full_name ILIKE '%Eman Choudhary%' LIMIT 1)
WHERE instructor_id IS NULL AND instructor_name ILIKE '%Eman%';
