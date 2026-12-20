// Production API Client for Roozzero Academy
// Handles all communication with the Express + MySQL backend

const API_BASE = "/api";
const TOKEN_KEY = "roozzero_auth_token";

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string, rememberMe = true) {
  try {
    if (rememberMe) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
    }
  } catch {}
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {}
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { disableRetry?: boolean } = {}
): Promise<T> {
  const { disableRetry = false, ...fetchOptions } = options;
  const url = `${API_BASE}${endpoint}`;
  const headers = new Headers(fetchOptions.headers || {});

  // Do not set Content-Type if sending FormData (browser sets boundary automatically)
  if (!(fetchOptions.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  // Attach session token in Authorization Bearer header for iframe compatibility
  const token = getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const retryDelays = disableRetry ? [] : [400, 800, 1500, 2500];
  let response: Response | undefined;
  let lastNetworkError: any;

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      response = await fetch(url, {
        ...fetchOptions,
        headers,
        credentials: "include" // sends & receives HttpOnly session cookies
      });

      // Retry on transient gateway/server boot statuses (502, 503, 504)
      if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      break;
    } catch (err: any) {
      lastNetworkError = err;
      if (attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      throw err;
    }
  }

  if (!response) {
    throw lastNetworkError || new Error("Network request failed");
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMsg = data?.error?.message || response.statusText || "Request failed";
    const error = new Error(errorMsg) as any;
    error.status = response.status;
    error.code = data?.error?.code;
    error.fields = data?.error?.fields;
    throw error;
  }

  return data;
}

function extractFilenameFromHeaders(res: Response, fallbackName = "download"): string {
  let fileName = fallbackName;
  const cd = res.headers.get("Content-Disposition") || "";
  const utf8Match = cd.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      fileName = decodeURIComponent(utf8Match[1].trim());
    } catch {
      fileName = fallbackName;
    }
  } else {
    const asciiMatch = cd.match(/filename\s*=\s*"?([^";]+)"?/i);
    if (asciiMatch?.[1]) {
      fileName = asciiMatch[1].trim();
    }
  }
  return fileName || fallbackName;
}

/**
 * Authenticated protected file download with full RFC 5987 UTF-8 filename extraction
 * (preserves Persian and Unicode filenames).
 */
export async function downloadProtectedFile(downloadUrl: string, fallbackName = "download"): Promise<void> {
  if (!downloadUrl) return;
  if (/^https?:\/\//i.test(downloadUrl)) {
    window.open(downloadUrl, "_blank", "noopener,noreferrer");
    return;
  }

  const headers = new Headers();
  const token = getAuthToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(downloadUrl, {
    method: "GET",
    headers,
    credentials: "include"
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Download failed (${res.status})`);
  }

  const fileName = extractFilenameFromHeaders(res, fallbackName);
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = fileName || "download";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

export interface ProtectedFilePreviewResult {
  fileName: string;
  mimeType: string;
  previewKind: "pdf" | "image" | "text" | "unsupported";
  blobUrl?: string;
  textContent?: string;
}

export async function fetchProtectedFileForPreview(
  fileUrl: string,
  fallbackName = "attachment"
): Promise<ProtectedFilePreviewResult> {
  const inlineUrl = fileUrl.includes("?")
    ? `${fileUrl}&disposition=inline`
    : `${fileUrl}?disposition=inline`;

  const headers = new Headers();
  const token = getAuthToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(inlineUrl, {
    method: "GET",
    headers,
    credentials: "include"
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Failed to open file (${res.status})`);
  }

  const fileName = extractFilenameFromHeaders(res, fallbackName);
  const mimeType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const ext = (fileName.split(".").pop() || "").toLowerCase();

  const textExts = ["txt", "md", "csv", "json", "py", "js", "ts", "tsx", "jsx", "css", "java", "c", "cpp", "log", "yml", "yaml"];
  const imageExts = ["png", "jpg", "jpeg", "webp", "gif"];

  if (mimeType === "application/pdf" || ext === "pdf") {
    const rawBlob = await res.blob();
    const pdfBlob = new Blob([rawBlob], { type: "application/pdf" });
    return {
      fileName,
      mimeType: "application/pdf",
      previewKind: "pdf",
      blobUrl: URL.createObjectURL(pdfBlob)
    };
  }

  if ((mimeType.startsWith("image/") && !mimeType.includes("svg")) || imageExts.includes(ext)) {
    const blob = await res.blob();
    return {
      fileName,
      mimeType: mimeType || "image/png",
      previewKind: "image",
      blobUrl: URL.createObjectURL(blob)
    };
  }

  if (mimeType === "text/plain" || textExts.includes(ext)) {
    const text = await res.text();
    const truncated =
      text.length > 250_000
        ? `${text.slice(0, 250_000)}\n\n... [Preview truncated; download full file to view complete contents]`
        : text;
    return {
      fileName,
      mimeType: "text/plain",
      previewKind: "text",
      textContent: truncated
    };
  }

  return {
    fileName,
    mimeType: mimeType || "application/octet-stream",
    previewKind: "unsupported"
  };
}

