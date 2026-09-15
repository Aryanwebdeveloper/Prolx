export type StudentStatus = 'active' | 'completed' | 'on_hold' | 'withdrawn' | 'dropped';

export type PaymentStatus = 'paid' | 'partial' | 'pending' | 'overdue' | 'refunded';

export type PaymentType = 'registration_fee' | 'advance' | 'installment' | 'full_payment';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'online' | 'other';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export type DemoBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'attended'
  | 'not_attended'
  | 'converted'
  | 'completed'
  | 'cancelled'
  | 'rescheduled';

export interface AcademyStudent {
  id: string;
  user_id?: string | null;
  student_code: string;
  full_name: string;
  email: string;
  phone?: string | null;
  whatsapp?: string | null;
  avatar_url?: string | null;
  city?: string | null;
  education?: string | null;
  current_profession?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  enrollment_id?: string | null;
  enrollment_date?: string | null;
  course_start_date?: string | null;
  completion_date?: string | null;
  status: StudentStatus;
  attendance_pct: number;
  result_score: number;
  instructor_name?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  course?: { id: string; title: string; slug: string; duration_weeks?: number; min_attendance_pct?: number; min_result_score?: number } | null;
  batch?: { id: string; name: string; batch_code: string; mode?: string; start_date?: string; end_date?: string } | null;
  enrollment?: AcademyEnrollment | null;
}

export interface AcademyPayment {
  id: string;
  enrollment_id: string;
  student_id?: string | null;
  payment_number: string;
  amount: number;
  payment_type: PaymentType | string;
  payment_method: PaymentMethod | string;
  transaction_ref?: string | null;
  payment_date: string;
  status: 'completed' | 'pending' | 'cancelled';
  notes?: string | null;
  received_by?: string | null;
  created_at?: string;
  student?: { id: string; full_name: string; student_code: string } | null;
  enrollment?: { id: string; enrollment_id: string; full_name: string; course?: { title: string } } | null;
}

export interface AcademyAttendance {
  id: string;
  course_id: string;
  batch_id: string;
  student_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  notes?: string | null;
  marked_by?: string | null;
  created_at?: string;
  student?: { id: string; full_name: string; student_code: string; email: string } | null;
}

export interface AcademyDemoBooking {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  course_interest?: string | null;
  course_id?: string | null;
  preferred_date?: string | null;
  preferred_time?: string | null;
  mode: 'online' | 'physical' | string;
  questions?: string | null;
  status: DemoBookingStatus;
  admin_notes?: string | null;
  meeting_link?: string | null;
  converted_enrollment_id?: string | null;
  attended_at?: string | null;
  created_at?: string;
  course?: { id: string; title: string } | null;
}

export interface AcademyEnrollment {
  id: string;
  enrollment_id: string;
  student_id?: string | null;
  batch_id?: string | null;
  course_id?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  whatsapp?: string | null;
  city?: string | null;
  education?: string | null;
  current_profession?: string | null;
  learning_mode: string;
  fee: number;
  discount: number;
  final_fee: number;
  amount_paid: number;
  remaining_amount: number;
  registration_fee: number;
  payment_method: string;
  payment_status: PaymentStatus | string;
  referral_code?: string | null;
  notes?: string | null;
  status: 'pending' | 'confirmed' | 'active' | 'completed' | 'withdrawn' | 'cancelled';
  is_registration: boolean;
  registration_status: 'approved' | 'rejected' | 'pending';
  completion_status: 'in_progress' | 'completed' | 'dropped';
  completion_date?: string | null;
  created_at?: string;
  updated_at?: string;
  batch?: { id: string; name: string; batch_code: string; total_seats?: number; enrolled_seats?: number } | null;
  course?: { id: string; title: string; slug: string; original_price?: number; discounted_price?: number } | null;
}
export interface AcademyCategory {
  id: string;
  name: string;
  slug: string;
  icon?: string | null;
  description?: string | null;
  color?: string | null;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  courses_count?: number;
}

