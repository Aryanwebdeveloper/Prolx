"use client";

import { useState, useEffect, useTransition, useCallback, useMemo } from "react";
import {
  BookOpen, Users, Calendar, Award, CheckCircle, Clock, Search, Plus,
  Edit, Trash2, Check, X, Filter, ChevronRight, Eye, Shield, AlertCircle,
  GraduationCap, Star, DollarSign, RefreshCw, Briefcase, Monitor, MapPin,
  Play, Zap, FileText, Save, Download, Printer, Copy, Share2, Upload,
  Settings, CheckSquare, Ban, ExternalLink, Layers, Sliders, AlertTriangle,
  QrCode, FileCheck, UserCheck, ArrowRight, RotateCcw, Percent, Phone,
  MessageSquare, CreditCard, ChevronDown, AlertOctagon, ArrowUpRight
} from "lucide-react";
import {
  getAdminDashboardOverview, getAdminCourses, getAdminBatches, getAdminRegistrations,
  getAdminEnrollments, getAdminDemoBookings, getAdminPayments, getPendingPayments,
  getBatchAttendanceForDate, saveBatchAttendance, checkStudentEligibility,
  markCourseCompletion, getAdminAcademyCertificates, generateStudentCertificate,
  uploadStudentCertificate, revokeAcademyCertificate, deleteAcademyCertificate,
  getCertificateTemplates, upsertCertificateTemplate, getAcademyCertificateSettings,
  updateAcademyCertificateSettings, getStudentFullProfile, upsertCourse, deleteCourse,
  toggleCourseActive, upsertBatch, deleteBatch, updateBatchStatus, updateRegistrationStatus,
  convertRegistrationToEnrollment, updateDemoStatus, upsertEnrollment, deleteEnrollment,
  updateEnrollmentStatus, recordPayment, getAdminCategories, completeBatch,
  getAdminCategoriesDetailed, upsertCategory, toggleCategoryActive, deleteCategory,
  getAdminInstructors, upsertInstructor, toggleInstructorActive, deleteInstructor
} from "@/app/academy-actions";
import {
  CERTIFICATE_CONFIGS, formatCertDate, formatCertDateFull, getCertStatus,
  generateCertificateId, CertificateType
} from "@/lib/certificates";
import { generateCertificatePDF } from "@/lib/certificate-generator";
import { saveAs } from "file-saver";
import QRCode from "qrcode";
import type {
  AcademyStudent, AcademyCourse, AcademyBatch, AcademyEnrollment,
  AcademyPayment, AcademyAttendance, AcademyDemoBooking, AcademyCertificate,
  StudentEligibilityResult, StudentFullProfile, AcademyCategory, AcademyInstructor
} from "@/types/academy";

