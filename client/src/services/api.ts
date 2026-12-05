// Base API URL configuration with VITE_API_URL environment variable support
const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const CLEAN_API_URL = RAW_API_URL.replace(/\/+$/, '');
const API_URL = CLEAN_API_URL.endsWith('/api') ? CLEAN_API_URL : `${CLEAN_API_URL}/api`;

export interface NotificationPreferences {
  newFileUploaded: boolean;
  groupAnnouncements: boolean;
  addedToGroup: boolean;
  emailNotifications: boolean;
}

export interface User {
  id: string;
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  role?: string;
  isVerified?: boolean;
  isActive?: boolean;
  googleLinked?: boolean;
  authProvider?: string;
  notificationPreferences?: NotificationPreferences;
  createdAt?: string;
  updatedAt?: string;
  rollNumber?: string;
  rollNo?: string;
  department?: string;
  semester?: string;
  division?: string;
  batch?: string;
}

export interface HierarchyItem {
  _id: string;
  type: 'department' | 'semester' | 'division' | 'batch';
  name: string;
  value: string;
  parentId?: string | null;
  isActive?: boolean;
  googleLinked?: boolean;
  authProvider?: string;
}

export interface Group {
  id: string;
  _id: string;
  name: string;
  description?: string;
  inviteCode: string;
  createdBy?: any;
  createdAt?: string;
  role?: 'admin' | 'member';
  memberCount?: number;
  fileCount?: number;
}