// -------------------------------------------------------------
// Authentication API
// -------------------------------------------------------------
export const authApi = {
  async register(data: { name: string; email: string; password: string; confirmPassword?: string; phone?: string }) {
    const res = await request<{ success: boolean; data: { user: any; token?: string } }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(data)
    });
    if (res.data?.token) {
      setAuthToken(res.data.token, false);
    }
    return res;
  },

  async login(data: { email: string; password: string; rememberMe?: boolean }) {
    const res = await request<{ success: boolean; data: { user: any; token?: string } }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data)
    });
    if (res.data?.token) {
      setAuthToken(res.data.token, !!data.rememberMe);
    }
    return res;
  },

  async logout() {
    clearAuthToken();
    return request<{ success: boolean; message: string }>("/auth/logout", {
      method: "POST"
    });
  },

  async getMe() {
    return request<{ success: boolean; data: { user: any } }>("/auth/me");
  },

  async updateProfile(data: { name?: string; phone?: string; bio?: string; specialization?: string }) {
    return request<{ success: boolean; data: { user: any } }>("/auth/profile", {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async forgotPassword(email: string) {
    return request<{ success: boolean; message: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email })
    });
  },

  async resetPassword(token: string, newPassword: string) {
    return request<{ success: boolean; message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword })
    });
  },

  async changePassword(currentPassword: string, newPassword: string) {
    return request<{ success: boolean; message: string }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    });
  },

  async getGoogleStatus() {
    return request<{ success: boolean; data: { configured: boolean; redirectUri: string } }>("/auth/google/status");
  },

  async getGoogleAuthUrl(mode: "login" | "signup" = "login") {
    return request<{ success: boolean; data: { url: string } }>(`/auth/google/url?mode=${mode}`);
  },

  async confirmGoogleLink(password: string) {
    const res = await request<{ success: boolean; data: { user: any; token?: string }; message?: string }>(
      "/auth/google/link-confirm",
      {
        method: "POST",
        body: JSON.stringify({ password })
      }
    );
    if (res.data?.token) {
      setAuthToken(res.data.token, true);
    }
    return res;
  },

  async cancelGoogleLink() {
    return request<{ success: boolean }>("/auth/google/link-cancel", {
      method: "POST"
    });
  }
};

