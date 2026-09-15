-- ═══════════════════════════════════════════════════════════════════════
-- PROLX ACADEMY INSTRUCTORS & CATEGORY MAPPING UPGRADE
-- Migration: 20260915_academy_instructors.sql
-- Idempotent script: Safe to run multiple times
-- ═══════════════════════════════════════════════════════════════════════

-- ── 1. ACADEMY INSTRUCTORS TABLE ─────────────────────────────────────────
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

-- Ensure columns exist if table was partially created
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

-- Add instructor reference to courses and batches
ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES academy_instructors(id) ON DELETE SET NULL;
ALTER TABLE academy_batches ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES academy_instructors(id) ON DELETE SET NULL;

-- Enable RLS
ALTER TABLE academy_instructors ENABLE ROW LEVEL SECURITY;

-- Public can read active instructors
DROP POLICY IF EXISTS "Public can read active instructors" ON academy_instructors;
CREATE POLICY "Public can read active instructors" ON academy_instructors
  FOR SELECT USING (is_active = true);

-- Admin full access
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

-- ── 2. MAP EXISTING COURSES TO CATEGORIES ────────────────────────────────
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

-- Link existing course instructor if matches
UPDATE academy_courses
SET instructor_id = (SELECT id FROM academy_instructors WHERE full_name ILIKE '%Eman Choudhary%' LIMIT 1)
WHERE instructor_id IS NULL AND instructor_name ILIKE '%Eman%';