export interface AcademyInstructor {
  id: string;
  full_name: string;
  title: string;
  bio?: string | null;
  avatar_url?: string | null;
  email?: string | null;
  phone?: string | null;
  specialization?: string | null;
  experience_years?: number;
  rating?: number;
  students_count?: number;
  courses_count?: number;
  linkedin_url?: string | null;
  portfolio_url?: string | null;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface AcademyCourse {
  id: string;
  category_id?: string | null;
  instructor_id?: string | null;
  title: string;
  slug: string;
  short_description?: string | null;
  description?: string | null;
  thumbnail_url?: string | null;
  banner_url?: string | null;
  instructor_name?: string | null;
  instructor_bio?: string | null;
  instructor_avatar?: string | null;
  level?: 'beginner' | 'intermediate' | 'advanced' | string;
  language?: string;
  duration_weeks?: number | null;
  hours_per_week?: number | null;
  total_hours?: number | null;
  original_price: number;
  discounted_price?: number | null;
  mode?: 'online' | 'physical' | 'hybrid' | string;
  start_date?: string | null;
  available_seats?: number;
  total_seats?: number;
  syllabus?: string[] | null;
  requirements?: string[] | null;
  skills_covered?: string[] | null;
  learning_objectives?: string[] | null;
  career_opportunities?: string[] | null;
  min_attendance_pct: number;
  min_result_score: number;
  require_manual_approval?: boolean;
  certificate_title?: string | null;
  student_count?: number;
  rating?: number;
  review_count?: number;
  is_featured?: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  category?: AcademyCategory | { id: string; name: string; slug: string; color?: string } | null;
  enrolled_count?: number;
  batches_count?: number;
}


export interface AcademyBatch {
  id: string;
  course_id: string;
  name: string;
  batch_code: string;
  start_date?: string | null;
  end_date?: string | null;
  class_days?: string[] | null;
  class_time?: string | null;
  instructor_name?: string | null;
  instructor_id?: string | null;
  total_seats: number;
  enrolled_seats: number;
  available_seats: number;
  mode: 'online' | 'physical' | 'hybrid' | 'self_paced' | string;
  campus_location?: string | null;
  location?: string | null;
  meeting_link?: string | null;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  notes?: string | null;
  created_at?: string;
  course?: { id: string; title: string; slug: string; thumbnail_url?: string; level?: string } | null;
  students_count?: number;
}

export type CertificateStatus =
  | 'draft'
  | 'eligible'
  | 'generated'
  | 'issued'
  | 'downloaded'
  | 'verified'
  | 'revoked'
  | 'cancelled';

export type AcademicCertificateType =
  | 'course_completion'
  | 'training_completion'
  | 'internship_completion'
  | 'participation'
  | 'achievement'
  | 'appreciation'
  | 'excellence'
  | 'opa'
  | 'workshop';

export interface AcademyCertificate {
  id: string;
  certificate_id: string;
  student_id?: string | null;
  user_id?: string | null;
  enrollment_id?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  template_id?: string | null;
  recipient_name: string;
  recipient_email?: string | null;
  course_title: string;
  course_duration?: string | null;
  start_date?: string | null;
  completion_date?: string | null;
  issue_date: string;
  valid_until?: string | null;
  certificate_type: AcademicCertificateType | string;
  status: CertificateStatus;
  is_published: boolean;
  is_uploaded: boolean;
  file_url?: string | null;
  qr_code_url?: string | null;
  revoked_at?: string | null;
  revoked_reason?: string | null;
  created_by?: string | null;
  metadata?: Record<string, any> | null;
  created_at?: string;
  updated_at?: string;
  student?: AcademyStudent | null;
  course?: { id: string; title: string } | null;
  batch?: { id: string; name: string } | null;
  template?: AcademyCertificateTemplate | null;
  profiles?: { full_name: string; email: string; avatar_url?: string } | null;
}

export interface AcademyCertificateTemplate {
  id: string;
  name: string;
  description?: string | null;
  template_type: string;
  is_default: boolean;
  is_active: boolean;
  bg_image_url: string;
  logo_url?: string | null;
  signature_url?: string | null;
  seal_url?: string | null;
  primary_color: string;
  secondary_color: string;
  title_text: string;
  subtitle_text: string;
  body_template: string;
  config: {
    namePos: { x: number; y: number; fontSize: number; color: string };
    idPos: { x: number; y: number; fontSize: number; color: string };
    datePos: { x: number; y: number; fontSize: number; color: string };
    qrPos: { x: number; y: number; size: number };
  };
  created_at?: string;
  updated_at?: string;
}

export interface AcademyCertificateSettings {
  id: string;
  id_prefix: string;
  year_format: string;
  sequence_counter: number;
  default_template_id?: string | null;
  verification_base_url: string;
  issuing_authority: string;
  signatory_name: string;
  signatory_title: string;
  min_passing_attendance?: number;
  min_passing_score?: number;
  updated_at?: string;
}

export interface AcademyCertificateLog {
  id: string;
  certificate_id: string;
  action: 'CREATED' | 'GENERATED' | 'ISSUED' | 'DOWNLOADED' | 'VERIFIED' | 'REVOKED' | 'EDITED';
  performed_by?: string | null;
  performed_by_name?: string | null;
  ip_address?: string | null;
  details?: Record<string, any> | null;
  created_at: string;
}

export interface StudentEligibilityResult {
  isEligible: boolean;
  student: AcademyStudent;
  courseTitle: string;
  reasons: string[];
  requirements: {
    attendancePct: number;
    minAttendancePct: number;
    resultScore: number;
    minResultScore: number;
    isCourseCompleted: boolean;
    isFeeCleared: boolean;
    totalFee: number;
    amountPaid: number;
    remainingFee: number;
    manualApprovalRequired: boolean;
    isApprovedManually: boolean;
  };
}

export interface StudentFullProfile {
  student: AcademyStudent;
  enrollments: AcademyEnrollment[];
  payments: AcademyPayment[];
  attendance: AcademyAttendance[];
  attendanceSummary: {
    totalClasses: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    percentage: number;
  };
  certificates: AcademyCertificate[];
  demoBookings: AcademyDemoBooking[];
}