// -------------------------------------------------------------
// Courses & Registration API
// -------------------------------------------------------------
export const coursesApi = {
  async getAll() {
    return request<{ success: boolean; data: any[] }>("/courses");
  },

  async getAllCourses() {
    return this.getAll();
  },

  async getCourses() {
    return this.getAll();
  },

  async getById(id: string) {
    return request<{ success: boolean; data: any }>(`/courses/${id}`);
  },

  async enroll(courseId: string, seasonId?: string) {
    return request<{ success: boolean; data: any }>(`/courses/${courseId}/enroll`, {
      method: "POST",
      body: JSON.stringify({ seasonId })
    });
  },

  async registerCourse(courseId: string, data: { studentName: string; studentEmail: string; studentPhone?: string; experienceLevel?: string; notes?: string }) {
    return request<{ success: boolean; data: any }>(`/courses/${courseId}/registrations`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  }
};

// -------------------------------------------------------------
// Student Portal API
// -------------------------------------------------------------
export const studentApi = {
  async getProfile() {
    return request<{ success: boolean; data: any }>("/student/profile");
  },

  async updateProfile(data: any) {
    return request<{ success: boolean; data: any }>("/student/profile", {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async uploadAvatar(formData: FormData) {
    return request<{ success: boolean; data: { avatarUrl: string } }>("/student/profile/avatar", {
      method: "POST",
      body: formData
    });
  },

  async removeAvatar() {
    return request<{ success: boolean; message: string }>("/student/profile/avatar", {
      method: "DELETE"
    });
  },

  async getCourses() {
    return request<{ success: boolean; data: any[]; enrollmentRequests?: any[] }>("/student/courses");
  },

  async getCourseById(id: string) {
    return request<{ success: boolean; data: any }>(`/student/courses/${id}`);
  },

  async getSessions() {
    return request<{ success: boolean; data: any[] }>("/student/sessions");
  },

  async joinSession(id: string) {
    return request<{ success: boolean; data: { sessionId: string; link: string; availability: any } }>(`/student/sessions/${id}/join`);
  },

  async getAssignments() {
    return request<{ success: boolean; data: any[] }>("/student/assignments");
  },

  async submitAssignment(assignmentId: string, formData: FormData) {
    return request<{ success: boolean; data: any; message?: string }>(`/student/assignments/${assignmentId}/submit`, {
      method: "POST",
      body: formData
    });
  },

  async getGrades() {
    return request<{ success: boolean; data: any[] }>("/student/grades");
  },

  async getResources() {
    return request<{ success: boolean; data: any[] }>("/student/resources");
  },

  async getDiscussions() {
    return request<{ success: boolean; data: any[] }>("/student/discussions");
  },

  async createDiscussion(data: { courseId: string; title: string; text: string }) {
    return request<{ success: boolean; data: any }>("/student/discussions", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async replyDiscussion(threadId: string, text: string) {
    return request<{ success: boolean; data: any }>(`/student/discussions/${threadId}/replies`, {
      method: "POST",
      body: JSON.stringify({ text })
    });
  },

  async getCourseFeedback(courseId: string) {
    return request<{ success: boolean; data: { adminFeedback: any[]; studentFeedback: any[]; myFeedback?: any | null } }>(
      `/student/courses/${encodeURIComponent(courseId)}/feedback`
    );
  },

  async submitCourseFeedback(courseId: string, data: { title?: string; content: string; rating: number }) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/student/courses/${encodeURIComponent(courseId)}/feedback`,
      {
        method: "POST",
        body: JSON.stringify(data)
      }
    );
  },

  async getAnnouncements() {
    return request<{ success: boolean; data: any[] }>("/student/announcements");
  },

  async getCertificates() {
    return request<{ success: boolean; data: any[] }>("/student/certificates");
  },

  async getCalendar() {
    return request<{ success: boolean; data: any[] }>("/student/calendar");
  },

  async getNotifications() {
    return request<{ success: boolean; data: any[]; unreadCount?: number }>("/student/notifications");
  },

  async markNotificationRead(id: string | number) {
    return request<{ success: boolean; data?: any; unreadCount?: number; message?: string }>(`/student/notifications/${id}/read`, {
      method: "PATCH"
    });
  },

  async markAllNotificationsRead() {
    return request<{ success: boolean; data?: any; unreadCount?: number; message?: string }>("/student/notifications/read-all", {
      method: "PATCH"
    });
  },

  async getTickets(courseId?: string) {
    const q = courseId && courseId !== "all" ? `?courseId=${encodeURIComponent(courseId)}` : "";
    return request<{ success: boolean; data: any[] }>(`/student/tickets${q}`);
  },

  async getTicketById(id: string) {
    return request<{ success: boolean; data: any }>(`/student/tickets/${encodeURIComponent(id)}`);
  },

  async createTicket(payload: FormData | { courseId: string; subject: string; message: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any }>("/student/tickets", {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async replyTicket(id: string, payload: FormData | { message: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any }>(`/student/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async getMessages() {
    return request<{ success: boolean; data: any[] }>("/student/messages");
  },

  async markMessageRead(id: string | number) {
    return request<{ success: boolean }>(`/student/messages/${id}/read`, {
      method: "PATCH"
    });
  },

  async replyMessage(id: string | number, replyText: string) {
    return request<{ success: boolean; message?: string; data?: any }>(`/student/messages/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ replyText })
    });
  },

  async sendMessage(data: { targetUserId?: string; subject: string; content: string }) {
    return request<{ success: boolean; data: any }>("/student/messages/send", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async getExams() {
    return request<{ success: boolean; data: any[] }>("/student/exams");
  },

  async getExamDetail(id: string) {
    return request<{ success: boolean; data: any }>(`/student/exams/${encodeURIComponent(id)}`);
  },

  async startExamAttempt(id: string) {
    return request<{ success: boolean; resumed?: boolean; data: { attempt: any; exam: any } }>(`/student/exams/${encodeURIComponent(id)}/start`, {
      method: "POST"
    });
  },

  async saveExamAnswer(
    examId: string,
    attemptId: string,
    payload: {
      questionId: string;
      selectedOptionIds?: string[];
      booleanAnswer?: boolean | null;
      textAnswer?: string;
      currentQuestionIndex?: number;
    }
  ) {
    return request<{ success: boolean; data: { questionId: string; currentQuestionIndex: number; savedAt: string } }>(
      `/student/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/answer`,
      {
        method: "PUT",
        body: JSON.stringify(payload)
      }
    );
  },

  async submitExamAttempt(examId: string, attemptId: string, payload?: { answers?: Record<string, any>; autoSubmitted?: boolean }) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/student/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/submit`,
      {
        method: "POST",
        body: JSON.stringify(payload || {})
      }
    );
  },

  async getExamAttempt(examId: string, attemptId: string) {
    return request<{ success: boolean; data: any }>(
      `/student/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}`
    );
  },

  async submitExam(id: string, notes?: string) {
    return request<{ success: boolean; data: any }>(`/student/exams/${id}/submit`, {
      method: "POST",
      body: JSON.stringify({ notes })
    });
  }
};

// -------------------------------------------------------------
// Teacher Dashboard API
// -------------------------------------------------------------
export const teacherApi = {
  async getDashboard() {
    return request<{ success: boolean; data: any }>("/teacher/dashboard");
  },

  async getCourses() {
    return request<{ success: boolean; data: any[] }>("/teacher/courses");
  },

  async getStudents(courseId?: string) {
    if (courseId) {
      return request<{ success: boolean; data: any[] }>(`/teacher/courses/${courseId}/students`);
    }
    return request<{ success: boolean; data: any[] }>("/teacher/students");
  },

  async getSessions() {
    return request<{ success: boolean; data: any[] }>("/teacher/sessions");
  },

  async getAssignments() {
    return request<{ success: boolean; data: any[] }>("/teacher/assignments");
  },

  async getAssignmentSubmissions(assignmentId: string) {
    return request<{ success: boolean; data: { assignment: any; submissions: any[] } }>(
      `/teacher/assignments/${encodeURIComponent(assignmentId)}/submissions`
    );
  },

  async getDiscussions() {
    return request<{ success: boolean; data: any[] }>("/teacher/discussions");
  },

  async replyDiscussion(threadId: string, text: string) {
    return request<{ success: boolean; data: any }>(`/teacher/discussions/${threadId}/replies`, {
      method: "POST",
      body: JSON.stringify({ text })
    });
  },

  async getResources(params?: { search?: string; fileType?: string; courseId?: string }) {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.fileType && params.fileType !== "all") q.set("fileType", params.fileType);
    if (params?.courseId && params.courseId !== "all") q.set("courseId", params.courseId);
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request<{ success: boolean; data: any[] }>(`/teacher/resources${qs}`);
  },

  async createSession(courseId: string, data: any) {
    return request<{ success: boolean; data: any }>(`/teacher/courses/${courseId}/sessions`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateSession(id: string, data: any) {
    return request<{ success: boolean; data?: any; message?: string }>(`/teacher/sessions/${id}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async deleteSession(id: string) {
    return request<{ success: boolean }>(`/teacher/sessions/${id}`, {
      method: "DELETE"
    });
  },

  async joinSession(id: string) {
    return request<{ success: boolean; data: { sessionId: string; link: string; availability: any } }>(`/teacher/sessions/${id}/join`);
  },

  async createAssignment(courseId: string, payload: FormData | any) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/courses/${courseId}/assignments`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateAssignment(id: string, payload: FormData | any) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data?: any; message?: string }>(`/teacher/assignments/${id}`, {
      method: "PUT",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async gradeSubmission(submissionId: string, grade: number, feedback?: string) {
    return request<{ success: boolean }>(`/teacher/submissions/${submissionId}/grade`, {
      method: "PUT",
      body: JSON.stringify({ grade, feedback })
    });
  },

  async uploadResource(courseId: string, payload: FormData | { title: string; description?: string; externalUrl?: string; fileType?: string; category?: string; visibility?: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/courses/${courseId}/resources`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateResource(courseId: string, resourceId: string, payload: FormData | { title?: string; description?: string; externalUrl?: string; fileType?: string; category?: string; visibility?: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/courses/${courseId}/resources/${resourceId}`, {
      method: "PUT",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async deleteCourseResource(courseId: string, resourceId: string) {
    return request<{ success: boolean; message?: string }>(`/teacher/courses/${courseId}/resources/${resourceId}`, {
      method: "DELETE"
    });
  },

  async deleteCourseAssignment(courseId: string, assignmentId: string) {
    return request<{ success: boolean; message?: string }>(`/teacher/courses/${courseId}/assignments/${assignmentId}`, {
      method: "DELETE"
    });
  },

  async createTicket(payload: FormData | { subject: string; message: string; category?: string; priority?: string; courseId?: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message?: string }>("/teacher/tickets", {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async getTickets(params?: { courseId?: string; status?: string; ticketType?: string; priority?: string; category?: string }) {
    const q = new URLSearchParams();
    if (params?.courseId && params.courseId !== "all") q.set("courseId", params.courseId);
    if (params?.status && params.status !== "all") q.set("status", params.status);
    if (params?.ticketType && params.ticketType !== "all") q.set("ticketType", params.ticketType);
    if (params?.priority && params.priority !== "all") q.set("priority", params.priority);
    if (params?.category && params.category !== "all") q.set("category", params.category);
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request<{ success: boolean; data: any[] }>(`/teacher/tickets${qs}`);
  },

  async getTicketById(id: string) {
    return request<{ success: boolean; data: any }>(`/teacher/tickets/${encodeURIComponent(id)}`);
  },

  async replyTicket(id: string, payload: FormData | { message: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any }>(`/teacher/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateTicketStatus(
    id: string,
    status: "Open" | "Waiting for Admin" | "Waiting for Teacher" | "Waiting for Student" | "Resolved" | "Closed"
  ) {
    return request<{ success: boolean; data: { id: string; status: string }; message?: string }>(`/teacher/tickets/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  },

  async createCourseDiscussion(courseId: string, data: { title: string; text: string }) {
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/courses/${courseId}/discussions`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async getCourseFeedback(courseId: string) {
    return request<{ success: boolean; data: { adminFeedback: any[]; studentFeedback: any[] } }>(`/teacher/courses/${courseId}/feedback`);
  },

  async getCourseWorkspace(courseId: string) {
    return request<{ success: boolean; data: any }>(`/teacher/courses/${courseId}/workspace`);
  },

  async getMessages() {
    return request<{ success: boolean; data: any[] }>("/teacher/messages");
  },

  async markMessageRead(id: string | number) {
    return request<{ success: boolean }>(`/teacher/messages/${id}/read`, {
      method: "PATCH"
    });
  },

  async replyMessage(id: string | number, replyText: string) {
    return request<{ success: boolean; message: string; data?: any }>(`/teacher/messages/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ replyText })
    });
  },

  async getMessageThread(id: string | number) {
    return request<{ success: boolean; data: any[]; conversationStatus?: "open" | "closed"; closedAt?: string | null }>(`/teacher/messages/${id}/thread`);
  },

  async requestNewCourse(data: any) {
    return request<{ success: boolean; message: string; data: any }>("/teacher/courses/request", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateCourseProposal(id: string, data: any) {
    return request<{ success: boolean; message: string; data: any }>(`/teacher/courses/${id}/proposal`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async deleteCourseProposal(id: string) {
    return request<{ success: boolean; message: string }>(`/teacher/courses/${id}/proposal`, {
      method: "DELETE"
    });
  },

  async resubmitCourseProposal(id: string) {
    return request<{ success: boolean; message: string; data?: any }>(`/teacher/courses/${id}/resubmit`, {
      method: "POST"
    });
  },

  async updateCourseSyllabus(id: string, syllabus: any[]) {
    return request<{ success: boolean; data: any[]; message: string; pendingApproval?: boolean; pendingRevision?: any }>(`/teacher/courses/${id}/syllabus`, {
      method: "PUT",
      body: JSON.stringify({ syllabus })
    });
  },

  async uploadCourseImage(formData: FormData) {
    return request<{ success: boolean; url: string; filename: string }>("/teacher/courses/upload-image", {
      method: "POST",
      body: formData
    });
  },

  async sendMessage(data: { targetUserId?: string; subject: string; content: string }) {
    return request<{ success: boolean; data: any }>("/teacher/messages/send", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async getProfile() {
    return request<{ success: boolean; data: any }>("/teacher/profile");
  },

  async updateProfile(data: any) {
    return request<{ success: boolean; data: any }>("/teacher/profile", {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async uploadAvatar(formData: FormData) {
    return request<{ success: boolean; data: { avatarUrl: string } }>("/teacher/profile/avatar", {
      method: "POST",
      body: formData
    });
  },

  async removeAvatar() {
    return request<{ success: boolean; message: string }>("/teacher/profile/avatar", {
      method: "DELETE"
    });
  },

  async changePassword(currentPassword: string, newPassword: string) {
    return request<{ success: boolean; message: string }>("/teacher/profile/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    });
  },

  async getExams() {
    return request<{ success: boolean; data: any[] }>("/teacher/exams");
  },

  async getExamById(id: string) {
    return request<{ success: boolean; data: any }>(`/teacher/exams/${encodeURIComponent(id)}`);
  },

  async createExam(data: any) {
    return request<{ success: boolean; data: any; message?: string }>("/teacher/exams", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateExam(id: string, data: any) {
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/exams/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async submitExamForApproval(id: string) {
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/exams/${encodeURIComponent(id)}/submit-approval`, {
      method: "POST"
    });
  },

  async deleteExam(id: string) {
    return request<{ success: boolean; message?: string }>(`/teacher/exams/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async getExamAttempts(id: string) {
    return request<{ success: boolean; data: { exam: any; attempts: any[] } }>(`/teacher/exams/${encodeURIComponent(id)}/attempts`);
  },

  async getExamAttemptDetail(examId: string, attemptId: string) {
    return request<{ success: boolean; data: any }>(`/teacher/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}`);
  },

  async gradeExamAttempt(
    examId: string,
    attemptId: string,
    payload: { questionGrades?: Array<{ questionId: string; score: number; feedback?: string }>; teacherFeedback?: string; publishResults?: boolean }
  ) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/teacher/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/grade`,
      {
        method: "PUT",
        body: JSON.stringify(payload)
      }
    );
  },

  async publishExamResults(examId: string) {
    return request<{ success: boolean; data: any; message?: string }>(`/teacher/exams/${encodeURIComponent(examId)}/publish-results`, {
      method: "POST"
    });
  }
};

// -------------------------------------------------------------
// Administrator Dashboard API
// -------------------------------------------------------------
export const adminApi = {
  async getDashboard() {
    return request<{ success: boolean; data: any }>("/admin/dashboard");
  },

  async getProfile() {
    return request<{ success: boolean; data: any }>("/admin/profile");
  },

  async updateProfile(data: any) {
    return request<{ success: boolean; data: any }>("/admin/profile", {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async uploadAvatar(formData: FormData) {
    return request<{ success: boolean; data: { avatarUrl: string } }>("/admin/profile/avatar", {
      method: "POST",
      body: formData
    });
  },

  async removeAvatar() {
    return request<{ success: boolean; message: string }>("/admin/profile/avatar", {
      method: "DELETE"
    });
  },

  async changePassword(currentPassword: string, newPassword: string) {
    return request<{ success: boolean; message: string }>("/admin/profile/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    });
  },

  async getUsers(params?: { page?: number; limit?: number; search?: string; roleId?: number; role?: string }) {
    const query = new URLSearchParams();
    if (params?.page) query.set("page", params.page.toString());
    if (params?.limit) query.set("limit", params.limit.toString());
    if (params?.search) query.set("search", params.search);
    if (params?.roleId) query.set("roleId", params.roleId.toString());
    if (params?.role) query.set("role", params.role);

    return request<{ success: boolean; data: { users: any[]; total: number; totalPages: number } }>(`/admin/users?${query.toString()}`);
  },

  async getUserProfile(id: string) {
    return request<{ success: boolean; data: { user: any } }>(`/admin/users/${encodeURIComponent(id)}`);
  },

  async updateUserRole(id: string, role: "User" | "Student" | "Teacher" | string) {
    return request<{ success: boolean; data: any }>(`/admin/users/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role })
    });
  },

  async createUser(data: any) {
    return request<{ success: boolean; data: any }>("/admin/users", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateUser(id: string, data: any) {
    return request<{ success: boolean }>(`/admin/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async deleteUser(id: string) {
    return request<{
      success: boolean;
      message?: string;
      data?: { id: string; name?: string; email?: string; deleted?: boolean };
    }>(`/admin/users/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async getMessages() {
    return request<{ success: boolean; data: any[] }>("/admin/messages");
  },

  async markMessageRead(id: string | number, isRead = true) {
    return request<{ success: boolean; isRead?: boolean; unreadCount?: number }>(`/admin/messages/${id}/read`, {
      method: "PATCH",
      body: JSON.stringify({ isRead })
    });
  },

  async updateMessageStatus(id: string | number, status: "open" | "closed") {
    return request<{ success: boolean; data?: { id: string | number; status: "open" | "closed"; closedAt?: string | null }; message?: string }>(`/admin/messages/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  },

  async replyMessage(id: string | number, replyText: string) {
    return request<{ success: boolean; message?: string; unreadCount?: number }>(`/admin/messages/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ replyText })
    });
  },

  async sendMessage(data: {
    recipientType: string;
    targetUserId?: string;
    targetUserIds?: string[];
    courseId?: string;
    seasonId?: string;
    subject: string;
    content: string;
    attachments?: any[];
  }) {
    return request<{ success: boolean; data: any }>("/admin/messages/send", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async getSentMessages() {
    return request<{ success: boolean; data: any[] }>("/admin/messages/sent");
  },

  async deleteMessage(id: string) {
    return request<{ success: boolean; message: string }>(`/admin/messages/${id}`, {
      method: "DELETE"
    });
  },

  async getActivityLogs() {
    return request<{ success: boolean; data: any[] }>("/admin/activity-logs");
  },

  async getLoginHistory() {
    return request<{ success: boolean; data: any[] }>("/admin/login-history");
  },

  async getEnrollments() {
    return request<{ success: boolean; data: any[] }>("/admin/enrollments");
  },

  async updateEnrollment(id: string | number, data: { status?: string; progress?: number; avgGrade?: number; rejectionReason?: string }) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/enrollments/${id}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async approveEnrollment(id: string | number) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/enrollments/${id}/approve`, {
      method: "PATCH"
    });
  },

  async rejectEnrollment(id: string | number, reason?: string) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/enrollments/${id}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ reason: reason || "" })
    });
  },

  async joinSession(id: string) {
    return request<{ success: boolean; data: { sessionId: string; link: string; availability: any } }>(`/admin/sessions/${id}/join`);
  },

  async getCertificates() {
    return request<{ success: boolean; data: any[] }>("/admin/certificates");
  },

  async getEligibleCertificates() {
    return request<{ success: boolean; data: any[] }>("/admin/certificates/eligible");
  },

  async issueCertificate(studentId: string, courseId: string) {
    return request<{ success: boolean; data: any; message?: string }>("/admin/certificates/issue", {
      method: "POST",
      body: JSON.stringify({ studentId, courseId })
    });
  },

  async updateCertificateStatus(id: string, status: string) {
    return request<{ success: boolean }>(`/admin/certificates/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status })
    });
  },

  async getSecurityPolicies() {
    return request<{
      success: boolean;
      data: {
        policies: {
          twoFactorEnabled: boolean;
          sessionTimeout: string;
          enforcePasswordPolicy: boolean;
          updatedAt: string | null;
          updatedBy: string | null;
        };
        metrics: {
          activeSessions: number;
          failedLoginAttempts: number;
          recentEvents: any[];
        };
      };
    }>("/admin/security-policies");
  },

  async updateSecurityPolicies(payload: {
    twoFactorEnabled: boolean;
    sessionTimeout: string;
    enforcePasswordPolicy: boolean;
  }) {
    return request<{ success: boolean; message?: string; data: any }>("/admin/security-policies", {
      method: "PUT",
      body: JSON.stringify(payload)
    });
  },

  async getAnnouncements() {
    return request<{ success: boolean; data: any[] }>("/admin/announcements");
  },

  async createAnnouncement(data: { title: string; description: string; courseId?: string; audience?: string; status?: string }) {
    return request<{ success: boolean; data: any }>("/admin/announcements", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async deleteAnnouncement(id: string) {
    return request<{ success: boolean; message: string }>(`/admin/announcements/${id}`, {
      method: "DELETE"
    });
  },

  async getCourseSeasons() {
    return request<{ success: boolean; data: any[] }>("/admin/course-seasons");
  },

  async getTeachers() {
    return request<{ success: boolean; data: any[] }>("/admin/teachers");
  },

  async getAllCourses() {
    return request<{ success: boolean; data: any[] }>("/admin/courses");
  },

  async getCourses() {
    return this.getAllCourses();
  },

  async togglePublishCourse(id: string, isPublished: boolean) {
    return request<{ success: boolean; isPublished: boolean; status: string; message: string }>(`/admin/courses/${id}/publish`, {
      method: "PATCH",
      body: JSON.stringify({ isPublished })
    });
  },

  async updateCourseSyllabus(id: string, syllabus: any[]) {
    return request<{ success: boolean; data: any[]; message: string }>(`/admin/courses/${id}/syllabus`, {
      method: "POST",
      body: JSON.stringify({ syllabus })
    });
  },

  async approveCourseProposal(id: string, publish?: boolean) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${id}/approve`, {
      method: "PATCH",
      body: JSON.stringify({ publish: Boolean(publish) })
    });
  },

  async rejectCourseProposal(id: string, reason: string) {
    return request<{ success: boolean; message: string; data?: any }>(`/admin/courses/${id}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ reason, notes: reason })
    });
  },

  async getCourseSyllabusRevisions(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/syllabus-revisions`);
  },

  async approveSyllabusRevision(courseId: string, revisionId: string) {
    return request<{ success: boolean; message: string; data?: any }>(`/admin/courses/${courseId}/syllabus-revisions/${revisionId}/approve`, {
      method: "PATCH"
    });
  },

  async rejectSyllabusRevision(courseId: string, revisionId: string, reason: string) {
    return request<{ success: boolean; message: string; data?: any }>(`/admin/courses/${courseId}/syllabus-revisions/${revisionId}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ reason })
    });
  },

  async uploadCourseImage(formData: FormData) {
    return request<{ success: boolean; url: string; filename: string }>("/admin/courses/upload-image", {
      method: "POST",
      body: formData
    });
  },

  async getUnreadMessagesCount() {
    return request<{ success: boolean; count: number; contactCount?: number; internalCount?: number }>("/admin/messages/unread-count");
  },

  async createCourse(data: any) {
    return request<{ success: boolean; data: any; message?: string }>("/admin/courses", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateCourse(id: string, data: any) {
    return request<{ success: boolean; data?: any; message: string }>(`/admin/courses/${id}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async deleteCourse(id: string) {
    return request<{ success: boolean; data?: any; message: string }>(`/admin/courses/${id}`, {
      method: "DELETE"
    });
  },

  async getCourseDetails(id: string) {
    return request<{ success: boolean; data: any }>(`/admin/courses/${id}`);
  },

  async getCourseDetail(id: string) {
    return this.getCourseDetails(id);
  },

  async assignCourseTeacher(courseId: string, teacherId: string | null) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/teacher`, {
      method: "PUT",
      body: JSON.stringify({ teacherId })
    });
  },

  async getAvailableStudents(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/available-students`);
  },

  async getCourseAvailableStudents(courseId: string) {
    return this.getAvailableStudents(courseId);
  },

  async enrollStudent(courseId: string, studentId: string, seasonId?: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/enroll`, {
      method: "POST",
      body: JSON.stringify({ studentId, seasonId })
    });
  },

  async enrollStudentInCourse(courseId: string, studentId: string, seasonId?: string) {
    return this.enrollStudent(courseId, studentId, seasonId);
  },

  async removeStudentFromCourse(courseId: string, studentId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/enroll/${studentId}`, {
      method: "DELETE"
    });
  },

  async getCourseLessons(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/lessons`);
  },

  async addCourseLesson(courseId: string, data: any) {
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/lessons`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async createLesson(courseId: string, data: any) {
    return this.addCourseLesson(courseId, data);
  },

  async updateCourseLesson(courseId: string, lessonId: string, data: any) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/lessons/${lessonId}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async updateLesson(courseId: string, lessonId: string, data: any) {
    return this.updateCourseLesson(courseId, lessonId, data);
  },

  async deleteCourseLesson(courseId: string, lessonId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/lessons/${lessonId}`, {
      method: "DELETE"
    });
  },

  async deleteLesson(courseId: string, lessonId: string) {
    return this.deleteCourseLesson(courseId, lessonId);
  },

  // Course Resources (Admin Course Workspace)
  async getCourseResources(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/resources`);
  },

  async createCourseResource(courseId: string, payload: FormData | { title: string; description?: string; externalUrl?: string; fileType?: string; visibility?: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/resources`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateCourseResource(courseId: string, resourceId: string, payload: FormData | { title?: string; description?: string; externalUrl?: string; fileType?: string; visibility?: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/resources/${resourceId}`, {
      method: "PUT",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async deleteCourseResource(courseId: string, resourceId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/resources/${resourceId}`, {
      method: "DELETE"
    });
  },

  // Course Assignments (Admin Course Workspace)
  async getCourseAssignments(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/assignments`);
  },

  async createCourseAssignment(courseId: string, payload: FormData | {
    title: string;
    description?: string;
    instructions?: string;
    publishDate?: string;
    startDate?: string;
    dueDate: string;
    maxPoints?: number;
    status?: string;
    attachmentUrl?: string;
    attachmentName?: string;
  }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/assignments`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateCourseAssignment(courseId: string, assignmentId: string, payload: FormData | {
    title?: string;
    description?: string;
    instructions?: string;
    publishDate?: string;
    startDate?: string;
    dueDate?: string;
    maxPoints?: number;
    status?: string;
    attachmentUrl?: string;
    attachmentName?: string;
  }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/assignments/${assignmentId}`, {
      method: "PUT",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async deleteCourseAssignment(courseId: string, assignmentId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/assignments/${assignmentId}`, {
      method: "DELETE"
    });
  },

  // Course Discussions (Admin Course Workspace)
  async getCourseDiscussions(courseId: string) {
    return request<{ success: boolean; data: any[] }>(`/admin/courses/${courseId}/discussions`);
  },

  async createCourseDiscussion(courseId: string, data: { title: string; text: string }) {
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/discussions`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async replyCourseDiscussion(courseId: string, threadId: string, text: string) {
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/discussions/${threadId}/replies`, {
      method: "POST",
      body: JSON.stringify({ text })
    });
  },

  async updateCourseDiscussionStatus(courseId: string, threadId: string, status: "Closed" | "Open" | "Replied" | "New") {
    return request<{ success: boolean; data: { id: string; status: string }; message: string }>(`/admin/courses/${courseId}/discussions/${threadId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  },

  async deleteCourseDiscussion(courseId: string, threadId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/discussions/${threadId}`, {
      method: "DELETE"
    });
  },

  // Course Feedback (Admin Course Workspace - Admin Feedback separated from Student Feedback)
  async getCourseFeedback(courseId: string) {
    return request<{ success: boolean; data: { adminFeedback: any[]; studentFeedback: any[] } }>(`/admin/courses/${courseId}/feedback`);
  },

  async createCourseFeedback(courseId: string, data: { title?: string; content: string; visibility?: "Visible" | "Internal" }) {
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/feedback`, {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateCourseFeedback(courseId: string, feedbackId: string, data: { title?: string; content?: string; visibility?: "Visible" | "Internal" }) {
    return request<{ success: boolean; data: any; message: string }>(`/admin/courses/${courseId}/feedback/${feedbackId}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async deleteCourseFeedback(courseId: string, feedbackId: string) {
    return request<{ success: boolean; message: string }>(`/admin/courses/${courseId}/feedback/${feedbackId}`, {
      method: "DELETE"
    });
  },

  async getExams() {
    return request<{ success: boolean; data: any[] }>("/admin/exams");
  },

  async getExamById(id: string) {
    return request<{ success: boolean; data: any }>(`/admin/exams/${encodeURIComponent(id)}`);
  },

  async createExam(data: any) {
    return request<{ success: boolean; data: any; message?: string }>("/admin/exams", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },

  async updateExam(id: string, data: any) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/exams/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async publishExamToStudents(id: string) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/exams/${encodeURIComponent(id)}/publish-exam`, {
      method: "POST"
    });
  },

  async approveOrRejectExam(id: string, action: "approve" | "reject", notes?: string) {
    return request<{ success: boolean; data: any; message?: string }>(`/admin/exams/${encodeURIComponent(id)}/approval`, {
      method: "PATCH",
      body: JSON.stringify({ action, notes })
    });
  },

  async publishExamResults(id: string) {
    return request<{ success: boolean; data?: any; message: string }>(`/admin/exams/${encodeURIComponent(id)}/publish`, {
      method: "PATCH"
    });
  },

  async getExamAttempts(id: string) {
    return request<{ success: boolean; data: { exam: any; attempts: any[] } }>(`/admin/exams/${encodeURIComponent(id)}/attempts`);
  },

  async getExamAttemptDetail(examId: string, attemptId: string) {
    return request<{ success: boolean; data: any }>(`/admin/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}`);
  },

  async gradeExamAttempt(
    examId: string,
    attemptId: string,
    payload: { questionGrades?: Array<{ questionId: string; score: number; feedback?: string }>; teacherFeedback?: string; publishResults?: boolean }
  ) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/admin/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/grade`,
      {
        method: "PUT",
        body: JSON.stringify(payload)
      }
    );
  },

  async deleteExam(id: string) {
    return request<{ success: boolean; message: string }>(`/admin/exams/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async getResources(params?: { search?: string; fileType?: string; courseId?: string }) {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.fileType && params.fileType !== "all") q.set("fileType", params.fileType);
    if (params?.courseId && params.courseId !== "all") q.set("courseId", params.courseId);
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request<{ success: boolean; data: any[] }>(`/admin/resources${qs}`);
  },

  async getTickets(params?: { ticketType?: string; status?: string; search?: string }) {
    const q = new URLSearchParams();
    if (params?.ticketType && params.ticketType !== "all") q.set("ticketType", params.ticketType);
    if (params?.status && params.status !== "all") q.set("status", params.status);
    if (params?.search) q.set("search", params.search);
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request<{ success: boolean; data: any[] }>(`/admin/tickets${qs}`);
  },

  async getTicketById(id: string) {
    return request<{ success: boolean; data: any }>(`/admin/tickets/${encodeURIComponent(id)}`);
  },

  async replyTicket(id: string, payload: FormData | { message: string }) {
    const isFormData = payload instanceof FormData;
    return request<{ success: boolean; data: any }>(`/admin/tickets/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: isFormData ? payload : JSON.stringify(payload)
    });
  },

  async updateTicketStatus(
    id: string,
    status: "Open" | "Waiting for Admin" | "Waiting for Teacher" | "Waiting for Student" | "Resolved" | "Closed"
  ) {
    return request<{ success: boolean; data: { id: string; status: string }; message?: string }>(`/admin/tickets/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  },

  async getNotifications(filter: "all" | "unread" | "deleted" = "all") {
    return request<{
      success: boolean;
      data: any[];
      counts?: { active: number; unread: number; deleted: number };
      unreadCount?: number;
    }>(`/admin/notifications?filter=${encodeURIComponent(filter)}`);
  },

  async markNotificationRead(id: string) {
    return request<{
      success: boolean;
      data?: { id: string; isRead: boolean };
      counts?: { active: number; unread: number; deleted: number };
      unreadCount?: number;
      message?: string;
    }>(`/admin/notifications/${encodeURIComponent(id)}/read`, {
      method: "PATCH"
    });
  },

  async markAllNotificationsRead() {
    return request<{
      success: boolean;
      counts?: { active: number; unread: number; deleted: number };
      unreadCount?: number;
      message?: string;
    }>("/admin/notifications/read-all", {
      method: "PATCH"
    });
  },

  async deleteNotification(id: string) {
    return request<{
      success: boolean;
      data?: { id: string; isDeleted: boolean };
      counts?: { active: number; unread: number; deleted: number };
      unreadCount?: number;
      message?: string;
    }>(`/admin/notifications/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async restoreNotification(id: string) {
    return request<{
      success: boolean;
      data?: { id: string; isDeleted: boolean };
      counts?: { active: number; unread: number; deleted: number };
      unreadCount?: number;
      message?: string;
    }>(`/admin/notifications/${encodeURIComponent(id)}/restore`, {
      method: "PATCH"
    });
  }
};

// -------------------------------------------------------------
// CMS API
// -------------------------------------------------------------
export const cmsApi = {
  async getCms() {
    return request<{ success: boolean; data: any }>("/cms");
  },

  async updateSection(section: string, data: any) {
    return request<{ success: boolean; message: string }>(`/cms/${section}`, {
      method: "PUT",
      body: JSON.stringify(data)
    });
  },

  async uploadMedia(formData: FormData) {
    return request<{ success: boolean; data: any }>("/cms/media/upload", {
      method: "POST",
      body: formData
    });
  },

  async getMediaFiles() {
    return request<{ success: boolean; data: any[] }>("/cms/media/files");
  }
};

// -------------------------------------------------------------
// Contact & Certificates API
// -------------------------------------------------------------
export const contactApi = {
  async sendMessage(data: { name: string; email: string; phone?: string; subject?: string; message: string }) {
    return request<{ success: boolean; message: string }>("/contact", {
      method: "POST",
      body: JSON.stringify(data)
    });
  }
};

export const certificateApi = {
  async verify(token: string) {
    return request<{ success: boolean; data: any }>(`/certificates/verify/${token}`);
  }
};

// -------------------------------------------------------------
// Course Final Evaluation, Attendance & Certification API
// -------------------------------------------------------------
export const evaluationApi = {
  async getCourseOverview(courseId: string) {
    return request<{ success: boolean; data: any }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/overview`
    );
  },

  async getCourseConfig(courseId: string) {
    return request<{ success: boolean; data: any }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/config`
    );
  },

  async updateCourseConfig(
    courseId: string,
    payload: {
      examWeight: number;
      assignmentWeight: number;
      attendanceWeight: number;
      passingScore: number;
      certificateMinScore: number;
      allowMissingComponentOverride: boolean;
      gradeScale: Array<{ letter: string; minScore: number; gpa: number }>;
    }
  ) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/config`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
        disableRetry: true
      }
    );
  },

  async getAttendance(courseId: string) {
    return request<{ success: boolean; data: any }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/attendance`
    );
  },

  async saveSessionAttendance(
    courseId: string,
    sessionId: string,
    records: Array<{ studentId: string; status: "Present" | "Absent" | "Late" | "Excused"; notes?: string }>
  ) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/sessions/${encodeURIComponent(sessionId)}/attendance`,
      {
        method: "PUT",
        body: JSON.stringify({ records }),
        disableRetry: true
      }
    );
  },

  async getStudentDetail(courseId: string, studentId: string) {
    return request<{ success: boolean; data: any }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/students/${encodeURIComponent(studentId)}/detail`
    );
  },

  async submitTeacherEvaluation(
    courseId: string,
    studentId: string,
    payload: {
      proposedScore?: number | null;
      teacherNotes?: string;
      overrideReason?: string;
    }
  ) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/students/${encodeURIComponent(studentId)}/submit`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        disableRetry: true
      }
    );
  },

  async reviewStudentEvaluation(
    courseId: string,
    studentId: string,
    payload: {
      action:
        | "approve"
        | "reject"
        | "request_revision"
        | "correct_approved"
        | "fail"
        | "reverse_failure";
      approvedScore?: number | null;
      adminNotes?: string;
      issueCertificate?: boolean;
      overrideConfirmed?: boolean;
      overrideReason?: string;
      calculationMethod?: "available_weights_redistributed" | "manual_score" | "zero_for_missing";
      failureReason?: string;
      visibleToStudent?: boolean;
      revokeCertificate?: boolean;
      finalScore?: number | null;
    }
  ) {
    return request<{
      success: boolean;
      data: any;
      message?: string;
      error?: { code?: string; message?: string; missingComponents?: string[]; missingComponentDetails?: any[] };
    }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/students/${encodeURIComponent(studentId)}/review`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        disableRetry: true
      }
    );
  },

  async issueCertificate(courseId: string, studentId: string) {
    return request<{ success: boolean; data: any; message?: string }>(
      `/evaluations/courses/${encodeURIComponent(courseId)}/students/${encodeURIComponent(studentId)}/issue-certificate`,
      {
        method: "POST",
        disableRetry: true
      }
    );
  },

  async getMyEvaluations() {
    return request<{ success: boolean; data: any[] }>("/evaluations/student/me");
  }
};

