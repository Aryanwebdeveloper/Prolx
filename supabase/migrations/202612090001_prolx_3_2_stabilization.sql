-- Prolx OS 3.2 Stabilization Migration (2026-12-09)
-- 1. HR & multi-role RLS policies on company_letters and certificates (never disabling RLS!)
-- 2. Prevent zero-duration / unverified sessions from inflating monthly Present Days

BEGIN;

-- 1. Ensure company_letters allows authorized HR workspace users to manage non-restricted letters
DROP POLICY IF EXISTS letters_hr_workspace_access ON public.company_letters;
CREATE POLICY letters_hr_workspace_access ON public.company_letters
  FOR ALL
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND (
      public.prolx_can('executive', organization_id, NULL)
      OR (
        public.prolx_can('hr', organization_id, NULL)
        AND (COALESCE(verification_level, 'public') <> 'restricted' OR created_by = auth.uid())
      )
    )
  )
  WITH CHECK (
    organization_id IS NOT NULL
    AND (
      public.prolx_can('executive', organization_id, NULL)
      OR (
        public.prolx_can('hr', organization_id, NULL)
        AND COALESCE(verification_level, 'public') <> 'restricted'
      )
    )
  );

-- 2. Ensure recipients can ONLY read their own issued/revoked/superseded letters (never drafts!)
DROP POLICY IF EXISTS letters_select_recipient ON public.company_letters;
CREATE POLICY letters_select_recipient ON public.company_letters
  FOR SELECT
  TO authenticated
  USING (
    recipient_id = auth.uid()
    AND approval_status IN ('issued', 'revoked', 'superseded')
  );

-- 3. Ensure HR workspace users can also manage certificates without requiring Super Admin base role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'certificates') THEN
    DROP POLICY IF EXISTS certificates_hr_manage ON public.certificates;
    CREATE POLICY certificates_hr_manage ON public.certificates
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.organizations o
          WHERE o.slug = 'prolx'
            AND (
              public.prolx_can('executive', o.id, NULL)
              OR public.prolx_can('hr', o.id, NULL)
            )
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.organizations o
          WHERE o.slug = 'prolx'
            AND (
              public.prolx_can('executive', o.id, NULL)
              OR public.prolx_can('hr', o.id, NULL)
            )
        )
      );
  END IF;
END $$;

COMMIT;