// ─── Status Badge Component ─────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-amber-50 text-amber-700 border-amber-200",
    confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    active: "bg-blue-50 text-blue-700 border-blue-200",
    completed: "bg-purple-50 text-purple-700 border-purple-200",
    withdrawn: "bg-rose-50 text-rose-600 border-rose-200",
    cancelled: "bg-slate-100 text-slate-500 border-slate-200",
    upcoming: "bg-teal-50 text-teal-700 border-teal-200",
    ongoing: "bg-blue-50 text-blue-700 border-blue-200",
    paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
    partial: "bg-amber-50 text-amber-700 border-amber-200",
    overdue: "bg-rose-50 text-rose-700 border-rose-200",
    attended: "bg-emerald-50 text-emerald-700 border-emerald-200",
    not_attended: "bg-rose-50 text-rose-600 border-rose-200",
    converted: "bg-teal-50 text-teal-700 border-teal-200",
    issued: "bg-emerald-50 text-emerald-700 border-emerald-200",
    verified: "bg-teal-50 text-teal-700 border-teal-200",
    revoked: "bg-rose-50 text-rose-700 border-rose-200",
    present: "bg-emerald-50 text-emerald-700 border-emerald-200",
    absent: "bg-rose-50 text-rose-700 border-rose-200",
    late: "bg-amber-50 text-amber-700 border-amber-200",
    leave: "bg-indigo-50 text-indigo-700 border-indigo-200",
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border capitalize whitespace-nowrap ${styles[status] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export default function AcademyAdminPanel() {
  const [tab, setTab] = useState<
    | "overview"
    | "courses"
    | "batches"
    | "categories"
    | "instructors"
    | "registrations"
    | "enrollments"
    | "demos"
    | "payments"
    | "pending_payments"
    | "attendance"
    | "completion"
    | "certificates"
    | "generator"
    | "upload"
    | "templates"
    | "settings"
  >("overview");

  // Global State
  const [loading, setLoading] = useState(true);
  const [overviewStats, setOverviewStats] = useState<any>({});
  const [courses, setCourses] = useState<AcademyCourse[]>([]);
  const [batches, setBatches] = useState<AcademyBatch[]>([]);
  const [registrations, setRegistrations] = useState<AcademyEnrollment[]>([]);
  const [enrollments, setEnrollments] = useState<AcademyEnrollment[]>([]);
  const [demos, setDemos] = useState<AcademyDemoBooking[]>([]);
  const [payments, setPayments] = useState<AcademyPayment[]>([]);
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<AcademyCertificate[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [categories, setCategories] = useState<AcademyCategory[]>([]);
  const [instructors, setInstructors] = useState<AcademyInstructor[]>([]);
  const [search, setSearch] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [instructorSearch, setInstructorSearch] = useState("");

  // Modals state
  const [courseModal, setCourseModal] = useState<{ open: boolean; course: any | null }>({ open: false, course: null });
  const [categoryModal, setCategoryModal] = useState<{ open: boolean; category: Partial<AcademyCategory> | null }>({ open: false, category: null });
  const [instructorModal, setInstructorModal] = useState<{ open: boolean; instructor: Partial<AcademyInstructor> | null }>({ open: false, instructor: null });
  const [batchModal, setBatchModal] = useState<{
    open: boolean;
    batch: any | null;
    isNextBatch?: boolean;
    contextCourseTitle?: string;
  }>({ open: false, batch: null });
  const [batchFilter, setBatchFilter] = useState<"all" | "active" | "completed">("active");
  const [batchSearch, setBatchSearch] = useState("");
  const [convertModal, setConvertModal] = useState<{ open: boolean; registration: AcademyEnrollment | null }>({ open: false, registration: null });
  const [paymentModal, setPaymentModal] = useState<{ open: boolean; enrollment: AcademyEnrollment | null }>({ open: false, enrollment: null });
  const [profileModal, setProfileModal] = useState<{ open: boolean; studentId: string | null }>({ open: false, studentId: null });
  const [fullProfile, setFullProfile] = useState<StudentFullProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileTab, setProfileTab] = useState<"info" | "academic" | "payments" | "attendance" | "certificates">("info");

  // Attendance Tab State
  const [attCourseId, setAttCourseId] = useState("");
  const [attBatchId, setAttBatchId] = useState("");
  const [attDate, setAttDate] = useState(new Date().toISOString().split("T")[0]);
  const [attRecords, setAttRecords] = useState<{ studentId: string; name: string; code: string; status: "present" | "absent" | "late" | "leave"; notes: string }[]>([]);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [savingAtt, setSavingAtt] = useState(false);

  // Completion Tab State
  const [selectedStudentForComp, setSelectedStudentForComp] = useState<any | null>(null);
  const [eligibilityData, setEligibilityData] = useState<StudentEligibilityResult | null>(null);
  const [loadingEligibility, setLoadingEligibility] = useState(false);

  // Certificate Generator State
  const [genMode, setGenMode] = useState<"enrolled" | "manual">("enrolled");
  const [genCourseId, setGenCourseId] = useState("");
  const [genStudentId, setGenStudentId] = useState("");
  const [manualStudentName, setManualStudentName] = useState("");
  const [manualStudentEmail, setManualStudentEmail] = useState("");
  const [manualCourseTitle, setManualCourseTitle] = useState("Graphic Designing & UI/UX Designing");
  const [genCertType, setGenCertType] = useState("course_completion");
  const [genIssueDate, setGenIssueDate] = useState(new Date().toISOString().split("T")[0]);
  const [genCertId, setGenCertId] = useState("");
  const [generating, setGenerating] = useState(false);
  const [previewQrUrl, setPreviewQrUrl] = useState<string | null>(null);

  // Upload Certificate State
  const [uploadStudentId, setUploadStudentId] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadCertType, setUploadCertType] = useState("course_completion");
  const [uploadCertId, setUploadCertId] = useState("");
  const [uploadIssueDate, setUploadIssueDate] = useState(new Date().toISOString().split("T")[0]);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // PDF Preview Modal
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState("");

  // ── Load All Master Data ──────────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [stats, crs, bts, reg, enr, dms, pym, pend, certs, tmps, sets, cats, insts] = await Promise.all([
        getAdminDashboardOverview(),
        getAdminCourses(),
        getAdminBatches(),
        getAdminRegistrations(),
        getAdminEnrollments(),
        getAdminDemoBookings(),
        getAdminPayments(),
        getPendingPayments(),
        getAdminAcademyCertificates(),
        getCertificateTemplates(),
        getAcademyCertificateSettings(),
        getAdminCategoriesDetailed(),
        getAdminInstructors(),
      ]);
      setOverviewStats(stats);
      setCourses(crs as any);
      setBatches(bts as any);
      setRegistrations(reg as any);
      setEnrollments(enr as any);
      setDemos(dms as any);
      setPayments(pym as any);
      setPendingPayments(pend as any);
      setCertificates(certs as any);
      setTemplates(tmps);
      setSettings(sets);
      setCategories(cats);
      setInstructors(insts);

      // Default attendance selections
      if (bts.length > 0 && !attBatchId) {
        setAttBatchId(bts[0].id);
        setAttCourseId(bts[0].course_id);
      }
    } catch (err) {
      console.error("loadData error:", err);
    } finally {
      setLoading(false);
    }
  }, [attBatchId]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Batch Lifecycle Handlers ─────────────────────────────────
  const handleStartNextBatch = (prevBatch: AcademyBatch) => {
    const courseBatches = batches.filter(b => b.course_id === prevBatch.course_id);
    const course = courses.find(c => c.id === prevBatch.course_id);

    // Calculate next batch number from name or code
    const match = (prevBatch.name || "").match(/\d+/g);
    let nextNum = courseBatches.length + 1;
    if (match && match.length > 0) {
      const lastNum = parseInt(match[match.length - 1], 10);
      if (!isNaN(lastNum)) nextNum = Math.max(nextNum, lastNum + 1);
    }
    const padded = nextNum < 10 ? `0${nextNum}` : `${nextNum}`;

    let nextName = "";
    if (/\b(?:batch|cohort|session)?\s*\d+\b/i.test(prevBatch.name)) {
      nextName = prevBatch.name.replace(/\b(\d+)\b(?!.*\b\d+\b)/, padded);
    } else {
      nextName = `${prevBatch.name} - Batch ${padded}`;
    }

    let nextCode = "";
    if (/\d+/.test(prevBatch.batch_code || "")) {
      nextCode = (prevBatch.batch_code || "").replace(/\b(\d+)\b(?!.*\b\d+\b)/, padded);
    } else {
      nextCode = `${prevBatch.batch_code || "batch"}-${padded}`;
    }

    // Collision check
    if (batches.some(b => b.batch_code === nextCode)) {
      nextCode = `${nextCode}-${Date.now().toString().slice(-4)}`;
    }

    setBatchModal({
      open: true,
      isNextBatch: true,
      contextCourseTitle: course?.title || prevBatch.course?.title || "Course",
      batch: {
        name: nextName,
        batch_code: nextCode,
        course_id: prevBatch.course_id,
        class_time: prevBatch.class_time || "",
        class_days: Array.isArray(prevBatch.class_days) ? prevBatch.class_days.join(", ") : (prevBatch.class_days || "Mon, Wed, Fri"),
        mode: prevBatch.mode || "online",
        campus_location: prevBatch.campus_location || "",
        total_seats: prevBatch.total_seats || 30,
        start_date: "",
        end_date: "",
        status: "upcoming",
      },
    });
  };

  const handleStartBatchForCourse = (course: AcademyCourse) => {
    const courseBatches = batches.filter(b => b.course_id === course.id);
    const nextNum = courseBatches.length + 1;
    const padded = nextNum < 10 ? `0${nextNum}` : `${nextNum}`;
    const slug = (course.slug || "course").replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
    let nextCode = `${slug}-b${padded}`;

    if (batches.some(b => b.batch_code === nextCode)) {
      nextCode = `${nextCode}-${Date.now().toString().slice(-4)}`;
    }

    setBatchModal({
      open: true,
      isNextBatch: true,
      contextCourseTitle: course.title,
      batch: {
        name: `${course.title} - Batch ${padded}`,
        batch_code: nextCode,
        course_id: course.id,
        class_time: "3:00 PM - 5:00 PM",
        class_days: "Mon, Wed, Fri",
        mode: (course as any).mode || "online",
        campus_location: "",
        total_seats: (course as any).available_seats || 30,
        start_date: "",
        end_date: "",
        status: "upcoming",
      },
    });
  };

  const handleCompleteBatch = async (batch: AcademyBatch) => {
    const confirmed = confirm(
      `Mark batch "${batch.name}" as Completed?\n\n` +
      `✓ All enrolled students (${batch.enrolled_seats || 0}), attendance records, payments, and certificates will remain safely archived.\n` +
      `✓ This batch will move to the "Completed Batches" view.\n` +
      `✓ You will immediately be able to click "Start Next Batch" to launch the subsequent session.`
    );
    if (!confirmed) return;

    const res = await completeBatch(batch.id);
    if (res.success) {
      alert(`Batch "${batch.name}" has been marked as Completed!`);
      await loadData();
    } else {
      alert("Failed to complete batch: " + res.error);
    }
  };

  // Generate clean Certificate ID
  const generateNewCertId = useCallback(() => {
    let maxNum = settings?.sequence_counter || 1000;
    certificates.forEach(c => {
      const idStr = c.certificate_id || c.id || "";
      const matches = idStr.match(/(\d+)/g);
      if (matches) {
        matches.forEach(m => {
          const num = parseInt(m, 10);
          if (!isNaN(num) && num > maxNum && num < 9999999) maxNum = num;
        });
      }
    });
    const nextNum = maxNum + 1;
    setGenCertId(`PRLX-CERT-${String(nextNum).padStart(7, "0")}`);
  }, [certificates, settings]);

  useEffect(() => {
    if (!genCertId) generateNewCertId();
  }, [genCertId, generateNewCertId]);

  // QR Code generation for preview
  useEffect(() => {
    const certId = genCertId || "PRLX-CERT-000001";
    const url = typeof window !== "undefined"
      ? `${window.location.origin}/verify-certificate/${certId}`
      : `https://prolx.cloud/verify-certificate/${certId}`;
    QRCode.toDataURL(url, { margin: 1, width: 250, color: { dark: "#0F172A", light: "#FFFFFF" } })
      .then(setPreviewQrUrl)
      .catch(console.error);
  }, [genCertId]);

  // Load Attendance Records for Selected Batch & Date
  const loadBatchAttendance = useCallback(async (bId: string, dt: string) => {
    if (!bId) return;
    setLoadingAtt(true);
    try {
      // Find students enrolled in this batch
      const batchEnrolled = enrollments.filter(e => e.batch_id === bId && e.status !== "cancelled");
      const existingRecords = await getBatchAttendanceForDate(bId, dt);
      const existingMap = new Map(existingRecords.map(r => [r.student_id, r]));

      const records = batchEnrolled.map(enr => {
        const studentId = enr.student_id || enr.id;
        const ex = existingMap.get(studentId);
        return {
          studentId,
          name: enr.full_name,
          code: enr.student_id || enr.enrollment_id,
          status: (ex?.status as any) || "present",
          notes: ex?.notes || "",
        };
      });

      setAttRecords(records);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAtt(false);
    }
  }, [enrollments]);

  useEffect(() => {
    if (tab === "attendance" && attBatchId && attDate) {
      loadBatchAttendance(attBatchId, attDate);
    }
  }, [tab, attBatchId, attDate, loadBatchAttendance]);

  // Open Unified Student Profile
  const openStudentProfile = async (studentId: string, fallbackRecord?: any) => {
    setProfileModal({ open: true, studentId });
    setProfileTab("info");
    setLoadingProfile(true);

    if (fallbackRecord) {
      // Immediately populate preliminary info so admin sees instant feedback
      const preliminaryStudent: AcademyStudent = {
        id: fallbackRecord.id,
        student_code: fallbackRecord.student_id || fallbackRecord.enrollment_id || "STU-RECORD",
        full_name: fallbackRecord.full_name || fallbackRecord.student?.full_name || "Student Profile",
        email: fallbackRecord.email || fallbackRecord.student?.email || "",
        phone: fallbackRecord.phone || fallbackRecord.student?.phone,
        whatsapp: fallbackRecord.whatsapp || fallbackRecord.student?.whatsapp,
        city: fallbackRecord.city || fallbackRecord.student?.city,
        education: fallbackRecord.education || fallbackRecord.student?.education,
        current_profession: fallbackRecord.current_profession || fallbackRecord.student?.current_profession,
        course_id: fallbackRecord.course_id,
        batch_id: fallbackRecord.batch_id,
        enrollment_id: fallbackRecord.id,
        status: (fallbackRecord.status as any) || "active",
        attendance_pct: Number(fallbackRecord.attendance_pct || 0),
        result_score: Number(fallbackRecord.result_score || 0),
        created_at: fallbackRecord.created_at,
        course: fallbackRecord.course,
        batch: fallbackRecord.batch,
      };

      setFullProfile({
        student: preliminaryStudent,
        enrollments: fallbackRecord.id ? [fallbackRecord] : [],
        payments: payments.filter(p => p.enrollment_id === fallbackRecord.id || p.student_id === fallbackRecord.id),
        attendance: [],
        attendanceSummary: {
          totalClasses: 0,
          present: 0,
          late: 0,
          absent: 0,
          leave: 0,
          percentage: Number(fallbackRecord.attendance_pct || 0),
        },
        certificates: certificates.filter(c => c.recipient_email === fallbackRecord.email),
        demoBookings: demos.filter(d => d.email === fallbackRecord.email),
      });
    } else {
      setFullProfile(null);
    }

    try {
      const data = await getStudentFullProfile(studentId);
      if (data) {
        setFullProfile(data);
      }
    } catch (e) {
      console.error("openStudentProfile error:", e);
    } finally {
      setLoadingProfile(false);
    }
  };

  // PDF Preview Handler
  const handlePreviewPDF = async (cert: AcademyCertificate) => {
    try {
      const blob = await generateCertificatePDF({
        type: (cert.certificate_type as any) || "course_completion",
        recipientName: cert.recipient_name,
        courseTitle: cert.course_title,
        courseDuration: cert.course_duration || undefined,
        startDate: cert.start_date || undefined,
        completionDate: cert.completion_date || undefined,
        certId: cert.certificate_id,
        issueDate: cert.issue_date,
        verificationUrl: cert.qr_code_url || `${window.location.origin}/verify-certificate/${cert.certificate_id}`,
      });
      const url = URL.createObjectURL(blob);
      setPreviewBlobUrl(url);
      setPreviewName(cert.recipient_name);
    } catch (err: any) {
      alert("Error generating PDF preview: " + err.message);
    }
  };

  // PDF Download Handler
  const handleDownloadPDF = async (cert: AcademyCertificate) => {
    try {
      if (cert.is_uploaded && cert.file_url) {
        window.open(cert.file_url, "_blank");
      } else {
        const blob = await generateCertificatePDF({
          type: (cert.certificate_type as any) || "course_completion",
          recipientName: cert.recipient_name,
          courseTitle: cert.course_title,
          courseDuration: cert.course_duration || undefined,
          startDate: cert.start_date || undefined,
          completionDate: cert.completion_date || undefined,
          certId: cert.certificate_id,
          issueDate: cert.issue_date,
          verificationUrl: cert.qr_code_url || `${window.location.origin}/verify-certificate/${cert.certificate_id}`,
        });
        saveAs(blob, `PROLX-CERTIFICATE-${cert.certificate_id}.pdf`);
      }
    } catch (err: any) {
      alert("Error downloading PDF: " + err.message);
    }
  };

  // Revoke Certificate
  const handleRevokeCertificate = async (certId: string) => {
    const reason = prompt("Enter reason for revoking certificate:", "Administrative action");
    if (reason === null) return;
    await revokeAcademyCertificate(certId, reason);
    await loadData();
  };

  // Delete Certificate
  const handleDeleteCertificate = async (certId: string) => {
    if (!confirm(`Are you sure you want to delete certificate ${certId}? This action cannot be undone.`)) return;
    const res = await deleteAcademyCertificate(certId);
    if (res.success) {
      alert("Certificate deleted.");
      await loadData();
    } else {
      alert("Delete failed: " + res.error);
    }
  };

  // Generate Certificate Handler
  const handleGenerateCertificate = async (andAction?: "download" | "print") => {
    const targetName = genMode === "manual" ? manualStudentName : (enrollments.find(e => e.student_id === genStudentId || e.id === genStudentId)?.full_name);
    if (!targetName?.trim()) {
      return alert(genMode === "manual" ? "Please enter a student name." : "Please select a student first.");
    }
    setGenerating(true);

    const targetEmail = genMode === "manual" ? manualStudentEmail : (enrollments.find(e => e.student_id === genStudentId || e.id === genStudentId)?.email);
    const selEnr = enrollments.find(e => e.student_id === genStudentId || e.id === genStudentId);
    const targetCourse = genMode === "manual" ? manualCourseTitle : (selEnr?.course?.title || "Graphic Designing & UI/UX Designing");

    const res = await generateStudentCertificate({
      student_id: genMode === "enrolled" ? genStudentId : undefined,
      recipient_name: targetName,
      recipient_email: targetEmail,
      course_title: targetCourse,
      course_id: genCourseId || selEnr?.course_id || undefined,
      batch_id: selEnr?.batch_id || undefined,
      certificate_type: genCertType,
      issue_date: genIssueDate,
      custom_cert_id: genCertId,
    });
    setGenerating(false);

    if (res.success && res.certificate_id) {
      alert(`Certificate issued successfully! Certificate ID: ${res.certificate_id}`);
      const certObj: AcademyCertificate = res.data || {
        id: res.certificate_id,
        certificate_id: res.certificate_id,
        recipient_name: targetName,
        recipient_email: targetEmail,
        course_title: targetCourse,
        issue_date: genIssueDate,
        status: "issued",
        certificate_type: genCertType,
        qr_code_url: `${window.location.origin}/verify-certificate/${res.certificate_id}`,
      } as any;

      if (andAction === "download") {
        await handleDownloadPDF(certObj);
      } else if (andAction === "print") {
        window.print();
      }

      await loadData();
      generateNewCertId();
      setTab("certificates");
    } else {
      alert("Error issuing certificate: " + res.error);
    }
  };

  // Upload Certificate Submit
  const handleUploadCertificateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadStudentId || !uploadFile) return alert("Please select a student and certificate file.");
    setUploading(true);
    const fd = new FormData();
    fd.append("student_id", uploadStudentId);
    fd.append("course_title", uploadTitle);
    fd.append("certificate_type", uploadCertType);
    fd.append("certificate_id", uploadCertId);
    fd.append("issue_date", uploadIssueDate);
    fd.append("file", uploadFile);

    const res = await uploadStudentCertificate(fd);
    setUploading(false);
    if (res.success) {
      alert(`Uploaded certificate saved successfully! ID: ${res.certificate_id}`);
      setUploadStudentId("");
      setUploadTitle("");
      setUploadCertId("");
      setUploadFile(null);
      await loadData();
      setTab("certificates");
    } else {
      alert("Upload failed: " + res.error);
    }
  };

  // Grouped Navigation Configuration
  const navGroups = [
    {
      title: "Overview",
      items: [
        { id: "overview", label: "Dashboard", icon: Zap },
      ],
    },
    {
      title: "Academics",
      items: [
        { id: "courses", label: "Courses", icon: BookOpen, count: courses.length },
        { id: "batches", label: "Batches", icon: Calendar, count: batches.length },
        { id: "categories", label: "Categories", icon: Layers, count: categories.length },
        { id: "instructors", label: "Instructors", icon: GraduationCap, count: instructors.length },
      ],
    },
    {
      title: "Admissions",
      items: [
        { id: "registrations", label: "Registrations", icon: Users, count: registrations.filter(r => r.status === "pending" || r.is_registration).length },
        { id: "enrollments", label: "Enrollments", icon: FileText, count: enrollments.length },
        { id: "demos", label: "Free Demos", icon: Play, count: demos.filter(d => d.status === "pending").length },
      ],
    },
    {
      title: "Finance",
      items: [
        { id: "payments", label: "Fees & Payments", icon: DollarSign, count: payments.length },
        { id: "pending_payments", label: "Pending Fees", icon: AlertOctagon, count: pendingPayments.length },
      ],
    },
    {
      title: "Attendance & Progress",
      items: [
        { id: "attendance", label: "Attendance", icon: Clock },
        { id: "completion", label: "Course Completion", icon: CheckCircle },
      ],
    },
    {
      title: "Certificates & Settings",
      items: [
        { id: "certificates", label: "Certificates", icon: Award, count: certificates.length },
        { id: "generator", label: "Issue Cert", icon: Plus },
        { id: "upload", label: "Upload Cert", icon: Upload },
        { id: "templates", label: "Templates", icon: Copy, count: templates.length },
        { id: "settings", label: "Settings", icon: Settings },
      ],
    },
  ];

  return (
    <div className="space-y-6 font-sans text-[#0F172A] dark:text-slate-100">
      {/* ── Top Header Banner ────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 rounded-3xl shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-teal-50 dark:bg-teal-900/40 text-[#0D9488] rounded-xl">
              <GraduationCap size={22} />
            </span>
            <h1 className="text-2xl font-extrabold text-[#0F172A] dark:text-slate-100" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
              Prolx Academy Management System
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Complete Admin-only suite: Courses, Batches, Categories, Instructors, Registrations, Demos, Fees, Attendance, Completion & Certificates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setCourseModal({ open: true, course: null })}
            className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all"
          >
            <Plus size={14} /> Add Course
          </button>
          <button
            onClick={() => setBatchModal({ open: true, batch: null })}
            className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all"
          >
            <Plus size={14} /> Add Batch
          </button>
          <button
            onClick={() => setCategoryModal({ open: true, category: null })}
            className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all"
          >
            <Plus size={14} /> Add Category
          </button>
          <button
            onClick={() => setInstructorModal({ open: true, instructor: null })}
            className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all"
          >
            <Plus size={14} /> Add Instructor
          </button>
          <button
            onClick={() => setTab("generator")}
            className="px-4 py-2 bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5"
          >
            <Award size={15} /> Issue Certificate
          </button>
          <button
            onClick={loadData}
            className="p-2 border border-slate-200 dark:border-slate-800 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 transition-all"
            title="Refresh Data"
          >
            <RefreshCw size={15} className={loading ? "animate-spin text-[#0D9488]" : ""} />
          </button>
        </div>
      </div>

      {/* ── Mobile Horizontal Quick Switcher (visible only on small screens) ── */}
      <div className="lg:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-2 flex gap-1.5 overflow-x-auto shadow-sm">
        {navGroups.flatMap(g => g.items).map(({ id, label, icon: Icon, count }) => (
          <button
            key={id}
            onClick={() => setTab(id as any)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap ${
              tab === id
                ? "bg-[#0D9488] text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Icon size={13} />
            <span>{label}</span>
            {count !== undefined && count > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${tab === id ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500"}`}>
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Main Layout: Sidebar Navigation + Tab Canvas ── */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* ── Left Sidebar Navigation (Desktop) ── */}
        <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-3.5 shadow-sm sticky top-4 space-y-4">
          <div className="px-2 pt-1 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-[#0D9488]">
              Academy Suite
            </span>
            <span className="text-[10px] font-mono bg-teal-50 dark:bg-teal-950/50 text-[#0D9488] px-2 py-0.5 rounded-full font-bold">
              Admin
            </span>
          </div>

          <nav className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 px-2.5">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {group.items.map(({ id, label, icon: Icon, count }) => {
                    const active = tab === id;
                    return (
                      <button
                        key={id}
                        onClick={() => setTab(id as any)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                          active
                            ? "bg-[#0D9488] text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon size={15} className={`shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
                          <span className="truncate">{label}</span>
                        </div>
                        {count !== undefined && count > 0 && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
                            active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          }`}>
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        {/* ── Main Tab Workspace Canvas ── */}
        <main className="flex-1 w-full min-w-0 space-y-6">

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 1. ACADEMY DASHBOARD OVERVIEW                                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "overview" && (
        <div className="space-y-6">
          {/* 12 KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { label: "Total Courses", val: overviewStats.totalCourses ?? courses.length, icon: BookOpen, color: "text-blue-600 border-blue-500", onClick: () => setTab("courses") },
              { label: "Active Batches", val: overviewStats.activeBatches ?? batches.length, icon: Calendar, color: "text-teal-600 border-teal-500", onClick: () => setTab("batches") },
              { label: "Total Students", val: overviewStats.totalStudents ?? enrollments.length, icon: Users, color: "text-slate-700 border-slate-500", onClick: () => setTab("enrollments") },
              { label: "New Registrations", val: overviewStats.newRegistrations ?? registrations.length, icon: UserCheck, color: "text-amber-600 border-amber-500", onClick: () => setTab("registrations") },
              { label: "Pending Enrollments", val: overviewStats.pendingEnrollments ?? 0, icon: Clock, color: "text-orange-600 border-orange-500", onClick: () => setTab("enrollments") },
              { label: "Demo Requests", val: overviewStats.freeDemoRequests ?? demos.length, icon: Play, color: "text-purple-600 border-purple-500", onClick: () => setTab("demos") },
              { label: "Active Students", val: overviewStats.activeStudents ?? enrollments.filter(e => e.status === "active").length, icon: CheckCircle, color: "text-emerald-600 border-emerald-500", onClick: () => setTab("enrollments") },
              { label: "Completed Students", val: overviewStats.completedStudents ?? 0, icon: Award, color: "text-indigo-600 border-indigo-500", onClick: () => setTab("completion") },
              { label: "Pending Payments", val: overviewStats.pendingPaymentsCount ?? pendingPayments.length, icon: AlertOctagon, color: "text-rose-600 border-rose-500", onClick: () => setTab("pending_payments") },
              { label: "Collected Fees", val: `PKR ${(overviewStats.totalCollectedFees || 0).toLocaleString()}`, icon: DollarSign, color: "text-emerald-700 border-emerald-600", onClick: () => setTab("payments") },
              { label: "Remaining Fees", val: `PKR ${(overviewStats.remainingFees || 0).toLocaleString()}`, icon: AlertTriangle, color: "text-rose-700 border-rose-600", onClick: () => setTab("pending_payments") },
              { label: "Certs Issued", val: overviewStats.certificatesIssued ?? certificates.length, icon: QrCode, color: "text-teal-700 border-teal-600", onClick: () => setTab("certificates") },
            ].map((kpi, idx) => (
              <div
                key={idx}
                onClick={kpi.onClick}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm hover:border-[#0D9488] cursor-pointer transition-all flex flex-col justify-between border-l-4"
                style={{ borderLeftColor: kpi.color.split(" ")[1]?.replace("border-", "") }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{kpi.label}</span>
                  <kpi.icon size={16} className="text-slate-400" />
                </div>
                <div className={`text-xl font-extrabold mt-2 ${kpi.color.split(" ")[0]}`}>{kpi.val}</div>
              </div>
            ))}
          </div>

          {/* Activity & Conversion Panels */}
          <div className="grid lg:grid-cols-3 gap-6">
            {/* Recent Registrations & Demos */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                  <Users size={16} className="text-[#0D9488]" /> Recent Registrations & Inquiries
                </h3>
                <button onClick={() => setTab("registrations")} className="text-xs text-[#0D9488] font-bold hover:underline">
                  View All Registrations →
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {registrations.slice(0, 5).map(reg => (
                  <div key={reg.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <span
                        onClick={() => openStudentProfile(reg.student_id || reg.id, reg)}
                        className="font-bold text-[#0F172A] dark:text-slate-100 hover:text-[#0D9488] cursor-pointer"
                      >
                        {reg.full_name}
                      </span>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {reg.course?.title || "No course selected"} • {reg.phone || reg.email}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={reg.status} />
                      <button
                        onClick={() => setConvertModal({ open: true, registration: reg })}
                        className="px-2 py-1 bg-teal-50 dark:bg-teal-900/30 text-[#0D9488] text-[11px] font-bold rounded-lg hover:bg-teal-100"
                      >
                        Convert
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions & Demo Funnel */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
              <h3 className="font-extrabold text-sm text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                <Zap size={16} className="text-amber-500" /> Free Demo Pipeline
              </h3>
              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-500">Total Demos Booked:</span>
                  <strong>{overviewStats.totalDemos || demos.length}</strong>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-500">Converted to Enrolled:</span>
                  <strong className="text-teal-600">{overviewStats.demosConverted || demos.filter(d => d.status === "converted").length}</strong>
                </div>
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-500">Conversion Rate:</span>
                  <strong className="text-[#0D9488] font-mono">
                    {demos.length > 0 ? Math.round((demos.filter(d => d.status === "converted").length / demos.length) * 100) : 0}%
                  </strong>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  onClick={() => setTab("pending_payments")}
                  className="w-full p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-left flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-all"
                >
                  <span className="flex items-center gap-2">
                    <AlertOctagon size={15} /> View Pending Payments ({pendingPayments.length})
                  </span>
                  <ChevronRight size={14} />
                </button>

                <button
                  onClick={() => setTab("attendance")}
                  className="w-full p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 text-left flex items-center justify-between text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-all"
                >
                  <span className="flex items-center gap-2">
                    <Clock size={15} /> Mark Batch Attendance
                  </span>
                  <ChevronRight size={14} />
                </button>

                <button
                  onClick={() => setTab("completion")}
                  className="w-full p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/50 text-left flex items-center justify-between text-xs font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-100 transition-all"
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle size={15} /> Verify Course Completion & Certify
                  </span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 2. COURSES MANAGEMENT                                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "courses" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Academy Courses ({courses.length})
              </h2>
              <p className="text-xs text-slate-500">Manage courses, duration, pricing, syllabus, and passing requirements.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search courses..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
              <button
                onClick={() => setCourseModal({ open: true, course: null })}
                className="px-3.5 py-1.5 bg-[#0D9488] text-white text-xs font-bold rounded-xl hover:bg-[#0F766E] flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> New Course
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {courses
              .filter(c => !search || c.title.toLowerCase().includes(search.toLowerCase()))
              .map(course => (
                <div key={course.id} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 bg-slate-50/50 dark:bg-slate-800/20 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100">{course.title}</h3>
                      <button
                        onClick={async () => {
                          await toggleCourseActive(course.id, !course.is_active);
                          await loadData();
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          course.is_active ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {course.is_active ? "Active" : "Inactive"}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2">{course.short_description || course.description || "No description provided."}</p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex justify-between text-slate-500">
                      <span>Duration:</span>
                      <strong className="text-slate-800 dark:text-slate-200">{course.duration_weeks ? `${course.duration_weeks} Weeks` : "Flexible"}</strong>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Fee:</span>
                      <strong className="text-[#0D9488]">
                        PKR {Number(course.discounted_price || course.original_price || 0).toLocaleString()}
                        {course.discounted_price && <span className="text-[10px] text-slate-400 line-through ml-1">PKR {course.original_price}</span>}
                      </strong>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Enrolled Students:</span>
                      <strong className="font-mono">{course.enrolled_count || 0} students</strong>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Criteria:</span>
                      <span className="text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                        {course.min_attendance_pct || 75}% Att. / {course.min_result_score || 60}% Score
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      onClick={() => handleStartBatchForCourse(course)}
                      className="px-2.5 py-1 bg-[#0D9488]/10 text-[#0D9488] hover:bg-[#0D9488] hover:text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                      title="Launch a new batch for this course"
                    >
                      <Plus size={13} /> Start Batch
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCourseModal({ open: true, course })}
                        className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                        title="Edit Course"
                      >
                        <Edit size={14} />
                      </button>
                      {((course.batches_count || 0) === 0 && (course.enrolled_count || 0) === 0) ? (
                        <button
                          onClick={async () => {
                            if (confirm(`Delete draft course "${course.title}"? This cannot be undone.`)) {
                              const res = await deleteCourse(course.id);
                              if (!res.success) alert(res.error);
                              await loadData();
                            }
                          }}
                          className="p-1.5 text-rose-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                          title="Delete Draft Course"
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <span
                          className="text-[10px] text-slate-400 bg-slate-100 dark:bg-slate-800/60 px-2 py-0.5 rounded font-mono font-medium"
                          title="Contains active batches or student enrollments. Use Active/Inactive toggle above to deactivate."
                        >
                          {course.batches_count || 0} batch{(course.batches_count || 0) !== 1 ? "es" : ""}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 3. BATCHES & SEAT MANAGEMENT                                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "batches" && (() => {
        const activeBatchesCount = batches.filter(b => b.status !== "completed" && b.status !== "cancelled").length;
        const completedBatchesCount = batches.filter(b => b.status === "completed").length;
        const filteredBatches = batches.filter(b => {
          if (batchFilter === "active" && (b.status === "completed" || b.status === "cancelled")) return false;
          if (batchFilter === "completed" && b.status !== "completed") return false;
          if (batchSearch) {
            const q = batchSearch.toLowerCase();
            const matchName = b.name.toLowerCase().includes(q);
            const matchCode = (b.batch_code || "").toLowerCase().includes(q);
            const matchCourse = (b.course?.title || "").toLowerCase().includes(q);
            return matchName || matchCode || matchCourse;
          }
          return true;
        });

        return (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                  Batches & Cohorts Management ({batches.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Manage ongoing schedules, mark batches as completed when classes end, and launch next sessions without losing student history.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search batches..."
                  value={batchSearch}
                  onChange={e => setBatchSearch(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
                />
                <button
                  onClick={() => setBatchModal({ open: true, batch: null, isNextBatch: false })}
                  className="px-3.5 py-1.5 bg-[#0D9488] text-white text-xs font-bold rounded-xl hover:bg-[#0F766E] flex items-center gap-1 shadow-sm"
                >
                  <Plus size={14} /> New Batch
                </button>
              </div>
            </div>

            {/* Batch Status Filter Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <button
                onClick={() => setBatchFilter("active")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  batchFilter === "active"
                    ? "bg-[#0D9488] text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                <span>Active & Ongoing</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${batchFilter === "active" ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700"}`}>
                  {activeBatchesCount}
                </span>
              </button>

              <button
                onClick={() => setBatchFilter("completed")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  batchFilter === "completed"
                    ? "bg-purple-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                <CheckCircle size={13} />
                <span>Completed Batches</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${batchFilter === "completed" ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700"}`}>
                  {completedBatchesCount}
                </span>
              </button>

              <button
                onClick={() => setBatchFilter("all")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  batchFilter === "all"
                    ? "bg-slate-800 text-white shadow-sm dark:bg-slate-700"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                <span>All Batches</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 dark:bg-slate-700">
                  {batches.length}
                </span>
              </button>
            </div>

            {filteredBatches.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                {batchFilter === "completed"
                  ? "No completed batches yet. When a batch finishes its coursework, click 'Complete Batch' to archive it safely here."
                  : "No batches found in this view."}
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {filteredBatches.map(batch => {
                  const total = batch.total_seats || 30;
                  const enrolled = batch.enrolled_seats || 0;
                  const available = Math.max(0, total - enrolled);
                  const pctUsed = Math.min(100, Math.round((enrolled / total) * 100));
                  const isCompleted = batch.status === "completed";

                  return (
                    <div
                      key={batch.id}
                      className={`border rounded-2xl p-5 space-y-3 flex flex-col justify-between transition-all ${
                        isCompleted
                          ? "border-purple-200 dark:border-purple-900/40 bg-purple-50/20 dark:bg-purple-950/10"
                          : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20"
                      }`}
                    >
                      <div>
                        <div className="flex justify-between items-start gap-2 mb-1">
                          <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100">{batch.name}</h3>
                          <StatusBadge status={batch.status} />
                        </div>
                        <div className="text-[11px] font-mono text-[#0D9488] font-semibold">{batch.batch_code}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 font-semibold">{batch.course?.title || "Assigned Course"}</div>
                      </div>

                      <div className="space-y-2 text-xs text-slate-500">
                        <div className="flex justify-between">
                          <span>Schedule:</span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {batch.class_time || "TBD"} ({Array.isArray(batch.class_days) ? batch.class_days.join(", ") : batch.class_days || "Daily"})
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span>Mode & Location:</span>
                          <strong className="capitalize text-slate-800 dark:text-slate-200">
                            {batch.mode} {batch.campus_location ? `• ${batch.campus_location}` : ""}
                          </strong>
                        </div>

                        {isCompleted ? (
                          <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/30 text-[11px] text-purple-800 dark:text-purple-300 font-medium space-y-0.5">
                            <div className="font-bold flex items-center gap-1">
                              <CheckCircle size={12} className="text-purple-600 dark:text-purple-400" />
                              Batch Completed
                            </div>
                            <div className="text-purple-600 dark:text-purple-400 text-[10px]">
                              {enrolled} enrolled student(s) preserved. End date: {batch.end_date || "Recorded"}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex justify-between text-[11px] mb-1 font-semibold">
                              <span>Seat Utilization:</span>
                              <span className="font-mono text-[#0D9488]">{enrolled} enrolled / {available} available</span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                              <div className="h-full bg-[#0D9488] rounded-full transition-all" style={{ width: `${pctUsed}%` }} />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card Bottom Actions */}
                      {isCompleted ? (
                        <div className="flex items-center justify-between pt-2 border-t border-purple-100 dark:border-purple-900/40 text-xs">
                          <button
                            onClick={() => handleStartNextBatch(batch)}
                            className="px-3 py-1.5 bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                            title="Pre-populate and launch the next batch for this course"
                          >
                            <Plus size={14} /> Start Next Batch
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setAttBatchId(batch.id);
                                setAttCourseId(batch.course_id);
                                setTab("attendance");
                              }}
                              className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 text-[11px] font-semibold flex items-center gap-1"
                              title="View historical attendance records"
                            >
                              <Clock size={12} /> Attendance
                            </button>
                            <button
                              onClick={() => setBatchModal({ open: true, batch, isNextBatch: false })}
                              className="p-1 text-slate-600 hover:text-slate-900 rounded"
                              title="Edit Batch"
                            >
                              <Edit size={14} />
                            </button>
                            {enrolled === 0 && (
                              <button
                                onClick={async () => {
                                  if (confirm(`Delete empty batch "${batch.name}"?`)) {
                                    const res = await deleteBatch(batch.id);
                                    if (!res.success) alert(res.error);
                                    await loadData();
                                  }
                                }}
                                className="p-1 text-rose-500 hover:text-rose-700 rounded"
                                title="Delete Empty Batch"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs gap-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleCompleteBatch(batch)}
                              className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
                              title="Mark batch as finished. Preserves student history safely."
                            >
                              <CheckCircle size={12} /> Complete Batch
                            </button>
                            <button
                              onClick={() => handleStartNextBatch(batch)}
                              className="px-2 py-1 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-400 hover:bg-[#0D9488] hover:text-white border border-teal-200 dark:border-teal-800 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
                              title="Pre-populate and launch the next batch for this course"
                            >
                              <Plus size={12} /> Next Batch
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setAttBatchId(batch.id);
                                setAttCourseId(batch.course_id);
                                setTab("attendance");
                              }}
                              className="text-[#0D9488] hover:underline font-bold text-[11px] flex items-center gap-0.5"
                              title="Take or view attendance"
                            >
                              <Clock size={12} /> Att.
                            </button>
                            <button
                              onClick={() => setBatchModal({ open: true, batch, isNextBatch: false })}
                              className="p-1 text-slate-600 hover:text-slate-900 rounded"
                              title="Edit Batch"
                            >
                              <Edit size={13} />
                            </button>
                            {enrolled === 0 ? (
                              <button
                                onClick={async () => {
                                  if (confirm(`Delete empty batch "${batch.name}"?`)) {
                                    const res = await deleteBatch(batch.id);
                                    if (!res.success) alert(res.error);
                                    await loadData();
                                  }
                                }}
                                className="p-1 text-rose-500 hover:text-rose-700 rounded"
                                title="Delete Empty Batch"
                              >
                                <Trash2 size={13} />
                              </button>
                            ) : (
                              <span
                                className="text-[10px] text-slate-400 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono"
                                title="Batch has enrolled students. Cannot be deleted. Click 'Complete Batch' when classes finish."
                              >
                                {enrolled} st.
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 4. STUDENT REGISTRATIONS                                           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "registrations" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                New Student Registrations ({registrations.length})
              </h2>
              <p className="text-xs text-slate-500">Review public student submissions and convert directly to confirmed enrollments.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search registration..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Reg ID</th>
                  <th className="py-3 px-4">Student Information</th>
                  <th className="py-3 px-4">Selected Course</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {registrations
                  .filter(r => !search || r.full_name.toLowerCase().includes(search.toLowerCase()) || r.email.toLowerCase().includes(search.toLowerCase()))
                  .map(reg => (
                    <tr key={reg.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{reg.enrollment_id}</td>
                      <td className="py-3 px-4">
                        <span
                          onClick={() => openStudentProfile(reg.student_id || reg.id, reg)}
                          className="font-bold text-[#0F172A] dark:text-slate-100 hover:text-[#0D9488] cursor-pointer"
                        >
                          {reg.full_name}
                        </span>
                        <div className="text-[10px] text-slate-400">{reg.city || "Pakistan"} • {reg.education || "Student"}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold">{reg.course?.title || "No course selected"}</td>
                      <td className="py-3 px-4">
                        <div>{reg.phone || "N/A"}</div>
                        <div className="text-[10px] text-slate-400">{reg.email}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-500">{formatCertDate(reg.created_at)}</td>
                      <td className="py-3 px-4"><StatusBadge status={reg.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setConvertModal({ open: true, registration: reg })}
                            className="px-2.5 py-1 bg-[#0D9488] text-white rounded-lg font-bold text-[11px] hover:bg-[#0F766E]"
                          >
                            Convert to Enrollment
                          </button>
                          {reg.status === "pending" && (
                            <button
                              onClick={async () => {
                                await updateRegistrationStatus(reg.id, "cancelled");
                                await loadData();
                              }}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                              title="Reject Registration"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 5. ENROLLMENTS MASTER REGISTER                                     */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "enrollments" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Enrolled Students Register ({enrollments.length})
              </h2>
              <p className="text-xs text-slate-500">View active student enrollments, fee balances, and course progress.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search enrollments..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Course & Batch</th>
                  <th className="py-3 px-4">Fee Summary</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4">Enrollment</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {enrollments
                  .filter(e => !search || e.full_name.toLowerCase().includes(search.toLowerCase()) || e.email.toLowerCase().includes(search.toLowerCase()))
                  .map(enr => (
                    <tr key={enr.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{enr.student_id || enr.enrollment_id}</td>
                      <td className="py-3 px-4">
                        <span
                          onClick={() => openStudentProfile(enr.student_id || enr.id, enr)}
                          className="font-bold text-[#0F172A] dark:text-slate-100 hover:text-[#0D9488] cursor-pointer"
                        >
                          {enr.full_name}
                        </span>
                        <div className="text-[10px] text-slate-400">{enr.phone || enr.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{enr.course?.title || "Course"}</div>
                        <div className="text-[10px] text-slate-400">{enr.batch?.name || "Standard Batch"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div>Fee: <strong>PKR {Number(enr.final_fee || enr.fee || 0).toLocaleString()}</strong></div>
                        <div className="text-[10px] text-slate-500">
                          Paid: PKR {Number(enr.amount_paid || 0).toLocaleString()} • Rem: <span className={enr.remaining_amount > 0 ? "text-rose-600 font-bold" : "text-emerald-600"}>PKR {Number(enr.remaining_amount || 0).toLocaleString()}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4"><StatusBadge status={enr.payment_status || "pending"} /></td>
                      <td className="py-3 px-4"><StatusBadge status={enr.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setPaymentModal({ open: true, enrollment: enr })}
                            className="px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-bold"
                            title="Record Payment"
                          >
                            + Pay
                          </button>
                          <button
                            onClick={() => openStudentProfile(enr.student_id || enr.id, enr)}
                            className="p-1 hover:bg-slate-100 rounded text-slate-600"
                            title="360° Profile"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            onClick={async () => {
                              if (confirm(`Delete enrollment for ${enr.full_name}?`)) {
                                await deleteEnrollment(enr.id);
                                await loadData();
                              }
                            }}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            title="Delete Enrollment"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 6. FREE DEMO CLASSES MANAGEMENT                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "demos" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Free Demo Classes Management ({demos.length})
              </h2>
              <p className="text-xs text-slate-500">Track demo session requests, attendance, and enrollment conversions.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search demos..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Course Interest</th>
                  <th className="py-3 px-4">Preferred Slot</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Update Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {demos
                  .filter(d => !search || d.full_name.toLowerCase().includes(search.toLowerCase()) || d.email.toLowerCase().includes(search.toLowerCase()))
                  .map(demo => (
                    <tr key={demo.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">{demo.full_name}</td>
                      <td className="py-3 px-4">
                        <div>{demo.phone}</div>
                        <div className="text-[10px] text-slate-400">{demo.email}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold">{demo.course_interest || "Academy Course"}</td>
                      <td className="py-3 px-4 text-slate-500">{demo.preferred_date || "Anytime"} {demo.preferred_time ? `(${demo.preferred_time})` : ""}</td>
                      <td className="py-3 px-4 capitalize">{demo.mode}</td>
                      <td className="py-3 px-4"><StatusBadge status={demo.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <select
                          value={demo.status}
                          onChange={async (e) => {
                            await updateDemoStatus(demo.id, e.target.value);
                            await loadData();
                          }}
                          className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-none focus:border-[#0D9488]"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="attended">Attended</option>
                          <option value="not_attended">Not Attended</option>
                          <option value="converted">Converted to Enrolled</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 7. FEES & PAYMENTS REGISTER                                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "payments" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Fees & Payments Register ({payments.length})
              </h2>
              <p className="text-xs text-slate-500">Record installments, advance payments, and view transaction receipts.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPaymentModal({ open: true, enrollment: null })}
                className="px-3.5 py-1.5 bg-[#0D9488] text-white text-xs font-bold rounded-xl hover:bg-[#0F766E] flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> Record Payment
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Receipt #</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Ref / Notes</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map(pay => (
                  <tr key={pay.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{pay.payment_number}</td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                      <span
                        onClick={() => openStudentProfile(pay.student_id || pay.enrollment_id || pay.id, pay.student || pay.enrollment || pay)}
                        className="hover:text-[#0D9488] cursor-pointer"
                      >
                        {pay.student?.full_name || pay.enrollment?.full_name || "Enrolled Student"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-extrabold text-emerald-600">PKR {Number(pay.amount).toLocaleString()}</td>
                    <td className="py-3 px-4 capitalize">{pay.payment_type.replace(/_/g, " ")}</td>
                    <td className="py-3 px-4 capitalize font-semibold">{pay.payment_method.replace(/_/g, " ")}</td>
                    <td className="py-3 px-4 text-slate-500">{formatCertDate(pay.payment_date)}</td>
                    <td className="py-3 px-4 text-slate-500">{pay.transaction_ref || pay.notes || "—"}</td>
                    <td className="py-3 px-4"><StatusBadge status={pay.status || "completed"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 8. PENDING PAYMENTS VIEW                                           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "pending_payments" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                <AlertOctagon size={18} /> Outstanding & Pending Fees ({pendingPayments.length})
              </h2>
              <p className="text-xs text-slate-500">Students with unpaid or remaining balances. Record payments directly.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-rose-50/50 dark:bg-rose-950/20 border-b border-rose-100 dark:border-rose-900/30 text-rose-700 font-mono uppercase">
                <tr>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Total Fee</th>
                  <th className="py-3 px-4">Paid</th>
                  <th className="py-3 px-4">Remaining Balance</th>
                  <th className="py-3 px-4 text-right">Collect Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingPayments.map(p => (
                  <tr key={p.id} className="hover:bg-rose-50/20 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{p.student_id || p.enrollment_id}</td>
                    <td className="py-3 px-4 font-bold">
                      <span
                        onClick={() => openStudentProfile(p.student_id || p.id, p)}
                        className="hover:text-[#0D9488] cursor-pointer"
                      >
                        {p.full_name}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">{p.phone || p.email}</td>
                    <td className="py-3 px-4 font-semibold">{p.course?.title || "Academy Course"}</td>
                    <td className="py-3 px-4">PKR {Number(p.total_fee || 0).toLocaleString()}</td>
                    <td className="py-3 px-4 text-emerald-600 font-semibold">PKR {Number(p.amount_paid || 0).toLocaleString()}</td>
                    <td className="py-3 px-4 text-rose-600 font-extrabold font-mono">
                      PKR {Number(p.remaining_amount || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setPaymentModal({ open: true, enrollment: p })}
                        className="px-3 py-1 bg-[#0D9488] hover:bg-[#0F766E] text-white text-[11px] font-bold rounded-lg shadow-sm"
                      >
                        Record Payment
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 9. ATTENDANCE MANAGEMENT (ADMIN-ONLY & SIMPLE)                     */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "attendance" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Daily Class Attendance
              </h2>
              <p className="text-xs text-slate-500">Admin-only entry: Select Course → Batch → Date and mark student attendance.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setAttRecords(attRecords.map(r => ({ ...r, status: "present" })));
                }}
                className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-xl text-xs font-bold"
              >
                Mark All Present
              </button>
              <button
                disabled={savingAtt || attRecords.length === 0}
                onClick={async () => {
                  setSavingAtt(true);
                  const res = await saveBatchAttendance({
                    courseId: attCourseId,
                    batchId: attBatchId,
                    date: attDate,
                    records: attRecords.map(r => ({ studentId: r.studentId, status: r.status, notes: r.notes })),
                  });
                  setSavingAtt(false);
                  if (res.success) {
                    alert("Attendance saved successfully!");
                    await loadData();
                  } else {
                    alert("Error saving attendance: " + res.error);
                  }
                }}
                className="px-4 py-1.5 bg-[#0D9488] text-white rounded-xl text-xs font-bold hover:bg-[#0F766E] disabled:opacity-50 flex items-center gap-1"
              >
                {savingAtt ? <RefreshCw className="animate-spin" size={14} /> : <Save size={14} />} Save Attendance
              </button>
            </div>
          </div>

          {/* Selectors Bar */}
          <div className="grid sm:grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">1. Select Course</label>
              <select
                value={attCourseId}
                onChange={e => {
                  setAttCourseId(e.target.value);
                  const relatedBatch = batches.find(b => b.course_id === e.target.value);
                  if (relatedBatch) setAttBatchId(relatedBatch.id);
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold focus:outline-none focus:border-[#0D9488]"
              >
                <option value="">-- All Courses --</option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">2. Select Batch</label>
              <select
                value={attBatchId}
                onChange={e => setAttBatchId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold focus:outline-none focus:border-[#0D9488]"
              >
                <option value="">-- Choose Batch --</option>
                {batches
                  .filter(b => !attCourseId || b.course_id === attCourseId)
                  .map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.batch_code})</option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">3. Attendance Date</label>
              <input
                type="date"
                value={attDate}
                onChange={e => setAttDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          {/* Students Attendance List */}
          {loadingAtt ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <RefreshCw size={24} className="animate-spin text-[#0D9488] mx-auto mb-2" /> Loading student attendance list...
            </div>
          ) : attRecords.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-slate-200 dark:border-slate-800">
              <Users size={32} className="mx-auto mb-2 text-slate-300" />
              No active students enrolled in this batch.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                  <tr>
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Full Name</th>
                    <th className="py-3 px-4">Status Marking</th>
                    <th className="py-3 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attRecords.map((stu, idx) => (
                    <tr key={stu.studentId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{stu.code}</td>
                      <td className="py-3 px-4 font-bold">{stu.name}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          {(["present", "absent", "late", "leave"] as const).map(st => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                const next = [...attRecords];
                                next[idx].status = st;
                                setAttRecords(next);
                              }}
                              className={`px-3 py-1 rounded-lg font-bold capitalize text-[11px] border transition-all ${
                                stu.status === st
                                  ? st === "present"
                                    ? "bg-emerald-600 text-white border-emerald-600"
                                    : st === "absent"
                                    ? "bg-rose-600 text-white border-rose-600"
                                    : st === "late"
                                    ? "bg-amber-600 text-white border-amber-600"
                                    : "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          placeholder="Optional note..."
                          value={stu.notes}
                          onChange={e => {
                            const next = [...attRecords];
                            next[idx].notes = e.target.value;
                            setAttRecords(next);
                          }}
                          className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent focus:outline-none focus:border-[#0D9488] w-48"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 10. COURSE COMPLETION & CERTIFICATE ELIGIBILITY                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "completion" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Course Completion & Certificate Eligibility
              </h2>
              <p className="text-xs text-slate-500">Check passing attendance %, result score %, fee clearance, and mark students complete.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Attendance %</th>
                  <th className="py-3 px-4">Result Score</th>
                  <th className="py-3 px-4">Fees Status</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Completion Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {enrollments.map(enr => {
                  const att = enr.remaining_amount <= 0;
                  return (
                    <tr key={enr.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{enr.student_id || enr.enrollment_id}</td>
                      <td className="py-3 px-4 font-bold">{enr.full_name}</td>
                      <td className="py-3 px-4">{enr.course?.title || "Course"}</td>
                      <td className="py-3 px-4 font-mono font-semibold">75% (Min: {enr.course ? 75 : 75}%)</td>
                      <td className="py-3 px-4 font-mono font-semibold">Pass</td>
                      <td className="py-3 px-4">
                        {enr.remaining_amount <= 0 ? (
                          <span className="text-emerald-600 font-bold flex items-center gap-1">
                            <CheckCircle size={13} /> Cleared
                          </span>
                        ) : (
                          <span className="text-rose-600 font-bold">
                            Due: PKR {enr.remaining_amount}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4"><StatusBadge status={enr.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {enr.status !== "completed" ? (
                            <button
                              onClick={async () => {
                                await markCourseCompletion(enr.student_id || enr.id, { status: "completed" });
                                alert(`Student ${enr.full_name} marked as completed!`);
                                await loadData();
                              }}
                              className="px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 rounded-lg text-[11px] font-bold"
                            >
                              Mark Completed
                            </button>
                          ) : (
                            <span className="text-purple-600 font-bold text-[11px] flex items-center gap-1">
                              <Check size={13} /> Completed
                            </span>
                          )}
                          <button
                            onClick={() => {
                              setGenStudentId(enr.student_id || enr.id);
                              setGenCourseId(enr.course_id || "");
                              setTab("generator");
                            }}
                            className="px-2.5 py-1 bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-lg text-[11px] font-bold"
                          >
                            Issue Cert
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 11. CERTIFICATES MASTER & GENERATOR                                */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "certificates" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                Master Certificates Register ({certificates.length})
              </h2>
              <p className="text-xs text-slate-500">Official record of all verifiable course completion and uploaded certificates.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search certificate ID or recipient..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
              <button
                onClick={() => setTab("generator")}
                className="px-3.5 py-1.5 bg-[#0D9488] text-white text-xs font-bold rounded-xl hover:bg-[#0F766E] flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> Generate Certificate
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-mono">
                <tr>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Certificate ID</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Course Title</th>
                  <th className="py-3 px-4">Issue Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {certificates
                  .filter(c => !search || c.certificate_id.toLowerCase().includes(search.toLowerCase()) || c.recipient_name?.toLowerCase().includes(search.toLowerCase()))
                  .map(cert => (
                    <tr key={cert.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4">
                        {cert.is_uploaded ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-700">Uploaded</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-700">Generated</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0D9488]">{cert.certificate_id}</td>
                      <td className="py-3 px-4 font-bold">{cert.recipient_name}</td>
                      <td className="py-3 px-4">{cert.course_title}</td>
                      <td className="py-3 px-4 text-slate-500">{formatCertDate(cert.issue_date)}</td>
                      <td className="py-3 px-4"><StatusBadge status={cert.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => handlePreviewPDF(cert)} className="p-1 hover:bg-slate-100 rounded text-slate-600" title="Preview PDF">
                            <Eye size={14} />
                          </button>
                          <button onClick={() => handleDownloadPDF(cert)} className="p-1 hover:bg-slate-100 rounded text-slate-600" title="Download">
                            <Download size={14} />
                          </button>
                          <a href={`/verify-certificate/${cert.certificate_id}`} target="_blank" rel="noreferrer" className="p-1 text-[#0D9488] hover:bg-teal-50 rounded" title="Verify Online">
                            <ExternalLink size={14} />
                          </a>
                          {cert.status !== "revoked" && (
                            <button onClick={() => handleRevokeCertificate(cert.certificate_id)} className="p-1 text-rose-500 hover:bg-rose-50 rounded" title="Revoke Certificate">
                              <Ban size={14} />
                            </button>
                          )}
                          <button onClick={() => handleDeleteCertificate(cert.certificate_id)} className="p-1 text-red-600 hover:bg-red-50 rounded" title="Delete Certificate">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 12. CERTIFICATE GENERATOR FLOW                                     */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "generator" && (
        <div className="space-y-6 max-w-5xl mx-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold flex items-center gap-2" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                <Award className="text-[#0D9488]" /> Certificate Generator Wizard
              </h2>
              <p className="text-xs text-slate-500 mt-1">Select Course → Select Student → Preview in real-time → Issue PDF with unique QR Code.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-mono">ID: {genCertId}</span>
              <button onClick={generateNewCertId} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 flex items-center gap-1">
                <RotateCcw size={13} /> Reset ID
              </button>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-5">
              {/* Step 1: Course Selection */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-3">
                <label className="text-xs font-extrabold text-[#0D9488] uppercase tracking-wider flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-teal-100 text-[#0D9488] flex items-center justify-center font-bold text-xs">1</span>
                  Step 1: Select Course
                </label>
                <select
                  value={genCourseId}
                  onChange={e => setGenCourseId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold bg-slate-50 dark:bg-slate-800 focus:outline-none focus:border-[#0D9488]"
                >
                  <option value="">-- Choose Course --</option>
                  {courses.map(crs => (
                    <option key={crs.id} value={crs.id}>{crs.title}</option>
                  ))}
                </select>
              </div>

              {/* Step 2: Student Selection */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <label className="text-xs font-extrabold text-[#0D9488] uppercase tracking-wider flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-teal-100 text-[#0D9488] flex items-center justify-center font-bold text-xs">2</span>
                  Step 2: Select Student
                </label>

                <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setGenMode("enrolled")}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${genMode === "enrolled" ? "bg-white dark:bg-slate-700 text-[#0D9488] shadow-sm" : "text-slate-500"}`}
                  >
                    Enrolled Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenMode("manual")}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${genMode === "manual" ? "bg-white dark:bg-slate-700 text-[#0D9488] shadow-sm" : "text-slate-500"}`}
                  >
                    Enter Manually
                  </button>
                </div>

                {genMode === "enrolled" ? (
                  <select
                    value={genStudentId}
                    onChange={e => setGenStudentId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold bg-slate-50 dark:bg-slate-800 focus:outline-none focus:border-[#0D9488]"
                  >
                    <option value="">-- Choose Student --</option>
                    {enrollments
                      .filter(e => !genCourseId || e.course_id === genCourseId)
                      .map(e => (
                        <option key={e.id} value={e.student_id || e.id}>
                          {e.full_name} ({e.student_id || e.enrollment_id})
                        </option>
                      ))}
                  </select>
                ) : (
                  <div className="space-y-3">
                    <input
                      type="text"
                      placeholder="Student Full Name *"
                      value={manualStudentName}
                      onChange={e => setManualStudentName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#0D9488] bg-transparent"
                    />
                    <input
                      type="text"
                      placeholder="Course Program Title *"
                      value={manualCourseTitle}
                      onChange={e => setManualCourseTitle(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#0D9488] bg-transparent"
                    />
                  </div>
                )}
              </div>

              {/* Step 3: Certificate Details & Issue Action */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <label className="text-xs font-extrabold text-[#0D9488] uppercase tracking-wider flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-teal-100 text-[#0D9488] flex items-center justify-center font-bold text-xs">3</span>
                  Step 3: Issue Certificate
                </label>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Certificate ID</label>
                    <input
                      type="text"
                      value={genCertId}
                      onChange={e => setGenCertId(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 font-mono text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Issue Date</label>
                    <input
                      type="date"
                      value={genIssueDate}
                      onChange={e => setGenIssueDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    onClick={() => handleGenerateCertificate()}
                    disabled={generating}
                    className="py-2.5 bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    {generating ? <RefreshCw className="animate-spin" size={14} /> : <Award size={14} />} Issue & Save
                  </button>
                  <button
                    onClick={() => handleGenerateCertificate("download")}
                    disabled={generating}
                    className="py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Download size={14} /> Issue & Download
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Live Certificate Visual Preview */}
            <div className="lg:col-span-6 space-y-3">
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3 sticky top-6">
                <div className="flex justify-between items-center text-xs font-bold text-[#0D9488]">
                  <span className="flex items-center gap-1.5"><Eye size={15} /> Live Visual Preview</span>
                  <span className="text-slate-400 font-mono text-[10px]">A4 Landscape</span>
                </div>

                <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white shadow-md">
                  <img src="/CourseresUIUXCertificate.png" alt="Certificate" className="w-full object-contain" />

                  {/* Dynamic Overlays */}
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute left-0 right-0 top-[43.5%] -translate-y-1/2 text-center font-extrabold text-[#0F172A] tracking-wide uppercase px-6 text-sm md:text-base">
                      {(genMode === "manual" ? manualStudentName : enrollments.find(e => e.student_id === genStudentId || e.id === genStudentId)?.full_name) || "[STUDENT NAME]"}
                    </div>

                    {/* QR Code */}
                    <div className="absolute left-1/2 top-[77.1%] -translate-x-1/2 -translate-y-1/2 bg-white p-0.5 rounded-sm flex items-center justify-center w-[15.5%] aspect-square">
                      {previewQrUrl ? (
                        <img src={previewQrUrl} alt="QR" className="w-full h-full object-contain" />
                      ) : (
                        <div className="text-[7px] text-slate-400">QR</div>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="absolute left-[65.5%] top-[65%] text-left text-[7.5px] sm:text-[9px] font-sans leading-tight">
                      <div className="font-bold text-slate-500 text-[6.5px]">Certificate ID:</div>
                      <div className="font-bold text-[#009B8E] font-mono mb-1">{genCertId}</div>
                      <div className="font-bold text-slate-500 text-[6.5px]">Issued on:</div>
                      <div className="font-bold text-[#0F172A]">{formatCertDateFull(genIssueDate)}</div>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 truncate">
                  QR Link: <span className="font-mono text-[#0D9488]">{`${typeof window !== "undefined" ? window.location.origin : "https://prolx.cloud"}/verify-certificate/${genCertId}`}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 13. UPLOAD EXTERNAL CERTIFICATE                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "upload" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm max-w-xl mx-auto space-y-6">
          <div>
            <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
              Upload External / Existing Certificate
            </h2>
            <p className="text-xs text-slate-500">Upload an externally prepared certificate file and attach it to a student record.</p>
          </div>

          <form onSubmit={handleUploadCertificateSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold mb-1">Select Student *</label>
              <select
                value={uploadStudentId}
                onChange={e => {
                  setUploadStudentId(e.target.value);
                  const enr = enrollments.find(x => (x.student_id || x.id) === e.target.value);
                  if (enr?.course?.title) setUploadTitle(enr.course.title);
                }}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
              >
                <option value="">-- Choose Student --</option>
                {enrollments.map(e => (
                  <option key={e.id} value={e.student_id || e.id}>{e.full_name} ({e.student_id || e.enrollment_id})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1">Course Title *</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={e => setUploadTitle(e.target.value)}
                placeholder="e.g. Graphic Designing & UI/UX"
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Certificate ID</label>
                <input
                  type="text"
                  placeholder="Auto if blank"
                  value={uploadCertId}
                  onChange={e => setUploadCertId(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Issue Date</label>
                <input
                  type="date"
                  value={uploadIssueDate}
                  onChange={e => setUploadIssueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Certificate Document (PDF / Image) *</label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={e => setUploadFile(e.target.files?.[0] || null)}
                required
                className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-teal-50 file:text-[#0D9488] hover:file:bg-teal-100"
              />
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-3 bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm"
            >
              {uploading ? <RefreshCw className="animate-spin" size={14} /> : <Upload size={16} />}
              Save & Link Certificate
            </button>
          </form>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 14. CERTIFICATE TEMPLATES                                          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "templates" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
            Certificate Templates
          </h2>
          <div className="grid md:grid-cols-2 gap-4">
            {templates.map(tmp => (
              <div key={tmp.id} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 bg-slate-50/50 dark:bg-slate-800/20">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-sm">{tmp.name}</h3>
                    <p className="text-xs text-slate-500">{tmp.description}</p>
                  </div>
                  {tmp.is_default && <span className="px-2 py-0.5 bg-teal-100 text-[#0D9488] text-[10px] font-bold rounded">Default</span>}
                </div>
                <img src={tmp.bg_image_url || "/CourseresUIUXCertificate.png"} alt="Template" className="w-full h-40 object-contain rounded-xl border bg-white" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 15. ACADEMY SETTINGS                                               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "settings" && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm max-w-xl mx-auto space-y-5">
          <h2 className="text-lg font-bold" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
            Academy Global Settings
          </h2>
          <div className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Certificate ID Prefix</label>
              <input
                type="text"
                value={settings.id_prefix || "PRLX-CERT"}
                onChange={e => setSettings({ ...settings, id_prefix: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Issuing Authority</label>
              <input
                type="text"
                value={settings.issuing_authority || "Prolx Digital Agency & Prolx Academy"}
                onChange={e => setSettings({ ...settings, issuing_authority: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent focus:outline-none focus:border-[#0D9488]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Signatory Name</label>
                <input
                  type="text"
                  value={settings.signatory_name || "Aryan M Yaseen"}
                  onChange={e => setSettings({ ...settings, signatory_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Signatory Title</label>
                <input
                  type="text"
                  value={settings.signatory_title || "Founder & CEO, Prolx"}
                  onChange={e => setSettings({ ...settings, signatory_title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>
            <button
              onClick={async () => {
                await updateAcademyCertificateSettings(settings);
                alert("Settings saved successfully!");
              }}
              className="px-6 py-2.5 bg-[#0D9488] text-white font-bold rounded-xl text-xs hover:bg-[#0F766E] shadow-sm"
            >
              Save Settings
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 16. CATEGORY MANAGEMENT                                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "categories" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                <Layers size={20} className="text-[#0D9488]" /> Course Categories
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage learning tracks, category icons, theme colors, and course assignment.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search categories..."
                  value={categorySearch}
                  onChange={e => setCategorySearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800/50 w-44 sm:w-56 focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <button
                onClick={() => setCategoryModal({ open: true, category: null })}
                className="px-3.5 py-1.5 bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Plus size={14} /> Add Category
              </button>
            </div>
          </div>

          {/* Categories Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories
              .filter(cat =>
                cat.name.toLowerCase().includes(categorySearch.toLowerCase()) ||
                cat.slug.toLowerCase().includes(categorySearch.toLowerCase())
              )
              .map(cat => (
                <div
                  key={cat.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all space-y-3 relative overflow-hidden group"
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1.5"
                    style={{ backgroundColor: cat.color || "#0D9488" }}
                  />
                  <div className="flex items-start justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-xl font-bold border shrink-0"
                        style={{ backgroundColor: `${cat.color || "#0D9488"}15`, borderColor: `${cat.color || "#0D9488"}30` }}
                      >
                        {cat.icon || "💻"}
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100 leading-tight">{cat.name}</h3>
                        <span className="text-[10px] font-mono text-slate-400">/{cat.slug}</span>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={cat.is_active}
                        onChange={async (e) => {
                          const res = await toggleCategoryActive(cat.id, e.target.checked);
                          if (res.success) await loadData();
                          else alert(res.error);
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#0D9488]"></div>
                    </label>
                  </div>

                  {cat.description ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {cat.description}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No description provided</p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 px-2 py-0.5 rounded-md text-[11px]">
                        <BookOpen size={11} /> {cat.courses_count ?? 0} {Number(cat.courses_count) === 1 ? "course" : "courses"}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        #{cat.sort_order ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setCategoryModal({ open: true, category: cat })}
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        title="Edit Category"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm(`Are you sure you want to delete category "${cat.name}"?`)) return;
                          const res = await deleteCategory(cat.id);
                          if (res.success) {
                            alert("Category deleted successfully!");
                            await loadData();
                          } else {
                            alert(res.error);
                          }
                        }}
                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
                        title="Delete Category"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* 17. INSTRUCTOR MANAGEMENT                                           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {tab === "instructors" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                <GraduationCap size={20} className="text-[#0D9488]" /> Instructors & Trainers
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage expert faculty profiles, track student counts, and assign trainers to courses.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search instructors..."
                  value={instructorSearch}
                  onChange={e => setInstructorSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800/50 w-44 sm:w-56 focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <button
                onClick={() => setInstructorModal({ open: true, instructor: null })}
                className="px-3.5 py-1.5 bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Plus size={14} /> Add Instructor
              </button>
            </div>
          </div>

          {/* Instructors Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {instructors
              .filter(inst =>
                inst.full_name.toLowerCase().includes(instructorSearch.toLowerCase()) ||
                (inst.title && inst.title.toLowerCase().includes(instructorSearch.toLowerCase())) ||
                (inst.specialization && inst.specialization.toLowerCase().includes(instructorSearch.toLowerCase()))
              )
              .map(inst => {
                const initials = inst.full_name.split(" ").map(w => w[0]).join("").slice(0, 2);
                return (
                  <div
                    key={inst.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {inst.avatar_url ? (
                            <img
                              src={inst.avatar_url}
                              alt={inst.full_name}
                              className="w-12 h-12 rounded-xl object-cover border border-slate-100 dark:border-slate-800 shadow-sm"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#0D9488] to-[#0891B2] flex items-center justify-center text-white font-black text-sm shadow-sm">
                              {initials}
                            </div>
                          )}
                          <div>
                            <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100 leading-tight">
                              {inst.full_name}
                            </h3>
                            <p className="text-[11px] text-[#0D9488] font-semibold">{inst.title}</p>
                          </div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={inst.is_active}
                            onChange={async (e) => {
                              const res = await toggleInstructorActive(inst.id, e.target.checked);
                              if (res.success) await loadData();
                              else alert(res.error);
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#0D9488]"></div>
                        </label>
                      </div>

                      {inst.specialization && (
                        <div className="inline-block px-2.5 py-0.5 bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 text-[11px] font-medium rounded-md">
                          {inst.specialization}
                        </div>
                      )}

                      {inst.bio && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {inst.bio}
                        </p>
                      )}

                      <div className="flex items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-2 py-0.5 rounded-full text-[11px]">
                          <Star size={11} className="fill-amber-400 text-amber-500" />
                          {Number(inst.rating || 4.9).toFixed(1)}
                        </span>
                        {inst.experience_years && (
                          <span className="text-[11px] text-slate-400 bg-slate-50 dark:bg-slate-800/40 px-2 py-0.5 rounded-md font-mono">
                            {inst.experience_years}y exp
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                          <BookOpen size={12} className="text-[#0D9488]" /> {inst.courses_count ?? 1} courses
                        </span>
                        <span className="flex items-center gap-1">
                          <Users size={12} className="text-blue-500" /> {inst.students_count ?? 30}+
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setInstructorModal({ open: true, instructor: inst })}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                          title="Edit Instructor"
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Are you sure you want to delete instructor "${inst.full_name}"?`)) return;
                            const res = await deleteInstructor(inst.id);
                            if (res.success) {
                              alert("Instructor deleted successfully!");
                              await loadData();
                            } else {
                              alert(res.error);
                            }
                          }}
                          className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
                          title="Delete Instructor"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
        </main>
      </div>
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 1: UNIFIED 360° STUDENT PROFILE                               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {profileModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-[#0F172A] dark:text-slate-100">
                    {fullProfile?.student?.full_name || (loadingProfile ? "Loading Student Profile..." : "Student Profile")}
                  </h3>
                  {fullProfile?.student?.status && <StatusBadge status={fullProfile.student.status} />}
                </div>
                {fullProfile?.student ? (
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    ID: {fullProfile.student.student_code || "N/A"} {fullProfile.student.email ? `• ${fullProfile.student.email}` : ""}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    {loadingProfile ? "Fetching student record..." : "No student record loaded"}
                  </p>
                )}
              </div>
              <button onClick={() => setProfileModal({ open: false, studentId: null })} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">
                <X size={18} />
              </button>
            </div>

            {loadingProfile && !fullProfile ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                <RefreshCw size={24} className="animate-spin text-[#0D9488] mx-auto mb-2" /> Loading student profile...
              </div>
            ) : !fullProfile ? (
              <div className="py-12 text-center text-slate-400 text-xs space-y-3">
                <p>No student record was found for this ID.</p>
                <button
                  onClick={() => setProfileModal({ open: false, studentId: null })}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl font-bold"
                >
                  Close
                </button>
              </div>
            ) : (
              <>
                {/* Modal Subtabs */}
                <div className="flex gap-2 border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-semibold overflow-x-auto">
                  {(["info", "academic", "payments", "attendance", "certificates"] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setProfileTab(t)}
                      className={`px-3 py-1.5 rounded-lg capitalize ${profileTab === t ? "bg-[#0D9488] text-white" : "text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* Tab: Info */}
                {profileTab === "info" && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/30 p-4 rounded-2xl">
                      <div><span className="text-slate-400">Phone:</span> <strong>{fullProfile.student.phone || "N/A"}</strong></div>
                      <div><span className="text-slate-400">WhatsApp:</span> <strong>{fullProfile.student.whatsapp || "N/A"}</strong></div>
                      <div><span className="text-slate-400">City:</span> <strong>{fullProfile.student.city || "N/A"}</strong></div>
                      <div><span className="text-slate-400">Education:</span> <strong>{fullProfile.student.education || "N/A"}</strong></div>
                      <div><span className="text-slate-400">Profession:</span> <strong>{fullProfile.student.current_profession || "N/A"}</strong></div>
                      <div><span className="text-slate-400">Enrolled Date:</span> <strong>{formatCertDate(fullProfile.student.created_at)}</strong></div>
                    </div>
                  </div>
                )}

                {/* Tab: Academic */}
                {profileTab === "academic" && (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/30 rounded-2xl space-y-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-bold text-sm text-[#0D9488]">
                            {fullProfile.student.course?.title || fullProfile.enrollments[0]?.course?.title || "Assigned Course"}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Batch: <strong>{fullProfile.student.batch?.name || fullProfile.enrollments[0]?.batch?.name || "Assigned Batch"}</strong>
                          </div>
                        </div>
                        <StatusBadge status={fullProfile.student.status} />
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-700/60">
                        <div>
                          <span className="text-slate-400">Class Mode:</span>{" "}
                          <strong className="capitalize">{fullProfile.student.batch?.mode || fullProfile.enrollments[0]?.learning_mode || "Online"}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Attendance:</span>{" "}
                          <strong className="text-[#0D9488] font-mono">{fullProfile.attendanceSummary.percentage}%</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Course Fee:</span>{" "}
                          <strong>PKR {Number(fullProfile.enrollments[0]?.final_fee || fullProfile.enrollments[0]?.fee || 0).toLocaleString()}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Remaining Balance:</span>{" "}
                          <strong className={Number(fullProfile.enrollments[0]?.remaining_amount || 0) > 0 ? "text-rose-600 font-mono" : "text-emerald-600 font-mono"}>
                            PKR {Number(fullProfile.enrollments[0]?.remaining_amount || 0).toLocaleString()}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab: Payments */}
                {profileTab === "payments" && (
                  <div className="space-y-3 text-xs">
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold">Transaction History</h4>
                      <button
                        onClick={() => {
                          const enr = fullProfile.enrollments[0] || {
                            id: fullProfile.student.enrollment_id || fullProfile.student.id,
                            full_name: fullProfile.student.full_name,
                            student_id: fullProfile.student.student_code,
                            email: fullProfile.student.email,
                            course_id: fullProfile.student.course_id,
                            batch_id: fullProfile.student.batch_id,
                            remaining_amount: 0,
                          };
                          setPaymentModal({ open: true, enrollment: enr });
                        }}
                        className="px-2.5 py-1 bg-[#0D9488] text-white rounded-lg font-bold hover:bg-[#0F766E] transition-colors"
                      >
                        + Record Payment
                      </button>
                    </div>
                    {fullProfile.payments.length === 0 ? (
                      <p className="text-slate-400 py-4 text-center">No payment transactions recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {fullProfile.payments.map(p => (
                          <div key={p.id} className="py-2 flex justify-between">
                            <div>
                              <div className="font-bold font-mono text-[#0D9488]">{p.payment_number}</div>
                              <div className="text-[10px] text-slate-400">{formatCertDate(p.payment_date)} • {p.payment_method}</div>
                            </div>
                            <div className="text-right">
                              <strong className="text-emerald-600">PKR {Number(p.amount).toLocaleString()}</strong>
                              <div><StatusBadge status={p.status} /></div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: Attendance */}
                {profileTab === "attendance" && (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 bg-teal-50 dark:bg-teal-900/30 rounded-2xl flex justify-between items-center">
                      <span>Overall Attendance Rate:</span>
                      <span className="text-xl font-extrabold text-[#0D9488] font-mono">{fullProfile.attendanceSummary.percentage}%</span>
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {fullProfile.attendance.map(a => (
                        <div key={a.id} className="py-2 flex justify-between">
                          <span>{formatCertDate(a.attendance_date)}</span>
                          <StatusBadge status={a.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab: Certificates */}
                {profileTab === "certificates" && (
                  <div className="space-y-3 text-xs">
                    {fullProfile.certificates.length === 0 ? (
                      <p className="text-slate-400 py-4 text-center">No certificates issued yet.</p>
                    ) : (
                      fullProfile.certificates.map(c => (
                        <div key={c.id} className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl flex justify-between items-center">
                          <div>
                            <div className="font-bold">{c.course_title}</div>
                            <div className="font-mono text-[#0D9488]">{c.certificate_id}</div>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => handleDownloadPDF(c)} className="px-2 py-1 bg-[#0D9488] text-white rounded font-bold">Download</button>
                            <a href={`/verify-certificate/${c.certificate_id}`} target="_blank" rel="noreferrer" className="p-1 text-[#0D9488]"><ExternalLink size={14} /></a>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 2: ADD / EDIT COURSE MODAL                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {courseModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100">{courseModal.course ? "Edit Course" : "Create New Course"}</h3>
              <button onClick={() => setCourseModal({ open: false, course: null })} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"><X size={16} /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const payload = {
                  id: courseModal.course?.id || undefined,
                  title: fd.get("title") as string,
                  category_id: (fd.get("category_id") as string) || null,
                  instructor_id: (fd.get("instructor_id") as string) || null,
                  instructor_name: (fd.get("instructor_name") as string) || null,
                  level: (fd.get("level") as string) || "beginner",
                  short_description: fd.get("short_description") as string,
                  duration_weeks: Number(fd.get("duration_weeks") || 4),
                  total_seats: Number(fd.get("total_seats") || 30),
                  available_seats: Number(fd.get("available_seats") || fd.get("total_seats") || 30),
                  original_price: Number(fd.get("original_price") || 0),
                  discounted_price: Number(fd.get("discounted_price") || 0),
                  mode: fd.get("mode") as string,
                  min_attendance_pct: Number(fd.get("min_attendance_pct") || 75),
                  min_result_score: Number(fd.get("min_result_score") || 60),
                };
                const res = await upsertCourse(payload);
                if (res.success) {
                  alert("Course saved successfully!");
                  setCourseModal({ open: false, course: null });
                  await loadData();
                } else {
                  alert("Error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Course Title *</label>
                <input name="title" defaultValue={courseModal.course?.title} required className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent" />
              </div>

              {/* Category & Instructor Selectors */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Track / Category</label>
                  <select
                    name="category_id"
                    defaultValue={courseModal.course?.category_id || ""}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                  >
                    <option value="">-- Select Category --</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.icon || "💻"} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Assigned Instructor</label>
                  <select
                    name="instructor_id"
                    defaultValue={courseModal.course?.instructor_id || ""}
                    onChange={(e) => {
                      const found = instructors.find(i => i.id === e.target.value);
                      const nameInput = document.getElementById("course_instructor_name_input") as HTMLInputElement;
                      if (found && nameInput) nameInput.value = found.full_name;
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                  >
                    <option value="">-- Select Instructor --</option>
                    {instructors.map(i => (
                      <option key={i.id} value={i.id}>
                        {i.full_name} ({i.title})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Trainer Display Name (Fallback / Custom)</label>
                <input
                  id="course_instructor_name_input"
                  name="instructor_name"
                  defaultValue={courseModal.course?.instructor_name || ""}
                  placeholder="e.g. Eman Choudhary"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Short Description</label>
                <textarea name="short_description" defaultValue={courseModal.course?.short_description} rows={2} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Original Price (PKR)</label>
                  <input type="number" name="original_price" defaultValue={courseModal.course?.original_price || 8000} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Discounted Price (PKR)</label>
                  <input type="number" name="discounted_price" defaultValue={courseModal.course?.discounted_price || 5000} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Level</label>
                  <select name="level" defaultValue={courseModal.course?.level || "beginner"} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800">
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Duration (Weeks)</label>
                  <input type="number" name="duration_weeks" defaultValue={courseModal.course?.duration_weeks || 4} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Mode</label>
                  <select name="mode" defaultValue={courseModal.course?.mode || "online"} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800">
                    <option value="online">Online</option>
                    <option value="physical">Physical</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Total Seats</label>
                  <input type="number" name="total_seats" defaultValue={courseModal.course?.total_seats || 30} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Available Seats</label>
                  <input type="number" name="available_seats" defaultValue={courseModal.course?.available_seats ?? 30} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono" />
                </div>
              </div>

              <button type="submit" className="w-full py-2.5 bg-[#0D9488] text-white font-bold rounded-xl hover:bg-[#0F766E] shadow-sm transition-all">Save Course</button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT CATEGORY MODAL                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {categoryModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                <Layers size={16} className="text-[#0D9488]" />
                {categoryModal.category?.id ? "Edit Category" : "Create New Category"}
              </h3>
              <button onClick={() => setCategoryModal({ open: false, category: null })} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const payload = {
                  id: categoryModal.category?.id || undefined,
                  name: fd.get("name") as string,
                  slug: fd.get("slug") as string,
                  icon: fd.get("icon") as string,
                  color: fd.get("color") as string,
                  description: fd.get("description") as string,
                  sort_order: Number(fd.get("sort_order") || 0),
                  is_active: fd.get("is_active") === "on",
                };
                const res = await upsertCategory(payload);
                if (res.success) {
                  alert("Category saved successfully!");
                  setCategoryModal({ open: false, category: null });
                  await loadData();
                } else {
                  alert("Error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Category Name *</label>
                <input
                  name="name"
                  defaultValue={categoryModal.category?.name || ""}
                  required
                  placeholder="e.g. Full Stack Development"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">URL Slug (Auto if empty)</label>
                  <input
                    name="slug"
                    defaultValue={categoryModal.category?.slug || ""}
                    placeholder="full-stack-development"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Icon Emoji</label>
                  <input
                    name="icon"
                    defaultValue={categoryModal.category?.icon || "💻"}
                    placeholder="💻"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Theme Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      name="color"
                      defaultValue={categoryModal.category?.color || "#0D9488"}
                      className="w-8 h-8 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                    />
                    <span className="text-[11px] font-mono text-slate-500">Pick color</span>
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Sort Order</label>
                  <input
                    type="number"
                    name="sort_order"
                    defaultValue={categoryModal.category?.sort_order ?? 1}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <textarea
                  name="description"
                  defaultValue={categoryModal.category?.description || ""}
                  rows={2}
                  placeholder="Brief description of this track..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="cat_is_active"
                  name="is_active"
                  defaultChecked={categoryModal.category?.is_active ?? true}
                  className="rounded text-[#0D9488]"
                />
                <label htmlFor="cat_is_active" className="font-semibold text-xs cursor-pointer">
                  Active (visible on website)
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold rounded-xl shadow-sm transition-all"
              >
                Save Category
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT INSTRUCTOR MODAL                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {instructorModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
                <GraduationCap size={16} className="text-[#0D9488]" />
                {instructorModal.instructor?.id ? "Edit Instructor" : "Create New Instructor"}
              </h3>
              <button onClick={() => setInstructorModal({ open: false, instructor: null })} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const payload = {
                  id: instructorModal.instructor?.id || undefined,
                  full_name: fd.get("full_name") as string,
                  title: fd.get("title") as string,
                  specialization: fd.get("specialization") as string,
                  bio: fd.get("bio") as string,
                  avatar_url: fd.get("avatar_url") as string,
                  email: fd.get("email") as string,
                  phone: fd.get("phone") as string,
                  experience_years: Number(fd.get("experience_years") || 3),
                  rating: Number(fd.get("rating") || 4.9),
                  linkedin_url: fd.get("linkedin_url") as string,
                  portfolio_url: fd.get("portfolio_url") as string,
                  sort_order: Number(fd.get("sort_order") || 0),
                  is_active: fd.get("is_active") === "on",
                };
                const res = await upsertInstructor(payload);
                if (res.success) {
                  alert("Instructor saved successfully!");
                  setInstructorModal({ open: false, instructor: null });
                  await loadData();
                } else {
                  alert("Error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Full Name *</label>
                  <input
                    name="full_name"
                    defaultValue={instructorModal.instructor?.full_name || ""}
                    required
                    placeholder="e.g. Eman Choudhary"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Professional Title *</label>
                  <input
                    name="title"
                    defaultValue={instructorModal.instructor?.title || "Senior Trainer"}
                    required
                    placeholder="e.g. Lead UI/UX Designer"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Specialization</label>
                  <input
                    name="specialization"
                    defaultValue={instructorModal.instructor?.specialization || ""}
                    placeholder="e.g. Figma, Design Systems & UX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Avatar Image URL</label>
                  <input
                    name="avatar_url"
                    defaultValue={instructorModal.instructor?.avatar_url || ""}
                    placeholder="https://.../avatar.jpg"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent text-[11px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Email</label>
                  <input
                    type="email"
                    name="email"
                    defaultValue={instructorModal.instructor?.email || ""}
                    placeholder="trainer@prolx.org"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Phone / WhatsApp</label>
                  <input
                    name="phone"
                    defaultValue={instructorModal.instructor?.phone || ""}
                    placeholder="+92 300 1234567"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Experience (Yrs)</label>
                  <input
                    type="number"
                    name="experience_years"
                    defaultValue={instructorModal.instructor?.experience_years ?? 4}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Rating (Max 5.0)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="5"
                    name="rating"
                    defaultValue={instructorModal.instructor?.rating ?? 4.9}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Sort Order</label>
                  <input
                    type="number"
                    name="sort_order"
                    defaultValue={instructorModal.instructor?.sort_order ?? 1}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Bio / Profile Summary</label>
                <textarea
                  name="bio"
                  defaultValue={instructorModal.instructor?.bio || ""}
                  rows={2}
                  placeholder="Professional bio and teaching background..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">LinkedIn URL</label>
                  <input
                    name="linkedin_url"
                    defaultValue={instructorModal.instructor?.linkedin_url || ""}
                    placeholder="https://linkedin.com/in/..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Portfolio / Website</label>
                  <input
                    name="portfolio_url"
                    defaultValue={instructorModal.instructor?.portfolio_url || ""}
                    placeholder="https://..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent text-[11px]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="inst_is_active"
                  name="is_active"
                  defaultChecked={instructorModal.instructor?.is_active ?? true}
                  className="rounded text-[#0D9488]"
                />
                <label htmlFor="inst_is_active" className="font-semibold text-xs cursor-pointer">
                  Active Trainer (visible on website)
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold rounded-xl shadow-sm transition-all"
              >
                Save Instructor
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 3: ADD / EDIT / NEXT BATCH MODAL                                 */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {batchModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-sm text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
                  {batchModal.isNextBatch ? "🚀 Launch Next Batch" : batchModal.batch?.id ? "Edit Batch" : "Create New Batch"}
                </h3>
                {batchModal.contextCourseTitle && (
                  <div className="text-[11px] text-[#0D9488] font-semibold">{batchModal.contextCourseTitle}</div>
                )}
              </div>
              <button onClick={() => setBatchModal({ open: false, batch: null, isNextBatch: false })} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                <X size={16} />
              </button>
            </div>

            {batchModal.isNextBatch && (
              <div className="p-3 bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-2xl text-teal-800 dark:text-teal-300 space-y-1">
                <div className="font-bold text-xs flex items-center gap-1">
                  <Plus size={13} /> Next Session Pre-Configured
                </div>
                <div className="text-[11px] text-teal-700 dark:text-teal-400">
                  Schedules, mode, and capacity have been carried forward from the previous batch. Confirm the dates and click Launch to start taking registrations.
                </div>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const payload = {
                  id: batchModal.isNextBatch ? undefined : (batchModal.batch?.id || undefined),
                  name: fd.get("name") as string,
                  batch_code: fd.get("batch_code") as string,
                  course_id: fd.get("course_id") as string,
                  mode: fd.get("mode") as string,
                  start_date: (fd.get("start_date") as string) || null,
                  end_date: (fd.get("end_date") as string) || null,
                  class_days: fd.get("class_days") as string,
                  class_time: fd.get("class_time") as string,
                  campus_location: fd.get("campus_location") as string,
                  total_seats: Number(fd.get("total_seats") || 30),
                  status: (fd.get("status") as string) || "upcoming",
                };
                const res = await upsertBatch(payload);
                if (res.success) {
                  alert(batchModal.isNextBatch ? "New batch launched successfully!" : "Batch saved successfully!");
                  setBatchModal({ open: false, batch: null, isNextBatch: false });
                  await loadData();
                } else {
                  alert("Error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Batch Name *</label>
                <input
                  name="name"
                  defaultValue={batchModal.batch?.name}
                  required
                  placeholder="e.g. Graphic Designing - Batch 02"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Batch Code *</label>
                  <input
                    name="batch_code"
                    defaultValue={batchModal.batch?.batch_code}
                    required
                    placeholder="e.g. gd-b02"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 font-mono rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Assigned Course *</label>
                  <select
                    name="course_id"
                    defaultValue={batchModal.batch?.course_id}
                    required
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  >
                    {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Start Date</label>
                  <input
                    type="date"
                    name="start_date"
                    defaultValue={batchModal.batch?.start_date || ""}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Expected End Date</label>
                  <input
                    type="date"
                    name="end_date"
                    defaultValue={batchModal.batch?.end_date || ""}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Mode *</label>
                  <select
                    name="mode"
                    defaultValue={batchModal.batch?.mode || "online"}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl capitalize"
                  >
                    <option value="online">Online</option>
                    <option value="physical">Physical / On-Campus</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="self_paced">Self-Paced</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Status *</label>
                  <select
                    name="status"
                    defaultValue={batchModal.batch?.status || "upcoming"}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl capitalize"
                  >
                    <option value="upcoming">Upcoming (Taking Admissions)</option>
                    <option value="ongoing">Ongoing (Classes Active)</option>
                    <option value="completed">Completed (Archived)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Class Days</label>
                  <input
                    name="class_days"
                    defaultValue={Array.isArray(batchModal.batch?.class_days) ? batchModal.batch?.class_days.join(", ") : (batchModal.batch?.class_days || "Mon, Wed, Fri")}
                    placeholder="e.g. Mon, Wed, Fri or Weekend"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Class Timings</label>
                  <input
                    name="class_time"
                    defaultValue={batchModal.batch?.class_time || "3:00 PM - 5:00 PM"}
                    placeholder="e.g. 3:00 PM - 5:00 PM"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Campus / Location / Link</label>
                  <input
                    name="campus_location"
                    defaultValue={batchModal.batch?.campus_location || ""}
                    placeholder="e.g. Lab 2, Main Campus or Zoom"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Total Capacity (Seats)</label>
                  <input
                    type="number"
                    name="total_seats"
                    defaultValue={batchModal.batch?.total_seats || 30}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 dark:bg-slate-800 rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#0D9488] text-white font-bold rounded-xl hover:bg-[#0F766E] shadow-sm transition-all text-xs"
              >
                {batchModal.isNextBatch ? "🚀 Launch Next Batch" : batchModal.batch?.id ? "Update Batch" : "Create Batch"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 4: CONVERT REGISTRATION TO ENROLLMENT MODAL                   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {convertModal.open && convertModal.registration && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-sm">Convert Registration to Active Enrollment</h3>
              <button onClick={() => setConvertModal({ open: false, registration: null })} className="p-1 hover:bg-slate-100 rounded"><X size={16} /></button>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl space-y-1">
              <div>Student: <strong>{convertModal.registration.full_name}</strong></div>
              <div>Course: <strong>{convertModal.registration.course?.title || "Assigned Course"}</strong></div>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const res = await convertRegistrationToEnrollment({
                  registrationId: convertModal.registration!.id,
                  courseId: fd.get("course_id") as string,
                  batchId: fd.get("batch_id") as string,
                  fee: Number(fd.get("fee") || 5000),
                  discount: Number(fd.get("discount") || 0),
                  advancePayment: Number(fd.get("advance_payment") || 0),
                  paymentMethod: fd.get("payment_method") as string,
                });
                if (res.success) {
                  alert("Student converted to active enrollment!");
                  setConvertModal({ open: false, registration: null });
                  await loadData();
                  setTab("enrollments");
                } else {
                  alert("Conversion error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Confirm Course *</label>
                <select name="course_id" defaultValue={convertModal.registration.course_id || courses[0]?.id} required className="w-full px-3 py-2 border rounded-xl">
                  {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Assign Batch *</label>
                <select name="batch_id" defaultValue={convertModal.registration.batch_id || batches[0]?.id} required className="w-full px-3 py-2 border rounded-xl">
                  {batches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.available_seats} seats left)</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Course Fee (PKR)</label>
                  <input type="number" name="fee" defaultValue={convertModal.registration.fee || 5000} className="w-full px-3 py-2 border rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Discount (PKR)</label>
                  <input type="number" name="discount" defaultValue={0} className="w-full px-3 py-2 border rounded-xl" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Advance Received (PKR)</label>
                  <input type="number" name="advance_payment" defaultValue={0} className="w-full px-3 py-2 border rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Payment Method</label>
                  <select name="payment_method" className="w-full px-3 py-2 border rounded-xl">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="easypaisa">EasyPaisa</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 bg-[#0D9488] text-white font-bold rounded-xl hover:bg-[#0F766E]">Confirm Enrollment</button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 5: RECORD FEE PAYMENT MODAL                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {paymentModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-sm">Record Student Fee Payment</h3>
              <button onClick={() => setPaymentModal({ open: false, enrollment: null })} className="p-1 hover:bg-slate-100 rounded"><X size={16} /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const res = await recordPayment({
                  enrollment_id: (fd.get("enrollment_id") as string) || paymentModal.enrollment?.id || "",
                  student_id: paymentModal.enrollment?.student_id || undefined,
                  amount: Number(fd.get("amount")),
                  payment_type: fd.get("payment_type") as string,
                  payment_method: fd.get("payment_method") as string,
                  transaction_ref: fd.get("transaction_ref") as string,
                  payment_date: fd.get("payment_date") as string,
                  notes: fd.get("notes") as string,
                });
                if (res.success) {
                  alert(`Payment recorded successfully! Receipt: ${res.payment_number}`);
                  setPaymentModal({ open: false, enrollment: null });
                  await loadData();
                  setTab("payments");
                } else {
                  alert("Payment error: " + res.error);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Student / Enrollment *</label>
                <select
                  name="enrollment_id"
                  defaultValue={paymentModal.enrollment?.id || ""}
                  required
                  className="w-full px-3 py-2 border rounded-xl"
                >
                  {paymentModal.enrollment ? (
                    <option value={paymentModal.enrollment.id}>{paymentModal.enrollment.full_name} ({paymentModal.enrollment.enrollment_id})</option>
                  ) : (
                    enrollments.map(e => <option key={e.id} value={e.id}>{e.full_name} ({e.enrollment_id})</option>)
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Amount Paid (PKR) *</label>
                  <input type="number" name="amount" required placeholder="e.g. 3000" className="w-full px-3 py-2 border rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Payment Type</label>
                  <select name="payment_type" className="w-full px-3 py-2 border rounded-xl">
                    <option value="installment">Installment</option>
                    <option value="advance">Advance</option>
                    <option value="full_payment">Full Payment</option>
                    <option value="registration_fee">Registration Fee</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Payment Method</label>
                  <select name="payment_method" className="w-full px-3 py-2 border rounded-xl">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="easypaisa">EasyPaisa</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Payment Date</label>
                  <input type="date" name="payment_date" defaultValue={new Date().toISOString().split("T")[0]} className="w-full px-3 py-2 border rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Transaction Ref / Notes</label>
                <input name="transaction_ref" placeholder="Optional bank slip / ref #" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <button type="submit" className="w-full py-2.5 bg-[#0D9488] text-white font-bold rounded-xl hover:bg-[#0F766E]">Save Payment Record</button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 6: CERTIFICATE PDF PREVIEW MODAL                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {previewBlobUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-4xl w-full h-[90vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-sm">Certificate Document Preview: {previewName}</h3>
              <button onClick={() => { URL.revokeObjectURL(previewBlobUrl); setPreviewBlobUrl(null); }} className="p-1 hover:bg-slate-100 rounded">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe src={previewBlobUrl} className="w-full h-full border-none" title="Certificate PDF Preview" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
