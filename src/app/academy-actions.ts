"use server";

import { createClient } from "../../supabase/server";
import { createAdminClient } from "../../supabase/admin";
import { getCertVerificationUrl } from "@/lib/certificates";
import { revalidatePath } from "next/cache";
import type {
  AcademyStudent,
  AcademyCourse,
  AcademyBatch,
  AcademyEnrollment,
  AcademyPayment,
  AcademyAttendance,
  AcademyDemoBooking,
  AcademyCertificate,
  StudentEligibilityResult,
  StudentFullProfile,
  AcademyCategory,
  AcademyInstructor,
} from "@/types/academy";

// ── Helpers ─────────────────────────────────────────────────────────────
function generateEnrollmentId(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `PLX-ENR-${year}-${rand}`;
}

function generateStudentId(): string {
  const rand = Math.floor(Math.random() * 90000) + 10000;
  return `PLX-STU-${rand}`;
}

function generatePaymentNumber(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(Math.random() * 90000) + 10000;
  return `PAY-${year}-${rand}`;
}

const isUuidString = (str: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

// ═══════════════════════════════════════════════════════════════════════
// 1. PUBLIC ACADEMY ACTIONS
// ═══════════════════════════════════════════════════════════════════════

export async function getAcademyStats() {
  try {
    const supabase = await createClient();
    const [coursesRes, enrollmentsRes, eventsRes, certsRes] = await Promise.all([
      supabase.from("academy_courses").select("id", { count: "exact" }).eq("is_active", true),
      supabase.from("academy_enrollments").select("id", { count: "exact" }),
      supabase.from("academy_events").select("id", { count: "exact" }).eq("is_active", true),
      supabase.from("academy_certificates").select("id", { count: "exact" }).eq("is_published", true),
    ]);
    return {
      courses: coursesRes.count ?? 12,
      students: enrollmentsRes.count ?? 250,
      events: eventsRes.count ?? 18,
      certificates: certsRes.count ?? 120,
    };
  } catch {
    return { courses: 12, students: 250, events: 18, certificates: 120 };
  }
}

// ── Default Instructors Fallback ─────────────────────────────────────────
const DEFAULT_INSTRUCTORS: AcademyInstructor[] = [
  {
    id: "e501b87a-36ad-4521-8255-7d52a2559a11",
    full_name: "Eman Choudhary",
    title: "Senior UI/UX & Graphic Design Trainer",
    bio: "Industry designer specializing in design systems, Figma, branding, and human-centered user experiences with 50+ graduated students.",
    avatar_url: null,
    email: "eman@prolx.org",
    phone: null,
    specialization: "UI/UX Design & Branding",
    experience_years: 5,
    rating: 4.90,
    students_count: 50,
    courses_count: 2,
    linkedin_url: "https://linkedin.com",
    portfolio_url: null,
    is_active: true,
    sort_order: 1,
  },
  {
    id: "a102c98b-47be-4632-9366-8e63b3660b22",
    full_name: "Aryan M Yaseen",
    title: "Principal Architect & Full Stack Lead",
    bio: "Full-stack software engineer and tech educator specializing in scalable cloud applications, React, Next.js, and backend engineering architectures.",
    avatar_url: null,
    email: "aryan@prolx.org",
    phone: null,
    specialization: "Full Stack Engineering",
    experience_years: 6,
    rating: 4.95,
    students_count: 120,
    courses_count: 2,
    linkedin_url: "https://linkedin.com",
    portfolio_url: null,
    is_active: true,
    sort_order: 2,
  },
  {
    id: "b203d09c-58cf-4743-a477-9f74c4771c33",
    full_name: "Hamza Ali",
    title: "Mobile App Development Specialist",
    bio: "Cross-platform mobile developer specializing in Flutter, React Native, and high-performance native Android architectures.",
    avatar_url: null,
    email: "hamza@prolx.org",
    phone: null,
    specialization: "Mobile App Development",
    experience_years: 4,
    rating: 4.85,
    students_count: 45,
    courses_count: 1,
    linkedin_url: "https://linkedin.com",
    portfolio_url: null,
    is_active: true,
    sort_order: 3,
  },
  {
    id: "c304e10d-69d0-4854-b588-a085d5882d44",
    full_name: "Ayesha Noor",
    title: "Digital Growth & Performance Marketer",
    bio: "Certified digital strategist with expertise in Meta Ads, Google PPC, SEO optimization, and data-driven marketing funnels.",
    avatar_url: null,
    email: "ayesha@prolx.org",
    phone: null,
    specialization: "Digital Marketing & SEO",
    experience_years: 4,
    rating: 4.88,
    students_count: 65,
    courses_count: 1,
    linkedin_url: "https://linkedin.com",
    portfolio_url: null,
    is_active: true,
    sort_order: 4,
  },
];

export async function getAcademyCategories() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order");
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getAdminCategoriesDetailed(): Promise<AcademyCategory[]> {
  try {
    const supabase = createAdminClient();
    const [catsRes, coursesRes] = await Promise.all([
      supabase.from("academy_categories").select("*").order("sort_order", { ascending: true }),
      supabase.from("academy_courses").select("id, category_id, is_active"),
    ]);

    const categories = (catsRes.data || []) as AcademyCategory[];
    const courses = coursesRes.data || [];

    const countMap: Record<string, number> = {};
    courses.forEach((c: any) => {
      if (c.category_id) {
        countMap[c.category_id] = (countMap[c.category_id] || 0) + 1;
      }
    });

    return categories.map(cat => ({
      ...cat,
      courses_count: countMap[cat.id] || 0,
    }));
  } catch (err) {
    console.error("getAdminCategoriesDetailed error:", err);
    return [];
  }
}

export async function getAdminCategories(): Promise<AcademyCategory[]> {
  return getAdminCategoriesDetailed();
}

export async function upsertCategory(category: Partial<AcademyCategory>) {
  try {
    const supabase = createAdminClient();
    const payload: any = {
      ...category,
      sort_order: Number(category.sort_order ?? 0),
    };

    if (!payload.slug && payload.name) {
      payload.slug = payload.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
    }

    const { data, error } = await supabase
      .from("academy_categories")
      .upsert(payload)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    revalidatePath("/academy/courses");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function toggleCategoryActive(id: string, is_active: boolean) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("academy_categories")
      .update({ is_active })
      .eq("id", id);

    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    revalidatePath("/academy/courses");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteCategory(id: string) {
  try {
    const supabase = createAdminClient();

    // Guard: Check if any course is assigned to this category
    const { count } = await supabase
      .from("academy_courses")
      .select("id", { count: "exact", head: true })
      .eq("category_id", id);

    if (count && count > 0) {
      return {
        success: false,
        error: `Cannot delete this category because ${count} course(s) are assigned to it. Please reassign the courses first or deactivate this category instead using the Active switch.`,
      };
    }

    const { error } = await supabase.from("academy_categories").delete().eq("id", id);
    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    revalidatePath("/academy/courses");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ── Instructor Actions ───────────────────────────────────────────────────
export async function getAdminInstructors(): Promise<AcademyInstructor[]> {
  try {
    const supabase = createAdminClient();
    const { data: dbInstructors, error } = await supabase
      .from("academy_instructors")
      .select("*")
      .order("sort_order", { ascending: true });

    const [coursesRes, enrollmentsRes] = await Promise.all([
      supabase.from("academy_courses").select("id, instructor_id, instructor_name"),
      supabase.from("academy_enrollments").select("id, course_id, status"),
    ]);

    const courses = coursesRes.data || [];
    const enrollments = (enrollmentsRes.data || []).filter((e: any) => e.status !== "cancelled");

    const courseMap: Record<string, number> = {};
    const studentMap: Record<string, number> = {};

    const baseList: AcademyInstructor[] =
      (!error && dbInstructors && dbInstructors.length > 0)
        ? dbInstructors
        : DEFAULT_INSTRUCTORS;

    baseList.forEach(inst => {
      const linkedCourses = courses.filter(
        (c: any) =>
          (inst.id && c.instructor_id === inst.id) ||
          (c.instructor_name && c.instructor_name.toLowerCase().includes(inst.full_name.toLowerCase()))
      );
      courseMap[inst.id] = linkedCourses.length;

      const courseIds = new Set(linkedCourses.map((c: any) => c.id));
      const studentCount = enrollments.filter((e: any) => courseIds.has(e.course_id)).length;
      studentMap[inst.id] = Math.max(Number(inst.students_count || 0), studentCount);
    });

    return baseList.map(inst => ({
      ...inst,
      courses_count: courseMap[inst.id] ?? inst.courses_count ?? 0,
      students_count: studentMap[inst.id] ?? inst.students_count ?? 0,
    }));
  } catch (err) {
    console.error("getAdminInstructors error:", err);
    return DEFAULT_INSTRUCTORS;
  }
}

export async function getPublicInstructors(): Promise<AcademyInstructor[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_instructors")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return DEFAULT_INSTRUCTORS.filter(i => i.is_active);
    }
    return data;
  } catch {
    return DEFAULT_INSTRUCTORS.filter(i => i.is_active);
  }
}

export async function upsertInstructor(instructor: Partial<AcademyInstructor>) {
  try {
    const supabase = createAdminClient();
    const payload: any = {
      ...instructor,
      experience_years: Number(instructor.experience_years ?? 3),
      rating: Number(instructor.rating ?? 4.9),
      sort_order: Number(instructor.sort_order ?? 0),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("academy_instructors")
      .upsert(payload)
      .select()
      .single();

    if (error) {
      if (error.message.includes("does not exist") || error.code === "42P01") {
        return {
          success: false,
          error: "Table academy_instructors does not exist in Supabase. Please run migration 20260915_academy_instructors.sql in your Supabase SQL Editor.",
        };
      }
      return { success: false, error: error.message };
    }

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function toggleInstructorActive(id: string, is_active: boolean) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("academy_instructors")
      .update({ is_active, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteInstructor(id: string) {
  try {
    const supabase = createAdminClient();

    // Guard: Check if courses reference this instructor
    const { count } = await supabase
      .from("academy_courses")
      .select("id", { count: "exact", head: true })
      .eq("instructor_id", id);

    if (count && count > 0) {
      return {
        success: false,
        error: `Cannot delete this instructor because ${count} course(s) are assigned to them. Please reassign the courses first or toggle their Active status off.`,
      };
    }

    const { error } = await supabase.from("academy_instructors").delete().eq("id", id);
    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}


export async function getAcademyCourses(opts?: {
  category?: string;
  level?: string;
  mode?: string;
  search?: string;
  featured?: boolean;
  limit?: number;
}) {
  try {
    const supabase = await createClient();
    let query = supabase
      .from("academy_courses")
      .select(`*, category:academy_categories(name, slug, color)`)
      .eq("is_active", true);

    if (opts?.category) query = query.eq("academy_categories.slug", opts.category);
    if (opts?.level) query = query.eq("level", opts.level);
    if (opts?.featured) query = query.eq("is_featured", true);
    if (opts?.search) query = query.ilike("title", `%${opts.search}%`);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query.order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getCourseBySlug(slug: string) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_courses")
      .select(`
        *,
        category:academy_categories(name, slug, color, icon),
        curriculum:academy_curriculum(id, week_number, title, topics, sort_order),
        batches:academy_batches(id, name, batch_code, start_date, end_date, class_days, class_time, instructor_name, total_seats, enrolled_seats, mode, campus_location, status),
        reviews:academy_reviews(id, student_name, rating, review, employment_status, company_joined, salary_package, is_approved)
      `)
      .eq("slug", slug)
      .eq("is_active", true)
      .single();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

export async function getUpcomingBatches() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_batches")
      .select(`*, course:academy_courses(title, slug, thumbnail_url, level)`)
      .in("status", ["upcoming", "ongoing"])
      .order("start_date", { ascending: true });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getAcademyEvents() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_events")
      .select("*")
      .eq("is_active", true)
      .order("event_date", { ascending: true });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getInternships() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("academy_internships")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

// ── Public: Create Enrollment / Registration ──────────────────────────────
export async function createEnrollment(formData: FormData) {
  try {
    const supabase = createAdminClient();
    const enrollment_id = generateEnrollmentId();
    const student_id = generateStudentId();

    const courseSlug = formData.get("course_slug") as string;
    const courseTitle = formData.get("course") as string;
    let courseId = null;
    let coursePrice = 0;

    if (courseSlug || courseTitle) {
      const { data: course } = await supabase
        .from("academy_courses")
        .select("id, original_price, discounted_price")
        .or(`slug.eq.${courseSlug || ""},title.ilike.%${courseTitle || ""}%`)
        .maybeSingle();

      if (course) {
        courseId = course.id;
        coursePrice = Number(course.discounted_price || course.original_price || 0);
      }
    }

    const batchCode = formData.get("batch_code") as string;
    let batchId = null;
    if (batchCode) {
      const { data: batch } = await supabase
        .from("academy_batches")
        .select("id, enrolled_seats")
        .eq("batch_code", batchCode)
        .maybeSingle();
      if (batch) {
        batchId = batch.id;
      }
    }

    const payload: any = {
      enrollment_id,
      student_id,
      course_id: courseId,
      batch_id: batchId,
      full_name: formData.get("full_name") as string,
      email: formData.get("email") as string,
      phone: (formData.get("phone") as string) || null,
      whatsapp: (formData.get("whatsapp") as string) || null,
      city: (formData.get("city") as string) || null,
      education: (formData.get("education") as string) || null,
      current_profession: (formData.get("current_profession") as string) || null,
      learning_mode: (formData.get("learning_mode") as string) || "Online Live Classes",
      payment_method: (formData.get("payment_method") as string) || "cash",
      payment_status: "pending",
      amount_paid: 0,
      referral_code: (formData.get("referral_code") as string) || null,
      notes: (formData.get("notes") as string) || null,
      status: "pending",
    };

    // Attempt insert with modern columns; fallback if extra columns not yet applied
    let insertResult: any = null;
    try {
      const fullPayload = {
        ...payload,
        fee: coursePrice,
        discount: 0,
        final_fee: coursePrice,
        remaining_amount: coursePrice,
        is_registration: true,
        registration_status: "pending",
        completion_status: "in_progress",
      };
      insertResult = await supabase.from("academy_enrollments").insert(fullPayload).select().single();
    } catch {
      insertResult = await supabase.from("academy_enrollments").insert(payload).select().single();
    }

    if (insertResult.error) {
      // Fallback without new columns
      insertResult = await supabase.from("academy_enrollments").insert(payload).select().single();
    }

    if (insertResult.error) {
      return { success: false, error: insertResult.error.message };
    }

    const insertedData = insertResult.data;

    // Synchronize into academy_students
    try {
      await supabase.from("academy_students").insert({
        student_code: student_id,
        full_name: payload.full_name,
        email: payload.email,
        phone: payload.phone,
        whatsapp: payload.whatsapp,
        city: payload.city,
        education: payload.education,
        current_profession: payload.current_profession,
        course_id: courseId,
        batch_id: batchId,
        enrollment_id: insertedData?.id,
        status: "active",
        attendance_pct: 0,
        result_score: 0,
      });
    } catch {}

    // Increment batch seat count if batchId was provided
    if (batchId) {
      try {
        const { data: b } = await supabase.from("academy_batches").select("enrolled_seats, total_seats").eq("id", batchId).single();
        if (b) {
          const nextEnrolled = (b.enrolled_seats || 0) + 1;
          await supabase.from("academy_batches").update({
            enrolled_seats: nextEnrolled,
            available_seats: Math.max(0, (b.total_seats || 30) - nextEnrolled),
          }).eq("id", batchId);
        }
      } catch {}
    }

    revalidatePath("/academy");
    revalidatePath("/dashboard");
    return {
      success: true,
      enrollment_id,
      student_id,
      data: insertedData,
    };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ── Public: Book Demo Class ───────────────────────────────────────────────
export async function bookDemoClass(formData: FormData) {
  try {
    const supabase = createAdminClient();
    const courseInterest = formData.get("course_interest") as string;
    let courseId = null;

    if (courseInterest) {
      const { data: course } = await supabase
        .from("academy_courses")
        .select("id")
        .ilike("title", `%${courseInterest}%`)
        .maybeSingle();
      if (course) courseId = course.id;
    }

    const payload: any = {
      full_name: formData.get("full_name") as string,
      phone: formData.get("phone") as string,
      email: formData.get("email") as string,
      course_interest: courseInterest,
      preferred_date: (formData.get("preferred_date") as string) || null,
      preferred_time: (formData.get("preferred_time") as string) || null,
      mode: (formData.get("mode") as string) || "online",
      questions: (formData.get("questions") as string) || null,
      status: "pending",
    };

    try {
      if (courseId) payload.course_id = courseId;
    } catch {}

    const { data, error } = await supabase.from("academy_demo_bookings").insert(payload).select().single();
    if (error) return { success: false, error: error.message };

    revalidatePath("/dashboard");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ── Public: Verify Certificate ───────────────────────────────────────────
export async function verifyCertificate(certificateId: string) {
  try {
    const supabase = createAdminClient();
    const cleanId = (certificateId || "").trim().toUpperCase();

    if (!cleanId) return { found: false };

    let acadQuery = supabase
      .from("academy_certificates")
      .select(`
        *,
        student:academy_students(full_name, email, avatar_url),
        course:academy_courses(title, slug, duration_weeks),
        batch:academy_batches(name, batch_code)
      `);

    if (isUuidString(cleanId)) {
      acadQuery = acadQuery.or(`certificate_id.eq.${cleanId},id.eq.${cleanId}`);
    } else {
      acadQuery = acadQuery.eq("certificate_id", cleanId);
    }

    const { data: cert } = await acadQuery.maybeSingle();

    if (cert) {
      try {
        await supabase.from("academy_certificate_logs").insert({
          certificate_id: cert.certificate_id || cleanId,
          action: "VERIFIED",
          details: { verified_at: new Date().toISOString() },
        });
      } catch {}

      const resolvedName = cert.recipient_name || cert.student_name || cert.student?.full_name || "Academy Student";
      const resolvedCourse = cert.course_title || cert.course?.title || "Certificate of Completion";

      return {
        found: true,
        certificate: {
          ...cert,
          id: cert.certificate_id || cleanId,
          certificate_id: cert.certificate_id || cleanId,
          recipient_name: resolvedName,
          student_name: resolvedName,
          course_title: resolvedCourse,
          title: resolvedCourse,
          issue_date: cert.issue_date || (cert.created_at ? cert.created_at.split("T")[0] : new Date().toISOString().split("T")[0]),
          completion_date: cert.completion_date || cert.issue_date || cert.created_at?.split("T")[0],
          status: cert.status || "issued",
          certificate_type: cert.certificate_type || "course_completion",
          qr_code_url: cert.qr_code_url || getCertVerificationUrl(cert.certificate_id || cleanId),
        },
      };
    }

    // Fallback to legacy certificates table
    const { data: legacyCert } = await supabase
      .from("certificates")
      .select("*, profiles:profiles!certificates_user_id_fkey(full_name)")
      .or(`id.eq.${cleanId},certificate_id.eq.${cleanId}`)
      .maybeSingle();

    if (legacyCert) {
      const resolvedName = legacyCert.recipient_name || "Recipient Name";
      return {
        found: true,
        certificate: {
          id: legacyCert.id || cleanId,
          certificate_id: legacyCert.id || cleanId,
          recipient_name: resolvedName,
          student_name: resolvedName,
          course_title: legacyCert.title,
          title: legacyCert.title,
          issue_date: legacyCert.issue_date || new Date().toISOString().split("T")[0],
          completion_date: legacyCert.issue_date,
          status: legacyCert.status === "active" ? "issued" : legacyCert.status,
          certificate_type: legacyCert.certificate_type || "internship",
          revoked_at: legacyCert.revoked_at,
          revoked_reason: legacyCert.revoked_reason,
          is_uploaded: legacyCert.is_uploaded || false,
          file_url: legacyCert.file_url || null,
          qr_code_url: legacyCert.qr_code_url || getCertVerificationUrl(legacyCert.id || cleanId),
        },
      };
    }

    return { found: false };
  } catch (err) {
    console.error("verifyCertificate error:", err);
    return { found: false };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 2. ADMIN COURSES MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminCourses() {
  try {
    const supabase = createAdminClient();
    const { data: courses, error } = await supabase
      .from("academy_courses")
      .select(`*, category:academy_categories(id, name, slug, color, icon)`)
      .order("created_at", { ascending: false });

    if (error) return [];

    // Augment with real enrolled students count and batches count
    const [enrollmentsRes, batchesRes] = await Promise.all([
      supabase.from("academy_enrollments").select("course_id, status"),
      supabase.from("academy_batches").select("course_id, status"),
    ]);

    const enrolledMap: Record<string, number> = {};
    (enrollmentsRes.data || []).forEach((e: any) => {
      if (e.course_id && e.status !== "cancelled") {
        enrolledMap[e.course_id] = (enrolledMap[e.course_id] || 0) + 1;
      }
    });

    const batchMap: Record<string, number> = {};
    (batchesRes.data || []).forEach((b: any) => {
      if (b.course_id) {
        batchMap[b.course_id] = (batchMap[b.course_id] || 0) + 1;
      }
    });

    return (courses || []).map((crs: any) => ({
      ...crs,
      enrolled_count: enrolledMap[crs.id] || 0,
      batches_count: batchMap[crs.id] || 0,
      available_seats: crs.available_seats ?? crs.total_seats ?? 30,
    }));
  } catch {
    return [];
  }
}

export async function upsertCourse(course: any) {
  try {
    const supabase = createAdminClient();
    const payload: any = {
      ...course,
      category_id: course.category_id ? course.category_id : null,
      instructor_id: course.instructor_id ? course.instructor_id : null,
      updated_at: new Date().toISOString(),
    };

    if (!payload.slug && payload.title) {
      payload.slug = payload.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
    }

    // Auto-fill instructor_name if instructor_id is provided
    if (payload.instructor_id && !payload.instructor_name) {
      const { data: inst } = await supabase
        .from("academy_instructors")
        .select("full_name")
        .eq("id", payload.instructor_id)
        .maybeSingle();
      if (inst?.full_name) {
        payload.instructor_name = inst.full_name;
      } else {
        const fallback = DEFAULT_INSTRUCTORS.find(i => i.id === payload.instructor_id);
        if (fallback) payload.instructor_name = fallback.full_name;
      }
    }

    const { data, error } = await supabase
      .from("academy_courses")
      .upsert(payload)
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    revalidatePath("/academy/courses");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function toggleCourseActive(id: string, is_active: boolean) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("academy_courses")
      .update({ is_active, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteCourse(id: string) {
  try {
    const supabase = createAdminClient();
    
    // Safety guard: Reject deletion if course has existing batches or enrolled students
    const { count: batchCount } = await supabase
      .from("academy_batches")
      .select("id", { count: "exact", head: true })
      .eq("course_id", id);
    const { count: enrCount } = await supabase
      .from("academy_enrollments")
      .select("id", { count: "exact", head: true })
      .eq("course_id", id);

    if ((batchCount && batchCount > 0) || (enrCount && enrCount > 0)) {
      return {
        success: false,
        error: `Cannot delete this course because it has ${batchCount || 0} batch(es) and ${enrCount || 0} enrolled student(s). Deleting it would destroy historical student and certificate records. Please deactivate the course instead using the Active toggle switch.`,
      };
    }

    const { error } = await supabase.from("academy_courses").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 3. ADMIN BATCHES MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminBatches() {
  try {
    const supabase = createAdminClient();
    const { data: batches, error } = await supabase
      .from("academy_batches")
      .select(`*, course:academy_courses(title, slug, original_price, discounted_price)`)
      .order("start_date", { ascending: false });

    if (error) return [];

    // Query enrolled students per batch to ensure accurate seats
    const { data: enrs } = await supabase
      .from("academy_enrollments")
      .select("batch_id, status")
      .neq("status", "cancelled");

    const batchCountMap: Record<string, number> = {};
    (enrs || []).forEach((e: any) => {
      if (e.batch_id) {
        batchCountMap[e.batch_id] = (batchCountMap[e.batch_id] || 0) + 1;
      }
    });

    return (batches || []).map((b: any) => {
      const realEnrolled = batchCountMap[b.id] ?? b.enrolled_seats ?? 0;
      const total = b.total_seats || 30;
      const available = Math.max(0, total - realEnrolled);
      return {
        ...b,
        enrolled_seats: realEnrolled,
        available_seats: available,
        students_count: realEnrolled,
      };
    });
  } catch {
    return [];
  }
}

export async function upsertBatch(batch: any) {
  try {
    const supabase = createAdminClient();
    const total = batch.total_seats || 30;
    const enrolled = batch.enrolled_seats || 0;

    let class_days = batch.class_days;
    if (typeof class_days === "string") {
      class_days = class_days.split(",").map((s: string) => s.trim()).filter(Boolean);
    }

    const payload = {
      ...batch,
      class_days: Array.isArray(class_days) ? class_days : ["Mon", "Wed", "Fri"],
      available_seats: Math.max(0, total - enrolled),
      status: batch.status || "upcoming",
    };

    const { data, error } = await supabase
      .from("academy_batches")
      .upsert(payload)
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function updateBatchStatus(id: string, status: string) {
  try {
    const supabase = createAdminClient();
    const updates: any = { status };
    if (status === "completed") {
      updates.end_date = new Date().toISOString().split("T")[0];
    }
    const { error } = await supabase.from("academy_batches").update(updates).eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function completeBatch(id: string) {
  try {
    const supabase = createAdminClient();
    const today = new Date().toISOString().split("T")[0];
    const { error } = await supabase
      .from("academy_batches")
      .update({
        status: "completed",
        end_date: today,
      })
      .eq("id", id);

    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteBatch(id: string) {
  try {
    const supabase = createAdminClient();

    // Safety guard: Check if batch has enrolled students or attendance records
    const { count: enrCount } = await supabase
      .from("academy_enrollments")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", id);

    if (enrCount && enrCount > 0) {
      return {
        success: false,
        error: `Cannot delete this batch because it has ${enrCount} enrolled student(s). To preserve student history, payments, and certificates, please click "Complete Batch" instead of deleting it.`,
      };
    }

    const { error } = await supabase.from("academy_batches").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    revalidatePath("/academy");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 4. ADMIN NEW STUDENT REGISTRATIONS
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminRegistrations(opts?: { status?: string; search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_enrollments")
      .select(`
        *,
        batch:academy_batches(name, batch_code),
        course:academy_courses(title, slug, original_price, discounted_price)
      `)
      .order("created_at", { ascending: false });

    // Show either is_registration=true or status in ('pending','confirmed')
    if (opts?.status && opts.status !== "all") {
      query = query.eq("status", opts.status);
    }
    if (opts?.search) {
      query = query.or(`full_name.ilike.%${opts.search}%,email.ilike.%${opts.search}%,phone.ilike.%${opts.search}%,enrollment_id.ilike.%${opts.search}%`);
    }

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function updateRegistrationStatus(id: string, status: string, notes?: string) {
  try {
    const supabase = createAdminClient();
    const update: any = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (notes !== undefined) update.notes = notes;
    try {
      update.registration_status = status;
    } catch {}

    const { error } = await supabase.from("academy_enrollments").update(update).eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function convertRegistrationToEnrollment(params: {
  registrationId: string;
  courseId: string;
  batchId?: string;
  fee: number;
  discount?: number;
  advancePayment?: number;
  paymentMethod?: string;
  notes?: string;
}) {
  try {
    const supabase = createAdminClient();
    const { registrationId, courseId, batchId, fee, discount = 0, advancePayment = 0, paymentMethod = "cash", notes } = params;

    const finalFee = Math.max(0, fee - discount);
    const remaining = Math.max(0, finalFee - advancePayment);
    const paymentStatus = remaining <= 0 ? "paid" : advancePayment > 0 ? "partial" : "pending";

    // 1. Fetch registration
    const { data: reg, error: regError } = await supabase
      .from("academy_enrollments")
      .select("*")
      .eq("id", registrationId)
      .single();

    if (regError || !reg) return { success: false, error: "Registration record not found." };

    // 2. Update enrollment
    const updateData: any = {
      course_id: courseId,
      batch_id: batchId || null,
      status: "active",
      payment_status: paymentStatus,
      amount_paid: advancePayment,
      updated_at: new Date().toISOString(),
    };
    if (notes) updateData.notes = notes;

    try {
      updateData.fee = fee;
      updateData.discount = discount;
      updateData.final_fee = finalFee;
      updateData.remaining_amount = remaining;
      updateData.is_registration = false;
      updateData.registration_status = "approved";
      updateData.completion_status = "in_progress";
    } catch {}

    const { error: updateError } = await supabase
      .from("academy_enrollments")
      .update(updateData)
      .eq("id", registrationId);

    if (updateError) return { success: false, error: updateError.message };

    // 3. Upsert Student Record in academy_students
    let studentId = reg.student_id;
    try {
      const { data: existingStu } = await supabase
        .from("academy_students")
        .select("id")
        .or(`enrollment_id.eq.${registrationId},email.eq.${reg.email}`)
        .maybeSingle();

      if (existingStu) {
        studentId = existingStu.id;
        await supabase.from("academy_students").update({
          course_id: courseId,
          batch_id: batchId || null,
          status: "active",
          updated_at: new Date().toISOString(),
        }).eq("id", existingStu.id);
      } else {
        const newStu = await supabase.from("academy_students").insert({
          student_code: reg.student_id || generateStudentId(),
          full_name: reg.full_name,
          email: reg.email,
          phone: reg.phone,
          whatsapp: reg.whatsapp,
          city: reg.city,
          education: reg.education,
          current_profession: reg.current_profession,
          course_id: courseId,
          batch_id: batchId || null,
          enrollment_id: registrationId,
          status: "active",
          attendance_pct: 0,
          result_score: 0,
        }).select().single();
        if (newStu.data) studentId = newStu.data.id;
      }
    } catch {}

    // 4. Record advance payment if greater than 0
    if (advancePayment > 0) {
      try {
        await supabase.from("academy_payments").insert({
          enrollment_id: registrationId,
          student_id: studentId || null,
          payment_number: generatePaymentNumber(),
          amount: advancePayment,
          payment_type: "advance",
          payment_method: paymentMethod,
          payment_date: new Date().toISOString().split("T")[0],
          status: "completed",
          notes: "Advance payment during enrollment conversion",
        });
      } catch {}
    }

    // 5. Update batch seat count
    if (batchId) {
      try {
        const { data: b } = await supabase.from("academy_batches").select("enrolled_seats, total_seats").eq("id", batchId).single();
        if (b) {
          const nextEnrolled = (b.enrolled_seats || 0) + 1;
          await supabase.from("academy_batches").update({
            enrolled_seats: nextEnrolled,
            available_seats: Math.max(0, (b.total_seats || 30) - nextEnrolled),
          }).eq("id", batchId);
        }
      } catch {}
    }

    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 5. ADMIN FREE DEMO CLASSES MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminDemoBookings(opts?: { status?: string; search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_demo_bookings")
      .select("*")
      .order("created_at", { ascending: false });

    if (opts?.status && opts.status !== "all") {
      query = query.eq("status", opts.status);
    }
    if (opts?.search) {
      query = query.or(`full_name.ilike.%${opts.search}%,email.ilike.%${opts.search}%,phone.ilike.%${opts.search}%,course_interest.ilike.%${opts.search}%`);
    }

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function updateDemoStatus(id: string, status: string, adminNotes?: string) {
  try {
    const supabase = createAdminClient();
    const update: any = { status };
    if (adminNotes !== undefined) update.admin_notes = adminNotes;
    if (status === "attended") update.attended_at = new Date().toISOString();

    const { error } = await supabase.from("academy_demo_bookings").update(update).eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getDemoConversionStats() {
  try {
    const supabase = createAdminClient();
    const { data: demos } = await supabase.from("academy_demo_bookings").select("status");
    if (!demos || demos.length === 0) {
      return { total: 0, pending: 0, confirmed: 0, attended: 0, notAttended: 0, converted: 0, rate: 0 };
    }

    const total = demos.length;
    let pending = 0;
    let confirmed = 0;
    let attended = 0;
    let notAttended = 0;
    let converted = 0;

    demos.forEach(d => {
      if (d.status === "pending") pending++;
      else if (d.status === "confirmed") confirmed++;
      else if (d.status === "attended") attended++;
      else if (d.status === "not_attended") notAttended++;
      else if (d.status === "converted") converted++;
    });

    const rate = total > 0 ? Math.round((converted / total) * 100) : 0;
    return { total, pending, confirmed, attended, notAttended, converted, rate };
  } catch {
    return { total: 0, pending: 0, confirmed: 0, attended: 0, notAttended: 0, converted: 0, rate: 0 };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 6. ADMIN ENROLLMENTS MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminEnrollments(opts?: { status?: string; paymentStatus?: string; search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_enrollments")
      .select(`
        *,
        batch:academy_batches(id, name, batch_code, total_seats, enrolled_seats),
        course:academy_courses(id, title, slug, original_price, discounted_price)
      `)
      .order("created_at", { ascending: false });

    if (opts?.status && opts.status !== "all") query = query.eq("status", opts.status);
    if (opts?.paymentStatus && opts.paymentStatus !== "all") query = query.eq("payment_status", opts.paymentStatus);
    if (opts?.search) {
      query = query.or(`full_name.ilike.%${opts.search}%,email.ilike.%${opts.search}%,enrollment_id.ilike.%${opts.search}%,phone.ilike.%${opts.search}%`);
    }

    const { data, error } = await query;
    if (error) return [];

    return (data || []).map((e: any) => {
      const originalFee = Number(e.fee || e.course?.discounted_price || e.course?.original_price || 0);
      const discount = Number(e.discount || 0);
      const finalFee = Number(e.final_fee || Math.max(0, originalFee - discount));
      const amountPaid = Number(e.amount_paid || 0);
      const remaining = Number(e.remaining_amount !== undefined ? e.remaining_amount : Math.max(0, finalFee - amountPaid));

      return {
        ...e,
        fee: originalFee,
        discount,
        final_fee: finalFee,
        amount_paid: amountPaid,
        remaining_amount: remaining,
        completion_status: e.completion_status || (e.status === "completed" ? "completed" : "in_progress"),
      };
    });
  } catch {
    return [];
  }
}

export async function upsertEnrollment(enrollmentData: any) {
  try {
    const supabase = createAdminClient();
    const fee = Number(enrollmentData.fee || 0);
    const discount = Number(enrollmentData.discount || 0);
    const final_fee = Math.max(0, fee - discount);
    const amount_paid = Number(enrollmentData.amount_paid || 0);
    const remaining_amount = Math.max(0, final_fee - amount_paid);

    let payment_status = enrollmentData.payment_status || "pending";
    if (remaining_amount <= 0 && final_fee > 0) payment_status = "paid";
    else if (amount_paid > 0 && remaining_amount > 0) payment_status = "partial";

    const payload: any = {
      ...enrollmentData,
      fee,
      discount,
      final_fee,
      amount_paid,
      remaining_amount,
      payment_status,
      updated_at: new Date().toISOString(),
    };

    if (!payload.enrollment_id) payload.enrollment_id = generateEnrollmentId();
    if (!payload.student_id) payload.student_id = generateStudentId();

    const { data, error } = await supabase.from("academy_enrollments").upsert(payload).select().single();
    if (error) return { success: false, error: error.message };

    // Mirror to academy_students
    try {
      await supabase.from("academy_students").upsert({
        student_code: data.student_id,
        full_name: data.full_name,
        email: data.email,
        phone: data.phone,
        whatsapp: data.whatsapp,
        city: data.city,
        course_id: data.course_id,
        batch_id: data.batch_id,
        enrollment_id: data.id,
        status: data.status === "cancelled" ? "withdrawn" : data.status === "completed" ? "completed" : "active",
      });
    } catch {}

    revalidatePath("/dashboard");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteEnrollment(id: string) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("academy_enrollments").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function updateEnrollmentStatus(id: string, status: string) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("academy_enrollments")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 7. ADMIN FEES & PAYMENTS MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminPayments(opts?: { search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_payments")
      .select(`
        *,
        student:academy_students(id, full_name, student_code),
        enrollment:academy_enrollments(id, enrollment_id, full_name, course:academy_courses(title))
      `)
      .order("payment_date", { ascending: false });

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function recordPayment(payload: {
  enrollment_id: string;
  student_id?: string;
  amount: number;
  payment_type: string; // 'registration_fee', 'advance', 'installment', 'full_payment'
  payment_method: string; // 'cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'online', 'other'
  transaction_ref?: string;
  payment_date?: string;
  notes?: string;
}) {
  try {
    const supabase = createAdminClient();
    const amount = Number(payload.amount);
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: "Please enter a valid payment amount." };
    }

    const payment_number = generatePaymentNumber();
    const payment_date = payload.payment_date || new Date().toISOString().split("T")[0];

    // 1. Insert into academy_payments
    let paymentRecord: any = null;
    try {
      const { data: payData, error: payErr } = await supabase
        .from("academy_payments")
        .insert({
          enrollment_id: payload.enrollment_id,
          student_id: payload.student_id || null,
          payment_number,
          amount,
          payment_type: payload.payment_type || "installment",
          payment_method: payload.payment_method || "cash",
          transaction_ref: payload.transaction_ref || null,
          payment_date,
          status: "completed",
          notes: payload.notes || null,
        })
        .select()
        .single();
      paymentRecord = payData;
    } catch {}

    // 2. Fetch current enrollment to update paid and remaining amounts
    const { data: enr } = await supabase
      .from("academy_enrollments")
      .select("*, course:academy_courses(original_price, discounted_price)")
      .eq("id", payload.enrollment_id)
      .single();

    if (enr) {
      const currentPaid = Number(enr.amount_paid || 0);
      const newPaid = currentPaid + amount;
      const totalFee = Number(enr.final_fee || enr.fee || enr.course?.discounted_price || enr.course?.original_price || 0);
      const newRemaining = Math.max(0, totalFee - newPaid);
      const newStatus = newRemaining <= 0 ? "paid" : "partial";

      await supabase
        .from("academy_enrollments")
        .update({
          amount_paid: newPaid,
          remaining_amount: newRemaining,
          payment_status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payload.enrollment_id);
    }

    revalidatePath("/dashboard");
    return { success: true, payment_number, data: paymentRecord };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getPendingPayments() {
  try {
    const supabase = createAdminClient();
    const { data: enrollments } = await supabase
      .from("academy_enrollments")
      .select(`
        *,
        course:academy_courses(title, original_price, discounted_price),
        batch:academy_batches(name, batch_code)
      `)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false });

    if (!enrollments) return [];

    const pendingList = enrollments
      .map((enr: any) => {
        const fee = Number(enr.final_fee || enr.fee || enr.course?.discounted_price || enr.course?.original_price || 0);
        const paid = Number(enr.amount_paid || 0);
        const remaining = Number(enr.remaining_amount !== undefined ? enr.remaining_amount : Math.max(0, fee - paid));
        return {
          ...enr,
          total_fee: fee,
          amount_paid: paid,
          remaining_amount: remaining,
        };
      })
      .filter((enr: any) => enr.remaining_amount > 0 || enr.payment_status === "pending" || enr.payment_status === "partial");

    return pendingList;
  } catch {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 8. ADMIN ATTENDANCE MANAGEMENT (ADMIN-ONLY & SIMPLE)
// ═══════════════════════════════════════════════════════════════════════

export async function getBatchAttendanceForDate(batchId: string, date: string) {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("academy_attendance")
      .select("*, student:academy_students(id, full_name, student_code, email)")
      .eq("batch_id", batchId)
      .eq("attendance_date", date);

    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function saveBatchAttendance(params: {
  courseId: string;
  batchId: string;
  date: string;
  records: { studentId: string; status: "present" | "absent" | "late" | "leave"; notes?: string }[];
}) {
  try {
    const supabase = createAdminClient();
    const { courseId, batchId, date, records } = params;

    for (const r of records) {
      await supabase.from("academy_attendance").upsert(
        {
          course_id: courseId,
          batch_id: batchId,
          student_id: r.studentId,
          attendance_date: date,
          status: r.status,
          notes: r.notes || null,
        },
        { onConflict: "batch_id,student_id,attendance_date" }
      );
    }

    // Recalculate attendance percentage for affected students
    for (const r of records) {
      try {
        const { data: allAtt } = await supabase
          .from("academy_attendance")
          .select("status")
          .eq("student_id", r.studentId);

        if (allAtt && allAtt.length > 0) {
          const total = allAtt.length;
          const attended = allAtt.filter((a: any) => a.status === "present" || a.status === "late").length;
          const pct = Math.round((attended / total) * 100);
          await supabase.from("academy_students").update({ attendance_pct: pct }).eq("id", r.studentId);
        }
      } catch {}
    }

    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getStudentAttendanceSummary(studentId: string) {
  try {
    const supabase = createAdminClient();
    const { data: attRecords } = await supabase
      .from("academy_attendance")
      .select("*")
      .eq("student_id", studentId)
      .order("attendance_date", { ascending: false });

    const totalClasses = attRecords?.length || 0;
    const present = (attRecords || []).filter(a => a.status === "present").length;
    const late = (attRecords || []).filter(a => a.status === "late").length;
    const absent = (attRecords || []).filter(a => a.status === "absent").length;
    const leave = (attRecords || []).filter(a => a.status === "leave").length;
    const percentage = totalClasses > 0 ? Math.round(((present + late) / totalClasses) * 100) : 0;

    return {
      totalClasses,
      present,
      late,
      absent,
      leave,
      percentage,
      records: attRecords || [],
    };
  } catch {
    return { totalClasses: 0, present: 0, late: 0, absent: 0, leave: 0, percentage: 0, records: [] };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 9. ADMIN COURSE COMPLETION & ELIGIBILITY
// ═══════════════════════════════════════════════════════════════════════

export async function checkStudentEligibility(studentId: string, courseId?: string): Promise<StudentEligibilityResult | null> {
  try {
    const supabase = createAdminClient();
    const { data: student, error: studentError } = await supabase
      .from("academy_students")
      .select(`
        *,
        course:academy_courses(id, title, min_attendance_pct, min_result_score, require_manual_approval, duration_weeks, start_date),
        batch:academy_batches(name, batch_code, start_date, end_date),
        enrollment:academy_enrollments(id, amount_paid, final_fee, remaining_amount, payment_status)
      `)
      .eq("id", studentId)
      .single();

    if (studentError || !student) return null;

    const course = student.course;
    const minAttendance = course?.min_attendance_pct ?? 75;
    const minResult = course?.min_result_score ?? 60;
    const requireApproval = course?.require_manual_approval ?? false;

    const attendancePct = Number(student.attendance_pct || 0);
    const resultScore = Number(student.result_score || 0);

    const enr = student.enrollment;
    const totalFee = Number(enr?.final_fee || 0);
    const amountPaid = Number(enr?.amount_paid || 0);
    const remainingFee = Number(enr?.remaining_amount ?? Math.max(0, totalFee - amountPaid));
    const isFeeCleared = remainingFee <= 0;

    const reasons: string[] = [];
    const isCourseCompleted = student.status === "completed";
    const hasMinAttendance = attendancePct >= minAttendance;
    const hasMinScore = resultScore >= minResult;

    if (!isCourseCompleted) reasons.push(`Student status is currently '${student.status}' (mark as 'completed' when ready).`);
    if (!hasMinAttendance) reasons.push(`Attendance is ${attendancePct}% (minimum required: ${minAttendance}%).`);
    if (!hasMinScore) reasons.push(`Result score is ${resultScore}% (minimum required: ${minResult}%).`);
    if (!isFeeCleared) reasons.push(`Outstanding fees: PKR ${remainingFee.toLocaleString()} (fee clearance recommended).`);

    const isEligible = isCourseCompleted && hasMinAttendance && hasMinScore && isFeeCleared;

    return {
      isEligible,
      student,
      courseTitle: course?.title || "Academy Course",
      reasons,
      requirements: {
        attendancePct,
        minAttendancePct: minAttendance,
        resultScore,
        minResultScore: minResult,
        isCourseCompleted,
        isFeeCleared,
        totalFee,
        amountPaid,
        remainingFee,
        manualApprovalRequired: requireApproval,
        isApprovedManually: true,
      },
    };
  } catch {
    return null;
  }
}

export async function markCourseCompletion(studentId: string, params: {
  status: "completed" | "active";
  result_score?: number;
  notes?: string;
}) {
  try {
    const supabase = createAdminClient();
    const updateStudent: any = {
      status: params.status,
      updated_at: new Date().toISOString(),
    };
    if (params.result_score !== undefined) updateStudent.result_score = params.result_score;
    if (params.notes !== undefined) updateStudent.notes = params.notes;
    if (params.status === "completed") updateStudent.completion_date = new Date().toISOString().split("T")[0];

    const { error: stuError } = await supabase
      .from("academy_students")
      .update(updateStudent)
      .eq("id", studentId);

    if (stuError) return { success: false, error: stuError.message };

    // Also update associated enrollment
    try {
      const { data: stu } = await supabase.from("academy_students").select("enrollment_id").eq("id", studentId).single();
      if (stu?.enrollment_id) {
        await supabase.from("academy_enrollments").update({
          status: params.status === "completed" ? "completed" : "active",
          completion_status: params.status === "completed" ? "completed" : "in_progress",
          completion_date: params.status === "completed" ? new Date().toISOString().split("T")[0] : null,
          updated_at: new Date().toISOString(),
        }).eq("id", stu.enrollment_id);
      }
    } catch {}

    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 10. ATOMIC UNIQUE CERTIFICATE ID GENERATION
// ═══════════════════════════════════════════════════════════════════════

export async function getNextUniqueCertificateId(supabaseAdmin: any, customRequestedId?: string): Promise<string> {
  // If custom ID requested, check uniqueness first
  if (customRequestedId) {
    const clean = customRequestedId.trim().toUpperCase();
    if (clean) {
      const acadQuery = isUuidString(clean)
        ? supabaseAdmin.from("academy_certificates").select("id").or(`certificate_id.eq.${clean},id.eq.${clean}`)
        : supabaseAdmin.from("academy_certificates").select("id").eq("certificate_id", clean);

      const [{ data: acadMatch }, { data: legMatch }] = await Promise.all([
        acadQuery.maybeSingle(),
        supabaseAdmin.from("certificates").select("id").or(`id.eq.${clean},certificate_id.eq.${clean}`).maybeSingle(),
      ]);
      if (!acadMatch && !legMatch) {
        return clean;
      }
    }
  }

  // 1. Try atomic database RPC function if installed
  try {
    const { data: rpcId, error: rpcErr } = await supabaseAdmin.rpc("generate_cert_id");
    if (!rpcErr && rpcId) {
      return rpcId;
    }
  } catch {}

  // 2. Fallback: Query all existing certificate numbers and find true maximum sequence
  const [{ data: allAcad }, { data: allLeg }, { data: settings }] = await Promise.all([
    supabaseAdmin.from("academy_certificates").select("certificate_id, id"),
    supabaseAdmin.from("certificates").select("id, certificate_id"),
    supabaseAdmin.from("academy_certificate_settings").select("sequence_counter, id_prefix").limit(1).maybeSingle(),
  ]);

  let maxNum = settings?.sequence_counter ? settings.sequence_counter - 1 : 1000;

  const extractNumbers = (list: any[]) => {
    (list || []).forEach((item: any) => {
      const idStr = item.certificate_id || item.id || "";
      const matches = idStr.match(/(\d+)/g);
      if (matches) {
        matches.forEach((m: string) => {
          const num = parseInt(m, 10);
          if (!isNaN(num) && num > maxNum && num < 9999999) {
            maxNum = num;
          }
        });
      }
    });
  };

  extractNumbers(allAcad);
  extractNumbers(allLeg);

  let nextSeq = maxNum + 1;
  let candidateId = `PRLX-CERT-${String(nextSeq).padStart(7, "0")}`;

  // Uniqueness check loop
  for (let attempt = 0; attempt < 50; attempt++) {
    const acadCheckQuery = isUuidString(candidateId)
      ? supabaseAdmin.from("academy_certificates").select("id").or(`certificate_id.eq.${candidateId},id.eq.${candidateId}`)
      : supabaseAdmin.from("academy_certificates").select("id").eq("certificate_id", candidateId);

    const [{ data: acadCheck }, { data: legCheck }] = await Promise.all([
      acadCheckQuery.maybeSingle(),
      supabaseAdmin.from("certificates").select("id").or(`id.eq.${candidateId},certificate_id.eq.${candidateId}`).maybeSingle(),
    ]);

    if (!acadCheck && !legCheck) {
      return candidateId;
    }
    nextSeq++;
    candidateId = `PRLX-CERT-${String(nextSeq).padStart(7, "0")}`;
  }

  return `PRLX-CERT-${Date.now().toString().slice(-7)}`;
}

// ═══════════════════════════════════════════════════════════════════════
// 11. ADMIN CERTIFICATES MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════

export async function generateStudentCertificate(payload: {
  student_id?: string;
  recipient_name?: string;
  recipient_email?: string;
  course_title?: string;
  course_id?: string;
  batch_id?: string;
  template_id?: string;
  certificate_type?: string;
  issue_date?: string;
  custom_cert_id?: string;
}) {
  try {
    const supabase = createAdminClient();

    let recipientName = payload.recipient_name || "";
    let recipientEmail = payload.recipient_email || "";
    let courseTitle = payload.course_title || "Graphic Designing & UI/UX Designing";
    let courseDuration = "1 Month";
    let startDate: string | null = null;
    let completionDate: string | null = payload.issue_date || new Date().toISOString().split("T")[0];
    let studentId: string | null = null;
    let userId: string | null = null;
    let enrollmentId: string | null = null;
    let courseId: string | null = payload.course_id || null;
    let batchId: string | null = payload.batch_id || null;

    if (payload.student_id) {
      const { data: student } = await supabase
        .from("academy_students")
        .select(`*, course:academy_courses(id, title, duration_weeks, start_date), batch:academy_batches(name, start_date, end_date)`)
        .eq("id", payload.student_id)
        .maybeSingle();

      if (student) {
        studentId = student.id;
        recipientName = student.full_name;
        recipientEmail = student.email;
        userId = student.user_id || null;
        enrollmentId = student.enrollment_id || null;
        courseId = student.course_id || payload.course_id || null;
        batchId = student.batch_id || payload.batch_id || null;
        if (student.course?.title) courseTitle = student.course.title;
        if (student.course?.duration_weeks) courseDuration = `${student.course.duration_weeks} Weeks`;
        startDate = student.course_start_date || student.course?.start_date || student.batch?.start_date || null;
        completionDate = student.completion_date || student.batch?.end_date || payload.issue_date || new Date().toISOString().split("T")[0];
      }
    }

    if (!recipientName.trim()) {
      return { success: false, error: "Student recipient name is required." };
    }

    let certificate_id = await getNextUniqueCertificateId(supabase, payload.custom_cert_id);
    const issue_date = payload.issue_date || new Date().toISOString().split("T")[0];

    let cert: any = null;
    let certError: any = null;

    // Retry loop for insertion
    for (let attempt = 0; attempt < 10; attempt++) {
      const verification_url = getCertVerificationUrl(certificate_id);

      const { data: insertedCert, error: err } = await supabase
        .from("academy_certificates")
        .insert({
          certificate_id,
          student_id: studentId,
          user_id: userId,
          enrollment_id: enrollmentId,
          course_id: courseId,
          batch_id: batchId,
          template_id: payload.template_id || null,
          recipient_name: recipientName,
          student_name: recipientName,
          recipient_email: recipientEmail,
          course_title: courseTitle,
          course_duration: courseDuration,
          start_date: startDate,
          completion_date: completionDate,
          issue_date,
          certificate_type: payload.certificate_type || "course_completion",
          status: "issued",
          is_published: true,
          is_uploaded: false,
          qr_code_url: verification_url,
        })
        .select()
        .single();

      if (!err) {
        cert = insertedCert;
        certError = null;
        break;
      }

      if (
        err.message.includes("unique constraint") ||
        err.message.includes("duplicate key") ||
        err.code === "23505"
      ) {
        certificate_id = await getNextUniqueCertificateId(supabase, undefined);
        continue;
      }

      certError = err;
      break;
    }

    if (certError || !cert) return { success: false, error: certError?.message || "Failed to generate certificate." };

    // Mirror to certificates table
    try {
      await supabase.from("certificates").insert({
        id: certificate_id,
        user_id: userId,
        student_id: studentId,
        course_id: courseId,
        recipient_name: recipientName,
        student_name: recipientName,
        recipient_email: recipientEmail,
        title: courseTitle,
        category: "Course Completion",
        issue_date,
        status: "active",
        issued_by: "Prolx Digital Agency & Prolx Academy",
        certificate_type: payload.certificate_type || "course_completion",
        qr_code_url: getCertVerificationUrl(certificate_id),
      });
    } catch {}

    // Audit Log
    try {
      await supabase.from("academy_certificate_logs").insert({
        certificate_id,
        action: "GENERATED",
        details: { student_name: recipientName, course: courseTitle },
      });
    } catch {}

    revalidatePath("/dashboard");
    return { success: true, certificate_id, data: cert };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function uploadStudentCertificate(formData: FormData) {
  try {
    const supabaseAdmin = createAdminClient();

    const studentId = formData.get("student_id") as string;
    const courseTitle = formData.get("course_title") as string;
    const certificateType = (formData.get("certificate_type") as string) || "course_completion";
    const customCertId = formData.get("certificate_id") as string;
    const issueDate = (formData.get("issue_date") as string) || new Date().toISOString().split("T")[0];
    const file = formData.get("file") as File;

    if (!studentId || !file) {
      return { success: false, error: "Student and certificate file are required." };
    }

    const { data: student } = await supabaseAdmin
      .from("academy_students")
      .select("*, course:academy_courses(title)")
      .eq("id", studentId)
      .single();

    if (!student) return { success: false, error: "Student record not found." };

    const fileExt = file.name.split(".").pop();
    const fileName = `uploaded_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
    const filePath = `certificates/${fileName}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("certificates")
      .upload(filePath, file, { contentType: file.type, upsert: true });

    if (uploadError) {
      return { success: false, error: "Storage upload failed: " + uploadError.message };
    }

    const { data: publicUrlData } = supabaseAdmin.storage.from("certificates").getPublicUrl(filePath);
    const fileUrl = publicUrlData.publicUrl;

    let certificate_id = await getNextUniqueCertificateId(supabaseAdmin, customCertId);

    const { data: cert, error: insertError } = await supabaseAdmin
      .from("academy_certificates")
      .insert({
        certificate_id,
        student_id: student.id,
        user_id: student.user_id || null,
        course_id: student.course_id || null,
        recipient_name: student.full_name,
        student_name: student.full_name,
        recipient_email: student.email,
        course_title: courseTitle || student.course?.title || "Uploaded Certificate Document",
        issue_date: issueDate,
        certificate_type: certificateType,
        status: "issued",
        is_published: true,
        is_uploaded: true,
        file_url: fileUrl,
        qr_code_url: getCertVerificationUrl(certificate_id),
      })
      .select()
      .single();

    if (insertError) return { success: false, error: insertError.message };

    // Mirror to legacy certificates
    try {
      await supabaseAdmin.from("certificates").insert({
        id: certificate_id,
        user_id: student.user_id || null,
        student_id: student.id,
        recipient_name: student.full_name,
        recipient_email: student.email,
        title: courseTitle || student.course?.title || "Uploaded Certificate Document",
        category: "Uploaded Document",
        issue_date: issueDate,
        status: "active",
        issued_by: "Prolx Digital Agency",
        certificate_type: certificateType,
        is_uploaded: true,
        file_url: fileUrl,
        qr_code_url: getCertVerificationUrl(certificate_id),
      });
    } catch {}

    revalidatePath("/dashboard");
    return { success: true, certificate_id, fileUrl, data: cert };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function revokeAcademyCertificate(certificateId: string, reason?: string) {
  try {
    const supabase = createAdminClient();
    const cleanId = certificateId.trim().toUpperCase();

    await supabase
      .from("academy_certificates")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_reason: reason || "Revoked by Administrator",
      })
      .eq("certificate_id", cleanId);

    await supabase
      .from("certificates")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_reason: reason || "Revoked by Administrator",
      })
      .eq("id", cleanId);

    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteAcademyCertificate(certificateId: string) {
  try {
    const supabase = createAdminClient();
    const cleanId = certificateId.trim().toUpperCase();

    await supabase.from("academy_certificates").delete().or(`certificate_id.eq.${cleanId},id.eq.${cleanId}`);
    await supabase.from("certificates").delete().eq("id", cleanId);

    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getAdminAcademyCertificates(opts?: { status?: string; search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_certificates")
      .select(`
        *,
        student:academy_students(full_name, email, student_code),
        course:academy_courses(title),
        batch:academy_batches(name, batch_code)
      `)
      .order("created_at", { ascending: false });

    if (opts?.status && opts.status !== "all") query = query.eq("status", opts.status);
    if (opts?.search) query = query.or(`certificate_id.ilike.%${opts.search}%,recipient_name.ilike.%${opts.search}%,course_title.ilike.%${opts.search}%`);

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getStudentCertificates(studentId: string) {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("academy_certificates")
      .select(`
        *,
        course:academy_courses(title),
        batch:academy_batches(name)
      `)
      .eq("student_id", studentId)
      .order("created_at", { ascending: false });

    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 12. ADMIN TEMPLATES & SETTINGS
// ═══════════════════════════════════════════════════════════════════════

export async function getCertificateTemplates() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("academy_certificate_templates").select("*").order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function upsertCertificateTemplate(templateData: any) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("academy_certificate_templates").upsert(templateData).select().single();
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getAcademyCertificateSettings() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.from("academy_certificate_settings").select("*").limit(1).maybeSingle();
    return (
      data || {
        id_prefix: "PRLX-CERT",
        year_format: "26",
        sequence_counter: 1001,
        issuing_authority: "Prolx Digital Agency & Prolx Academy",
        signatory_name: "Aryan M Yaseen",
        signatory_title: "Founder & CEO, Prolx Digital Agency",
        min_passing_attendance: 75,
        min_passing_score: 60,
      }
    );
  } catch {
    return {
      id_prefix: "PRLX-CERT",
      year_format: "26",
      sequence_counter: 1001,
      issuing_authority: "Prolx Digital Agency & Prolx Academy",
      signatory_name: "Aryan M Yaseen",
      signatory_title: "Founder & CEO, Prolx Digital Agency",
      min_passing_attendance: 75,
      min_passing_score: 60,
    };
  }
}

export async function updateAcademyCertificateSettings(settings: any) {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("academy_certificate_settings").upsert({
      id: settings.id || "b1fec999-9c0b-4ef8-bb6d-6bb9bd380b22",
      ...settings,
      updated_at: new Date().toISOString(),
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 13. STUDENTS DIRECTORY & UNIFIED 360° PROFILE
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminStudents(opts?: { courseId?: string; batchId?: string; status?: string; search?: string }) {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from("academy_students")
      .select(`
        *,
        course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
        batch:academy_batches(id, name, batch_code, mode)
      `)
      .order("created_at", { ascending: false });

    if (opts?.courseId) query = query.eq("course_id", opts.courseId);
    if (opts?.batchId) query = query.eq("batch_id", opts.batchId);
    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.search) query = query.or(`full_name.ilike.%${opts.search}%,email.ilike.%${opts.search}%,student_code.ilike.%${opts.search}%`);

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function upsertStudent(studentData: any) {
  try {
    const supabase = createAdminClient();
    const payload = { ...studentData, updated_at: new Date().toISOString() };
    if (!payload.student_code) {
      payload.student_code = generateStudentId();
    }

    const { data, error } = await supabase.from("academy_students").upsert(payload).select().single();
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true, data };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function deleteStudent(studentId: string) {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("academy_students").delete().eq("id", studentId);
    if (error) return { success: false, error: error.message };
    revalidatePath("/dashboard");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

export async function getStudentFullProfile(identifier: string): Promise<StudentFullProfile | null> {
  try {
    if (!identifier || typeof identifier !== "string" || identifier.trim() === "") return null;
    const cleanId = identifier.trim();
    const supabase = createAdminClient();
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);

    let student: any = null;

    // 1. Try finding in academy_students
    if (isUUID) {
      const { data: stuById } = await supabase
        .from("academy_students")
        .select(`
          *,
          course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
          batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
        `)
        .or(`id.eq.${cleanId},enrollment_id.eq.${cleanId}`)
        .maybeSingle();

      if (stuById) student = stuById;
    }

    if (!student) {
      const { data: stuByCode } = await supabase
        .from("academy_students")
        .select(`
          *,
          course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
          batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
        `)
        .or(`student_code.eq.${cleanId},email.eq.${cleanId}`)
        .maybeSingle();

      if (stuByCode) student = stuByCode;
    }

    // 2. If not found in academy_students, look in academy_enrollments
    if (!student) {
      let enr: any = null;
      if (isUUID) {
        const { data: enrById } = await supabase
          .from("academy_enrollments")
          .select(`
            *,
            course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
            batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
          `)
          .eq("id", cleanId)
          .maybeSingle();
        if (enrById) enr = enrById;
      }

      if (!enr) {
        const { data: enrByCode } = await supabase
          .from("academy_enrollments")
          .select(`
            *,
            course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
            batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
          `)
          .or(`enrollment_id.eq.${cleanId},student_id.eq.${cleanId},email.eq.${cleanId}`)
          .maybeSingle();
        if (enrByCode) enr = enrByCode;
      }

      if (enr) {
        // Check if an academy_students record exists for this email
        const { data: stuByEmail } = await supabase
          .from("academy_students")
          .select(`
            *,
            course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
            batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
          `)
          .eq("email", enr.email)
          .maybeSingle();

        if (stuByEmail) {
          student = stuByEmail;
        } else {
          // Auto-insert into academy_students so the profile exists permanently
          const studentCode = enr.student_id || enr.enrollment_id || `PLX-STU-${Date.now().toString().slice(-4)}`;
          try {
            const { data: createdStu } = await supabase
              .from("academy_students")
              .insert({
                student_code: studentCode,
                full_name: enr.full_name,
                email: enr.email,
                phone: enr.phone,
                whatsapp: enr.whatsapp,
                city: enr.city,
                education: enr.education,
                current_profession: enr.current_profession,
                course_id: enr.course_id,
                batch_id: enr.batch_id,
                enrollment_id: enr.id,
                status: enr.status === "completed" ? "completed" : "active",
                attendance_pct: 0,
                result_score: 0,
              })
              .select(`
                *,
                course:academy_courses(id, title, slug, duration_weeks, min_attendance_pct, min_result_score),
                batch:academy_batches(id, name, batch_code, mode, start_date, end_date)
              `)
              .single();

            if (createdStu) student = createdStu;
          } catch {}

          if (!student) {
            student = {
              id: enr.id,
              student_code: studentCode,
              full_name: enr.full_name,
              email: enr.email,
              phone: enr.phone,
              whatsapp: enr.whatsapp,
              city: enr.city,
              education: enr.education,
              current_profession: enr.current_profession,
              course_id: enr.course_id,
              batch_id: enr.batch_id,
              enrollment_id: enr.id,
              status: enr.status || "active",
              attendance_pct: 0,
              result_score: 0,
              created_at: enr.created_at,
              course: enr.course,
              batch: enr.batch,
            };
          }
        }
      }
    }

    if (!student) return null;

    // 3. Parallel fetch for enrollments, payments, attendance, certs, demos
    const studentEmail = student.email;
    const studentDbId = student.id;
    const enrollmentDbId = student.enrollment_id;

    // Enrollments
    let enrollments: any[] = [];
    try {
      let enrQuery = supabase
        .from("academy_enrollments")
        .select(`*, course:academy_courses(title), batch:academy_batches(name)`)
        .order("created_at", { ascending: false });

      if (studentEmail) {
        if (enrollmentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(enrollmentDbId)) {
          enrQuery = enrQuery.or(`email.eq.${studentEmail},id.eq.${enrollmentDbId}`);
        } else {
          enrQuery = enrQuery.eq("email", studentEmail);
        }
      }
      const { data: enrData } = await enrQuery;
      enrollments = enrData || [];
    } catch {}

    // Payments
    let payments: any[] = [];
    try {
      const payOrFilters: string[] = [];
      if (studentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentDbId)) {
        payOrFilters.push(`student_id.eq.${studentDbId}`);
      }
      if (enrollmentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(enrollmentDbId)) {
        payOrFilters.push(`enrollment_id.eq.${enrollmentDbId}`);
      }
      if (enrollments.length > 0) {
        enrollments.forEach(e => {
          if (e.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.id)) {
            payOrFilters.push(`enrollment_id.eq.${e.id}`);
          }
        });
      }

      if (payOrFilters.length > 0) {
        const { data: payData } = await supabase
          .from("academy_payments")
          .select("*")
          .or(Array.from(new Set(payOrFilters)).join(","))
          .order("payment_date", { ascending: false });
        payments = payData || [];
      }
    } catch {}

    // Attendance
    let attRecords: any[] = [];
    try {
      const attOrFilters: string[] = [];
      if (studentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentDbId)) {
        attOrFilters.push(`student_id.eq.${studentDbId}`);
      }
      if (enrollmentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(enrollmentDbId)) {
        attOrFilters.push(`student_id.eq.${enrollmentDbId}`);
      }
      if (student.student_code) {
        attOrFilters.push(`student_id.eq.${student.student_code}`);
      }

      if (attOrFilters.length > 0) {
        const { data: attData } = await supabase
          .from("academy_attendance")
          .select("*")
          .or(Array.from(new Set(attOrFilters)).join(","))
          .order("attendance_date", { ascending: false });
        attRecords = attData || [];
      }
    } catch {}

    // Certificates
    let certificates: any[] = [];
    try {
      const certOrFilters: string[] = [];
      if (studentEmail) certOrFilters.push(`recipient_email.eq.${studentEmail}`);
      if (studentDbId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentDbId)) {
        certOrFilters.push(`student_id.eq.${studentDbId}`);
      }
      if (certOrFilters.length > 0) {
        const { data: certData } = await supabase
          .from("academy_certificates")
          .select("*")
          .or(Array.from(new Set(certOrFilters)).join(","))
          .order("created_at", { ascending: false });
        certificates = certData || [];
      }
    } catch {}

    // Demo Bookings
    let demoBookings: any[] = [];
    try {
      if (studentEmail) {
        const { data: demoData } = await supabase
          .from("academy_demo_bookings")
          .select("*")
          .eq("email", studentEmail)
          .order("created_at", { ascending: false });
        demoBookings = demoData || [];
      }
    } catch {}

    const totalClasses = attRecords.length;
    const present = attRecords.filter((a: any) => a.status === "present").length;
    const late = attRecords.filter((a: any) => a.status === "late").length;
    const absent = attRecords.filter((a: any) => a.status === "absent").length;
    const leave = attRecords.filter((a: any) => a.status === "leave").length;
    const percentage = totalClasses > 0 ? Math.round(((present + late) / totalClasses) * 100) : Number(student.attendance_pct || 0);

    return {
      student,
      enrollments,
      payments,
      attendance: attRecords,
      attendanceSummary: {
        totalClasses,
        present,
        late,
        absent,
        leave,
        percentage,
      },
      certificates,
      demoBookings,
    };
  } catch (e: any) {
    console.error("getStudentFullProfile error:", e);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 14. ADMIN DASHBOARD OVERVIEW AGGREGATE STATS
// ═══════════════════════════════════════════════════════════════════════

export async function getAdminDashboardOverview() {
  try {
    const supabase = createAdminClient();

    const [
      coursesRes,
      batchesRes,
      studentsRes,
      enrollmentsRes,
      demosRes,
      certsRes,
      paymentsRes,
    ] = await Promise.all([
      supabase.from("academy_courses").select("id, is_active"),
      supabase.from("academy_batches").select("id, status, total_seats, enrolled_seats"),
      supabase.from("academy_students").select("id, status"),
      supabase.from("academy_enrollments").select("id, status, payment_status, fee, discount, final_fee, amount_paid, remaining_amount, is_registration"),
      supabase.from("academy_demo_bookings").select("id, status"),
      supabase.from("academy_certificates").select("id, status, is_uploaded"),
      supabase.from("academy_payments").select("amount"),
    ]);

    const courses = coursesRes.data || [];
    const batches = batchesRes.data || [];
    const students = studentsRes.data || [];
    const enrollments = enrollmentsRes.data || [];
    const demos = demosRes.data || [];
    const certs = certsRes.data || [];
    const payments = paymentsRes.data || [];

    // Financial calculations
    let totalCollectedFees = 0;
    if (payments.length > 0) {
      totalCollectedFees = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    } else {
      totalCollectedFees = enrollments.reduce((acc, e) => acc + Number(e.amount_paid || 0), 0);
    }

    let remainingFees = 0;
    let pendingPaymentsCount = 0;

    enrollments.forEach(e => {
      if (e.status !== "cancelled") {
        const fee = Number(e.final_fee || e.fee || 0);
        const paid = Number(e.amount_paid || 0);
        const rem = Number(e.remaining_amount !== undefined ? e.remaining_amount : Math.max(0, fee - paid));
        if (rem > 0 || e.payment_status === "pending" || e.payment_status === "partial") {
          remainingFees += rem;
          pendingPaymentsCount++;
        }
      }
    });

    const totalCourses = courses.length;
    const activeBatches = batches.filter(b => b.status === "upcoming" || b.status === "ongoing").length;
    const totalStudents = students.length || enrollments.length;
    const activeStudents = students.filter(s => s.status === "active").length;
    const completedStudents = students.filter(s => s.status === "completed").length;

    const newRegistrations = enrollments.filter(e => e.is_registration || e.status === "pending").length;
    const pendingEnrollments = enrollments.filter(e => e.status === "pending").length;
    const freeDemoRequests = demos.filter(d => d.status === "pending").length;
    const certificatesIssued = certs.length;

    return {
      totalCourses,
      activeBatches,
      totalStudents,
      newRegistrations,
      pendingEnrollments,
      freeDemoRequests,
      activeStudents,
      completedStudents,
      pendingPaymentsCount,
      totalCollectedFees,
      remainingFees,
      certificatesIssued,
      totalDemos: demos.length,
      demosConverted: demos.filter(d => d.status === "converted").length,
    };
  } catch (err) {
    console.error("getAdminDashboardOverview error:", err);
    return {
      totalCourses: 0,
      activeBatches: 0,
      totalStudents: 0,
      newRegistrations: 0,
      pendingEnrollments: 0,
      freeDemoRequests: 0,
      activeStudents: 0,
      completedStudents: 0,
      pendingPaymentsCount: 0,
      totalCollectedFees: 0,
      remainingFees: 0,
      certificatesIssued: 0,
      totalDemos: 0,
      demosConverted: 0,
    };
  }
}