export interface GroupMemberItem {
  _id: string;
  memberId: string;
  userId: string;
  name: string;
  email: string;
  avatar?: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface FileItem {
  id: string;
  _id: string;
  originalName: string;
  fileSize: number;
  size: string;
  mimeType: string;
  uploadedBy: {
    _id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  groupId: {
    _id: string;
    name: string;
    inviteCode: string;
  };
  storageKey?: string;
  thumbnailKey?: string;
  thumbnailUrl?: string | null;
  thumbnailStatus?: 'pending' | 'processing' | 'completed' | 'failed' | 'not_applicable';
  thumbnailVersion?: number;
  createdAt: string;
  canDelete?: boolean;
}

export interface ActivityItem {
  _id: string;
  userId: {
    _id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  groupId: {
    _id: string;
    name: string;
    inviteCode?: string;
  };
  fileId?: {
    _id: string;
    originalName: string;
    mimeType: string;
    fileSize: number;
  } | null;
  action: 'created_group' | 'joined_group' | 'uploaded_file' | 'deleted_file' | 'removed_member';
  details?: string;
  createdAt: string;
}

export interface DashboardStats {
  totalGroups: number;
  totalMembers: number;
  totalFiles: number;
  recentActivity: ActivityItem[];
}

export interface AdminMetrics {
  overview: {
    totalUsers: number;
    activeUsersCount: number;
    deactivatedUsersCount: number;
    verifiedUsersCount: number;
    adminUsersCount: number;
    totalGroups: number;
    totalFiles: number;
    totalStorageBytes: number;
    formattedTotalStorage: string;
    avgFileSizeBytes: number;
    formattedAvgFileSize: string;
  };
  engagement: {
    dau: number;
    wau: number;
    mau: number;
    engagementRatio: number;
  };
  storageBreakdown: {
    category: string;
    count: number;
    bytes: number;
    formattedSize: string;
    percentage: number;
  }[];
  activityTrend: {
    date: string;
    uploadsCount: number;
    uploadBytes: number;
    formattedUploadBytes: string;
    activityCount: number;
    activeUsers: number;
  }[];
  recentActivities: {
    _id: string;
    action: string;
    details: string;
    createdAt: string;
    userId?: {
      _id: string;
      name: string;
      email: string;
      avatar?: string;
      role: string;
    };
    groupId?: {
      _id: string;
      name: string;
      inviteCode: string;
    };
    fileId?: {
      _id: string;
      originalName: string;
      fileSize: number;
    };
  }[];
}

export interface AdminUserItem {
  id: string;
  _id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatar?: string;
  isActive: boolean;
  isVerified: boolean;
  lastLogin?: string;
  createdAt: string;
  groupsCount: number;
  filesCount: number;
  storageBytes: number;
  formattedStorage: string;
}

export interface AdminGroupItem {
  id: string;
  _id: string;
  name: string;
  description: string;
  inviteCode: string;
  createdAt: string;
  createdBy?: {
    _id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  memberCount: number;
  fileCount: number;
  totalBytes: number;
  formattedStorage: string;
}

export interface AdminFileItem {
  id: string;
  _id: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  formattedSize: string;
  storageKey: string;
  fileUrl?: string;
  createdAt: string;
  category: string;
  uploadedBy?: {
    _id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  group?: {
    _id: string;
    name: string;
    inviteCode: string;
  };
}

export interface AdminStorageTelemetry {
  totalBytes: number;
  formattedTotalStorage: string;
  totalFiles: number;
  categoryBreakdown: {
    category: string;
    count: number;
    bytes: number;
    formattedSize: string;
    percentage: number;
  }[];
  largestFiles: {
    id: string;
    name: string;
    category: string;
    fileSize: number;
    formattedSize: string;
    groupName: string;
    uploaderName: string;
    createdAt: string;
  }[];
  topGroups: {
    id: string;
    name: string;
    inviteCode: string;
    bytes: number;
    fileCount: number;
    formattedSize: string;
    percentage: number;
  }[];
  topUsers: {
    id: string;
    name: string;
    email: string;
    avatar?: string;
    bytes: number;
    fileCount: number;
    formattedSize: string;
    percentage: number;
  }[];
}

export const getAuthToken = () => localStorage.getItem('token');
export const setAuthToken = (token: string) => localStorage.setItem('token', token);
export const removeAuthToken = () => localStorage.removeItem('token');
export const getUserInfo = (): User | null => {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
};
export const setUserInfo = (user: any) => localStorage.setItem('user', JSON.stringify(user));

const authHeaders = (): Record<string, string> => {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function getError(res: Response): Promise<string> {
  if (res.status === 401) {
    removeAuthToken();
    localStorage.removeItem('user');
    window.dispatchEvent(new Event('auth:unauthorized'));
  }
  try {
    const data = await res.json();
    return data.message || JSON.stringify(data);
  } catch {
    return await res.text();
  }
}

const getHeaders = () => ({ ...authHeaders(), 'Content-Type': 'application/json' });

export const api = {
  // Authentication
  login: async (credentials: { email: string; password: string }): Promise<{ token: string; user: User; requiresVerification?: boolean; email?: string; devOtp?: string; message?: string }> => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    if (!res.ok) {
      const errorText = await getError(res);
      try {
        const parsed = JSON.parse(errorText);
        if (parsed.requiresVerification) {
          return parsed;
        }
      } catch {}
      throw new Error(errorText);
    }
    return res.json();
  },

  register: async (userData: {
    name: string;
    email: string;
    password: string;
    avatar?: string;
    rollNumber?: string;
    department?: string;
    semester?: string;
    division?: string;
    batch?: string;
  }): Promise<{ message: string; email: string; requiresVerification: boolean; devOtp?: string; token?: string; user?: User }> => {
    const res = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getHierarchies: async (): Promise<HierarchyItem[]> => {
    const res = await fetch(`${API_URL}/hierarchy`);
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  verifyRegistration: async (data: { email: string; otp: string }): Promise<{ token: string; user: User; message: string }> => {
    const res = await fetch(`${API_URL}/auth/verify-registration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  googleSignup: async (idToken: string): Promise<{ message: string; email: string; requiresVerification?: boolean; requiresPasswordSetup?: boolean; name?: string; avatar?: string; devOtp?: string }> => {
    const res = await fetch(`${API_URL}/auth/google/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  completeGoogleSignup: async (idToken: string, password: string): Promise<{ message: string; email: string; requiresVerification: boolean; devOtp?: string }> => {
    const res = await fetch(`${API_URL}/auth/google/complete-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, password }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  googleLogin: async (idToken: string): Promise<{ token: string; user: User; message: string; requiresVerification?: boolean; requiresPasswordSetup?: boolean; email?: string; name?: string; avatar?: string }> => {
    const res = await fetch(`${API_URL}/auth/google/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const text = await res.text();
    if (!res.ok) {
      try {
        const parsed = JSON.parse(text);
        if (parsed.requiresVerification) return parsed;
        throw new Error(parsed.message || text);
      } catch (e: any) {
        throw new Error(e?.message || text);
      }
    }
    return JSON.parse(text);
  },

  linkGoogleAccount: async (idToken: string): Promise<{ token: string; user: User; message: string }> => {
    const res = await fetch(`${API_URL}/auth/google/link`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ idToken }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  resendOtp: async (data: { email: string; purpose?: string }): Promise<{ message: string; devOtp?: string }> => {
    const res = await fetch(`${API_URL}/auth/resend-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  forgotPassword: async (data: { email: string }): Promise<{ message: string; email: string; devOtp?: string }> => {
    const res = await fetch(`${API_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  resetPassword: async (data: { email: string; otp: string; newPassword: string }): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getMe: async (): Promise<User & { token?: string }> => {
    const res = await fetch(`${API_URL}/auth/me`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    const data = await res.json();
    if (data?.token) setAuthToken(data.token);
    if (data?.id || data?._id) { const { token: _t, ...userOnly } = data; setUserInfo(userOnly); }
    return data;
  },

  updateProfile: async (data: { name?: string; avatar?: string; password?: string }): Promise<{ token: string; user: User }> => {
    const res = await fetch(`${API_URL}/auth/profile`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // Groups
  getGroups: async (): Promise<Group[]> => {
    const res = await fetch(`${API_URL}/groups`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getGroup: async (groupId: string): Promise<Group> => {
    const res = await fetch(`${API_URL}/groups/${groupId}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  createGroup: async (data: { name: string; description?: string }): Promise<{ group: Group }> => {
    const res = await fetch(`${API_URL}/groups`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  joinGroup: async (inviteCode: string): Promise<{ message: string; group: Group }> => {
    const res = await fetch(`${API_URL}/groups/join`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ inviteCode }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getGroupMembers: async (groupId: string): Promise<GroupMemberItem[]> => {
    const res = await fetch(`${API_URL}/groups/${groupId}/members`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  removeGroupMember: async (groupId: string, userId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/groups/${groupId}/members/${userId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  updateGroup: async (groupId: string, data: { name?: string; description?: string }): Promise<{ group: Group }> => {
    const res = await fetch(`${API_URL}/groups/${groupId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteGroup: async (groupId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/groups/${groupId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getGroupActivity: async (groupId: string): Promise<ActivityItem[]> => {
    const res = await fetch(`${API_URL}/groups/${groupId}/activity`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // Files
  uploadFile: async (groupId: string, file: File, thumbnail?: Blob | null): Promise<{ message: string; file: FileItem }> => {
    const formData = new FormData();
    formData.append('groupId', groupId);
    formData.append('file', file);
    if (thumbnail) {
      formData.append('thumbnail', thumbnail, 'thumbnail.webp');
    }

    const res = await fetch(`${API_URL}/files/upload`, {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getGroupFiles: async (
    groupId: string,
    params?: { q?: string; type?: string; sort?: string; uploaderId?: string; page?: number; limit?: number }
  ): Promise<FileItem[]> => {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);
    if (params?.uploaderId) query.append('uploaderId', params.uploaderId);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));

    const res = await fetch(`${API_URL}/files/group/${groupId}?${query.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getGroupFilesPaginated: async (
    groupId: string,
    params?: { q?: string; type?: string; sort?: string; uploaderId?: string; page?: number; limit?: number }
  ): Promise<{ files: FileItem[]; pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean } }> => {
    const query = new URLSearchParams({ paginated: 'true' });
    if (params?.q) query.append('q', params.q);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);
    if (params?.uploaderId) query.append('uploaderId', params.uploaderId);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));

    const res = await fetch(`${API_URL}/files/group/${groupId}?${query.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getThumbnailRawUrl: (fileId: string): string => `${API_URL}/files/${fileId}/thumbnail?raw=true`,
  getAvatarRawUrl: (userId: string): string => `${API_URL}/users/avatar/${userId}`,
  getThumbnailStatus: async (fileId: string): Promise<{ thumbnailStatus: string; thumbnailUrl: string | null }> => {
    const res = await fetch(`${API_URL}/files/${fileId}/thumbnail`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAllFiles: async (params?: { q?: string; type?: string; sort?: string; groupId?: string }): Promise<FileItem[]> => {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);
    if (params?.groupId && params.groupId !== 'all') query.append('groupId', params.groupId);

    const res = await fetch(`${API_URL}/files?${query.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getMyUploads: async (params?: { q?: string; type?: string; sort?: string; groupId?: string }): Promise<FileItem[]> => {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);
    if (params?.groupId && params.groupId !== 'all') query.append('groupId', params.groupId);

    const res = await fetch(`${API_URL}/files/my-uploads?${query.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getSharedWithMe: async (params?: { q?: string; type?: string; sort?: string; groupId?: string }): Promise<FileItem[]> => {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);
    if (params?.groupId && params.groupId !== 'all') query.append('groupId', params.groupId);

    const res = await fetch(`${API_URL}/files/shared-with-me?${query.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteFile: async (fileId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/files/${fileId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getDownloadUrl: (fileId: string): string => {
    return `${API_URL}/files/${fileId}/download?token=${getAuthToken()}&redirect=true`;
  },

  getPreview: async (fileId: string): Promise<{
    previewUrl: string;
    previewType?: 'pdf' | 'image' | 'html' | 'slides' | 'text' | 'unsupported';
    previewHtml?: string | null;
    previewSlides?: { slideNumber: number; title: string; bullets: string[] }[] | null;
    previewText?: string | null;
    file: FileItem;
  }> => {
    const res = await fetch(`${API_URL}/files/${fileId}/preview`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // Dashboard Overview
  getDashboard: async (): Promise<DashboardStats> => {
    const res = await fetch(`${API_URL}/dashboard`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // User Profile
  getUserProfile: async (userId: string): Promise<{ user: User; commonGroups: Group[]; files: FileItem[]; isSelf: boolean }> => {
    const res = await fetch(`${API_URL}/users/${userId}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // Account Management
  uploadAvatar: async (file: File): Promise<{ message: string; user: User }> => {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await fetch(`${API_URL}/users/account/avatar`, {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  removeAvatar: async (): Promise<{ message: string; user: User }> => {
    const res = await fetch(`${API_URL}/users/account/avatar`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  requestEmailChange: async (newEmail: string): Promise<{ message: string; email: string }> => {
    const res = await fetch(`${API_URL}/users/account/change-email/request`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ newEmail }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  verifyEmailChange: async (newEmail: string, otp: string): Promise<{ message: string; token: string; user: User }> => {
    const res = await fetch(`${API_URL}/users/account/change-email/verify`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ newEmail, otp }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  changePassword: async (data: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/users/account/password`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  logoutAllDevices: async (): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/users/account/logout-all`, {
      method: 'POST',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  updateNotificationPreferences: async (
    prefs: NotificationPreferences
  ): Promise<{ message: string; user: User }> => {
    const res = await fetch(`${API_URL}/users/account/notifications`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(prefs),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteAccount: async (password: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/users/account`, {
      method: 'DELETE',
      headers: getHeaders(),
      body: JSON.stringify({ password }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // ==============================================================
  // WEBSITE PLATFORM ADMINISTRATOR ENDPOINTS
  // ==============================================================
  getAdminMetrics: async (): Promise<AdminMetrics> => {
    const res = await fetch(`${API_URL}/admin/metrics`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminUsers: async (params?: { search?: string; status?: string; role?: string }): Promise<AdminUserItem[]> => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.status && params.status !== 'all') query.append('status', params.status);
    if (params?.role && params.role !== 'all') query.append('role', params.role);

    const res = await fetch(`${API_URL}/admin/users?${query.toString()}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  updateAdminUserStatus: async (userId: string, isActive: boolean): Promise<{ message: string; user: any }> => {
    const res = await fetch(`${API_URL}/admin/users/${userId}/status`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ isActive }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  updateAdminUserRole: async (userId: string, role: 'user' | 'admin'): Promise<{ message: string; user: any }> => {
    const res = await fetch(`${API_URL}/admin/users/${userId}/role`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ role }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteAdminUser: async (userId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/admin/users/${userId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminGroups: async (params?: { search?: string }): Promise<AdminGroupItem[]> => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);

    const res = await fetch(`${API_URL}/admin/groups?${query.toString()}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteAdminGroup: async (groupId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/admin/groups/${groupId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminFiles: async (params?: { search?: string; type?: string; sort?: string }): Promise<AdminFileItem[]> => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.type && params.type !== 'all') query.append('type', params.type);
    if (params?.sort) query.append('sort', params.sort);

    const res = await fetch(`${API_URL}/admin/files?${query.toString()}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteAdminFile: async (fileId: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_URL}/admin/files/${fileId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  // FileShare AI Study Assistant
  startAIAnalysis: async (fileId: string, retry = false): Promise<AIAnalysisStatusResponse> => {
    const res = await fetch(`${API_URL}/ai/analyze/${fileId}`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ retry }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAIAnalysisStatus: async (fileId: string): Promise<AIAnalysisStatusResponse> => {
    const res = await fetch(`${API_URL}/ai/analysis/${fileId}/status`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  listAIConversations: async (fileId: string): Promise<{ conversations: AIConversationItem[] }> => {
    const res = await fetch(`${API_URL}/ai/conversations?fileId=${encodeURIComponent(fileId)}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  createAIConversation: async (
    fileId: string,
    title?: string,
    answerMode: 'document_only' | 'document_plus_general' = 'document_only'
  ): Promise<{ conversation: AIConversationItem }> => {
    const res = await fetch(`${API_URL}/ai/conversations`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ fileId, title, answerMode }),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  updateAIConversation: async (
    conversationId: string,
    data: { title?: string; answerMode?: 'document_only' | 'document_plus_general' }
  ): Promise<{ conversation: AIConversationItem }> => {
    const res = await fetch(`${API_URL}/ai/conversations/${conversationId}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  deleteAIConversation: async (conversationId: string): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/ai/conversations/${conversationId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAIMessages: async (
    conversationId: string
  ): Promise<{ conversation: AIConversationItem; messages: AIMessageItem[] }> => {
    const res = await fetch(`${API_URL}/ai/conversations/${conversationId}/messages`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  streamAIChatMessage: async (
    conversationId: string,
    message: string,
    answerMode: 'document_only' | 'document_plus_general',
    handlers: {
      onChunk: (text: string) => void;
      onDone: (payload: { userMessage: AIMessageItem; assistantMessage: AIMessageItem; conversation: AIConversationItem }) => void;
      onError: (msg: string) => void;
    },
    signal?: AbortSignal
  ): Promise<void> => {
    const res = await fetch(`${API_URL}/ai/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ message, answerMode }),
      signal,
    });

    if (!res.ok) {
      throw new Error(await getError(res));
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('Streaming not supported by browser');

    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = 'message';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const rawJson = line.slice(5).trim();
          try {
            const parsed = JSON.parse(rawJson);
            if (currentEvent === 'chunk' && typeof parsed.text === 'string') {
              handlers.onChunk(parsed.text);
            } else if (currentEvent === 'done') {
              handlers.onDone(parsed);
            } else if (currentEvent === 'error') {
              handlers.onError(parsed.message || 'Streaming error');
            }
          } catch {
            // Ignore partial JSON frames
          }
        }
      }
    }
  },

  getNotifications: async (
    limit = 5,
    cursor?: string | null,
    signal?: AbortSignal
  ): Promise<{ notifications: ActivityItem[]; nextCursor: string | null; hasMore: boolean }> => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set('cursor', cursor);
    const res = await fetch(`${API_URL}/notifications?${query.toString()}`, {
      headers: getHeaders(),
      signal,
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminLogs: async (params?: { search?: string; category?: string; limit?: number }): Promise<{ logs: AdminLogItem[]; total: number }> => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.category && params.category !== 'all') query.append('category', params.category);
    if (params?.limit) query.append('limit', String(params.limit));

    const res = await fetch(`${API_URL}/admin/logs?${query.toString()}`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminAI: async (): Promise<AdminAITelemetry> => {
    const res = await fetch(`${API_URL}/admin/ai`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  submitFeedback: async (formData: FormData): Promise<{
    success: boolean;
    referenceId: string;
    status: string;
    emailDeliveryStatus: string;
    message: string;
  }> => {
    const res = await fetch(`${API_URL}/feedback`, {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },

  getAdminStorage: async (): Promise<AdminStorageTelemetry> => {
    const res = await fetch(`${API_URL}/admin/storage`, { headers: getHeaders() });
    if (!res.ok) throw new Error(await getError(res));
    return res.json();
  },
};

export interface AISourceReference {
  pageNumber: number;
  sectionTitle: string;
  excerpt: string;
}

export interface AIAnalysisData {
  overview: {
    title: string;
    subject: string;
    introduction: string;
    summary: string;
    topicsCovered: string[];
    structure: string[];
  };
  detailedExplanation: Array<{
    topic: string;
    explanation: string;
    example?: string;
    terminology?: string[];
    pageReference?: string;
  }>;
  importantPoints: {
    facts: string[];
    definitions: Array<{ term: string; definition: string }>;
    formulas: string[];
    comparisons: Array<{ title: string; points: string[] }>;
    keyObservations: string[];
  };
  chapterWise: Array<{
    chapterTitle: string;
    summary: string;
    detailedTopics: string[];
    definitions: Array<{ term: string; definition: string }>;
    keyPoints: string[];
    examples: string[];
    pageReferences: string;
    potentialExamQuestions: string[];
  }>;
  examPreparation: {
    disclaimer: string;
    twoMarkQuestions: Array<{ question: string; answer: string }>;
    fiveMarkQuestions: Array<{ question: string; answer: string }>;
    eightTenMarkQuestions: Array<{ question: string; answer: string }>;
    comparisonQuestions: Array<{ question: string; answer: string }>;
    mcqs: Array<{
      question: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
    }>;
  };
  quickRevision: {
    shortNotes: string[];
    formulaSheet: string[];
    keyDifferences: string[];
    lastMinuteSummary: string;
  };
}

export interface AIAnalysisStatusResponse {
  cached?: boolean;
  status: 'not_started' | 'queued' | 'extracting' | 'analyzing' | 'completed' | 'failed';
  progressStage: string;
  errorMessage?: string | null;
  provider: string;
  model: string;
  file: {
    _id: string;
    originalName: string;
    fileSize: number;
    mimeType: string;
    groupId: string;
    groupName: string;
    createdAt?: string;
  };
  analysis?: AIAnalysisData | null;
  totalPages?: number;
  chunkCount?: number;
  ocrUsed?: boolean;
  completedAt?: string | null;
}

export interface AIConversationItem {
  _id: string;
  fileId: string;
  groupId: string;
  userId: string;
  title: string;
  answerMode: 'document_only' | 'document_plus_general';
  messageCount: number;
  lastMessageAt: string;
  createdAt?: string;
}

export interface AIMessageItem {
  _id: string;
  conversationId: string;
  sender: 'user' | 'assistant';
  message: string;
  answerMode?: 'document_only' | 'document_plus_general';
  sourceReferences?: AISourceReference[];
  createdAt: string;
}

export interface AdminLogItem {
  id: string;
  category: 'files' | 'groups' | 'ai' | 'moderation';
  action: string;
  details: string;
  status: 'success' | 'info' | 'error';
  actorName: string;
  actorEmail: string;
  groupName: string;
  createdAt: string;
}

export interface AdminAITelemetry {
  dateKey: string;
  config: {
    provider: string;
    defaultModel: string;
    paidTierEnabled: boolean;
    killSwitchActive: boolean;
    maxRpm: number;
    chatConcurrency: number;
    workerConcurrency: number;
    pricingPer1MTokens: { inputUsd: number; outputUsd: number };
  };
  limits: {
    userDailyRequests: number;
    userDailyTokens: number;
    globalDailyRequests: number;
    globalDailyTokens: number;
  };
  models: Array<{
    id: string;
    provider: string;
    role: string;
    tier: string;
    allowed: boolean;
    rpmLimit: number;
    inputCostPer1MUsd: number;
    outputCostPer1MUsd: number;
  }>;
  todayUsage: {
    requestCount: number;
    analysisRequests: number;
    chatRequests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  topUsersToday: Array<{
    userId: string;
    name: string;
    email: string;
    requestCount: number;
    analysisRequests: number;
    chatRequests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  allTimeStats: {
    requestCount: number;
    analysisRequests: number;
    chatRequests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    totalAnalyses: number;
    analysisCounts: Record<string, number>;
    totalConversations: number;
    totalMessages: number;
    totalChunks: number;
  };
  recentAnalyses: Array<{
    id: string;
    fileName: string;
    groupName: string;
    model: string;
    status: string;
    totalPages: number;
    chunkCount: number;
    ocrUsed: boolean;
    totalTokens: number;
    estimatedCostUsd: number;
    completedAt?: string | null;
    createdAt: string;
  }>;
}
