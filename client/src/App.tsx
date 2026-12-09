import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { QueryClient, QueryClientProvider, useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, getAuthToken, getUserInfo, removeAuthToken, setUserInfo, User, Group, FileItem } from "./services/api";

// Public Pages
import { LandingPage } from "./pages/LandingPage";
import { AuthPage } from "./pages/AuthPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { AdminPage } from "./pages/AdminPage";
import { AccountPage } from "./pages/AccountPage";
import { AIStudyPage } from "./pages/AIStudyPage";
import { PublicPageView, PublicPageRoute } from "./pages/PublicPages";
import { FeedbackPage } from "./pages/FeedbackPage";
import { FeedbackWidget } from "./components/FeedbackWidget";
import { ToastProvider, useToast } from "./components/Toast/ToastContext";

// Authenticated Application Components
import WaveBackground from "./components/WaveBackground";
import { LeftSidebar } from "./components/LeftSidebar";
import { GroupWorkspace } from "./components/GroupWorkspace";
import { GroupInfoDrawer } from "./components/GroupInfoDrawer";
import {
  CreateGroupModal,
  JoinGroupModal,
  UploadModal,
  PreviewModal,
  DeleteModal,
  SettingsModal,
  NotificationsModal,
} from "./components/Modals";

import {
  CACHE_TTL,
  clearAllUserCaches,
  invalidateGroupCaches,
  invalidateGroupFilesCache,
  invalidateThumbForFile,
  readUserCache,
  writeUserCache,
} from "./utils/clientCache";
import {
  THUMB_PRIORITY,
  cancelGroupPrefetch,
  fetchAndCacheThumbnailBlob,
  getCachedThumbnailBlob,
} from "./utils/thumbnailCache";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

// Global Top Glowing Page Loading Bar
function PageLoadingBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="global-page-loading-bar-wrap" aria-hidden="true">
      <div className="global-page-loading-bar" />
    </div>
  );
}

// Standalone Preview Route (/app/preview/:fileId) for files dragged to a new tab or window
function StandaloneFilePreview({
  fileId,
  onBack,
}: {
  fileId: string;
  onBack: (groupId?: string) => void;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["standalone-preview", fileId],
    queryFn: () => api.getPreview(fileId),
    retry: 1,
  });

  useEffect(() => {
    document.title = data?.file?.originalName
      ? `Preview - ${data.file.originalName} | FileShare`
      : "Preview | FileShare";
  }, [data?.file?.originalName]);

  if (isLoading) {
    return (
      <div className="preview-container">
        <div className="preview-body">
          <div className="preview-loading">
            <div className="spinner" />
            <span>Loading file preview...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data?.file) {
    return (
      <div className="not-found-page-root">
        <div className="not-found-card">
          <h1 className="not-found-title">Preview Unavailable</h1>
          <p className="not-found-desc">
            {(error as Error)?.message || "Could not load the requested file."}
          </p>
          <div className="not-found-actions">
            <button className="primary-btn" onClick={() => onBack()}>
              Return to Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  const targetGroupId = data.file.groupId?._id || (data.file.groupId as any)?.id;
  return (
    <PreviewModal
      file={data.file}
      onClose={() => onBack(targetGroupId)}
    />
  );
}

export function AppContent() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Authentication State
  const [user, setUser] = useState<User | null>(() => getUserInfo());
  const isAuthenticated = Boolean(user && getAuthToken());
  const userId = user?.id || user?._id || null;

  // Routing State
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || "/");
  const [isPageLoading, setIsPageLoading] = useState(true);

  // Navigation helper with loading indicator trigger
  const navigate = useCallback((path: string, replace = false) => {
    setIsPageLoading(true);
    if (replace) {
      window.history.replaceState({}, "", path);
    } else {
      window.history.pushState({}, "", path);
    }
    setCurrentPath(path);
  }, []);

  // Listen to browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setIsPageLoading(true);
      setCurrentPath(window.location.pathname || "/");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Complete page loading animation smoothly
  useEffect(() => {
    if (!isPageLoading) return;
    const timer = setTimeout(() => {
      setIsPageLoading(false);
    }, 450);
    return () => clearTimeout(timer);
  }, [isPageLoading, currentPath]);

  // Listen to 401 unauthorized events
  useEffect(() => {
    const handleUnauthorized = () => {
      clearAllUserCaches(queryClient);
      removeAuthToken();
      localStorage.removeItem("user");
      setUser(null);
      navigate("/login");
    };
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, [navigate, queryClient]);

  // Cross-tab profile / avatar sync (e.g. when updated in /account)
  useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === "user" && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue) as User;
          const updatedId = updated?.id || updated?._id;
          setUser(updated);
          if (updatedId) {
            writeUserCache(updatedId, "auth-me", updated);
            queryClient.setQueryData(["auth-me", updatedId], updated);
          }
        } catch {
          // Ignore malformed storage event
        }
      }
    };
    window.addEventListener("storage", handleStorageSync);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("fs_avatar_sync");
        bc.onmessage = (evt) => {
          if (evt.data?.type === "avatar-updated" && evt.data?.userId === userId) {
            void queryClient.invalidateQueries({ queryKey: ["auth-me", userId] });
          }
        };
      } catch {}
    }

    return () => {
      window.removeEventListener("storage", handleStorageSync);
      if (bc) bc.close();
    };
  }, [queryClient, userId]);

  // Cached 90-day session & profile refresh (deduplicated + 5-min freshness)
  const cachedAuthMe = useMemo(
    () => readUserCache<User>(userId, "auth-me", CACHE_TTL.PROFILE_MS),
    [userId]
  );

  useQuery({
    queryKey: ["auth-me", userId],
    queryFn: async () => {
      const freshUser = await api.getMe();
      const freshId = freshUser.id || freshUser._id;
      writeUserCache(freshId, "auth-me", freshUser);
      setUser(freshUser);
      setUserInfo(freshUser);
      return freshUser;
    },
    enabled: Boolean(isAuthenticated && userId),
    staleTime: CACHE_TTL.PROFILE_MS,
    initialData: cachedAuthMe?.data,
    initialDataUpdatedAt: cachedAuthMe?.updatedAt,
  });

  // Logout handler
  const handleLogout = () => {
    clearAllUserCaches(queryClient, userId);
    removeAuthToken();
    localStorage.removeItem("user");
    setUser(null);
    navigate("/login");
  };

  // Auth Success Handler
  const handleAuthSuccess = (authUser: User) => {
    const newId = authUser.id || authUser._id;
    if (userId && newId && userId !== newId) {
      clearAllUserCaches(queryClient, userId);
    }
    setUser(authUser);
    setUserInfo(authUser);
    if (newId) {
      writeUserCache(newId, "auth-me", authUser);
      queryClient.setQueryData(["auth-me", newId], authUser);
    }

    // Check if user was trying to access a protected URL before being redirected to login
    const savedRedirect = sessionStorage.getItem("redirect_after_login");
    if (savedRedirect && (savedRedirect.startsWith("/app") || savedRedirect.startsWith("/account") || savedRedirect.startsWith("/admin") || savedRedirect.startsWith("/ai-study"))) {
      sessionStorage.removeItem("redirect_after_login");
      navigate(savedRedirect);
    } else {
      navigate("/app");
    }
  };

  // ==============================================================
  // PROTECTED WORKSPACE STATE & LOGIC
  // ==============================================================
  // Parse active group ID from URL: /app/groups/:groupId
  const groupRouteMatch = currentPath.match(/^\/app\/groups\/([a-zA-Z0-9_-]+)(?:\/members\/([a-zA-Z0-9_-]+))?/);
  const urlGroupId = groupRouteMatch ? groupRouteMatch[1] : null;
  const urlMemberId = groupRouteMatch ? groupRouteMatch[2] : null;

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(urlGroupId);
  const [mobileView, setMobileView] = useState<"sidebar" | "workspace">(urlGroupId ? "workspace" : "sidebar");
  const [isGroupInfoOpen, setIsGroupInfoOpen] = useState(false);
  const [activeMemberFilter, setActiveMemberFilter] = useState<{
    id: string;
    name: string;
    avatar?: string;
  } | null>(null);

  // Modals state
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Active file preview & delete modals
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [isReloadingAfterPreview, setIsReloadingAfterPreview] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<FileItem | null>(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);
  const [isDeleteGroupModalOpen, setIsDeleteGroupModalOpen] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);

  // Synchronize URL with selected group when on /app
  const navigateToGroup = (groupId: string, memberId?: string) => {
    setSelectedGroupId(groupId);
    setIsGroupInfoOpen(false);
    setMobileView("workspace");

    if (memberId) {
      navigate(`/app/groups/${groupId}/members/${memberId}`);
    } else {
      setActiveMemberFilter(null);
      navigate(`/app/groups/${groupId}`);
    }
  };

  // Sync selected group & member filter from URL (supports reload & browser history navigation)
  useEffect(() => {
    if (urlGroupId) {
      if (urlGroupId !== selectedGroupId) {
        setSelectedGroupId(urlGroupId);
        setMobileView("workspace");
      }
      if (!urlMemberId) {
        setActiveMemberFilter(null);
      } else if (isAuthenticated && activeMemberFilter?.id !== urlMemberId) {
        let active = true;
        api
          .getGroupMembers(urlGroupId)
          .then((members) => {
            if (!active) return;
            const matched = members.find(
              (m) => (m.userId || m._id || m.memberId) === urlMemberId
            );
            if (matched) {
              setActiveMemberFilter({
                id: urlMemberId,
                name: matched.name,
                avatar: matched.avatar,
              });
            }
          })
          .catch(() => {});
        return () => {
          active = false;
        };
      }
    } else {
      setSelectedGroupId(null);
      setActiveMemberFilter(null);
      setMobileView("sidebar");
    }
  }, [urlGroupId, urlMemberId, isAuthenticated]);

  // Cached User Groups & Total Group Count (Only when authenticated, 5-min freshness)
  const cachedGroups = useMemo(
    () => readUserCache<Group[]>(userId, "groups", CACHE_TTL.GROUP_COUNT_MS),
    [userId]
  );

  const { data: groups = [] } = useQuery({
    queryKey: ["groups", userId],
    queryFn: async () => {
      const data = await api.getGroups();
      writeUserCache(userId, "groups", data);
      queryClient.setQueryData(["group-count", userId], data.length);
      return data;
    },
    enabled: Boolean(isAuthenticated && userId),
    staleTime: CACHE_TTL.GROUP_COUNT_MS,
    gcTime: 30 * 60 * 1000,
    initialData: cachedGroups?.data,
    initialDataUpdatedAt: cachedGroups?.updatedAt,
  });

  const currentGroup = useMemo(() => {
    if (!selectedGroupId) return null;
    return groups.find((g) => (g.id || g._id) === selectedGroupId) || null;
  }, [groups, selectedGroupId]);

  const PAGE_SIZE = 8;

  // Cached First 8 Files for Selected Group (3-min freshness)
  const fileScope = `group-files:${selectedGroupId || "none"}:${activeMemberFilter?.id || "all"}`;
  const cachedGroupFiles = useMemo(
    () => (selectedGroupId ? readUserCache<FileItem[]>(userId, fileScope, CACHE_TTL.FILE_LIST_MS) : undefined),
    [userId, selectedGroupId, fileScope]
  );

  const {
    data: filesData,
    isLoading: isLoadingFiles,
    isFetching: isFetchingFiles,
    isFetchingNextPage: isFetchingMoreFiles,
    hasNextPage: hasMoreFiles,
    fetchNextPage: fetchMoreFiles,
    refetch: refetchFiles,
  } = useInfiniteQuery({
    queryKey: ["group-files", userId, selectedGroupId, activeMemberFilter?.id || null],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      if (!selectedGroupId) {
        return { files: [] as FileItem[], pagination: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1, hasMore: false } };
      }
      const res = await api.getGroupFilesPaginated(selectedGroupId, {
        uploaderId: activeMemberFilter?.id,
        page: pageParam,
        limit: PAGE_SIZE,
      });
      if (pageParam === 1) {
        writeUserCache(userId, fileScope, res.files);
      }
      return res;
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination?.hasMore ? lastPage.pagination.page + 1 : undefined,
    enabled: Boolean(isAuthenticated && userId && selectedGroupId),
    staleTime: CACHE_TTL.FILE_LIST_MS,
    gcTime: 15 * 60 * 1000,
    initialData: cachedGroupFiles
      ? {
          pages: [
            {
              files: cachedGroupFiles.data,
              pagination: {
                page: 1,
                limit: PAGE_SIZE,
                total: cachedGroupFiles.data.length,
                totalPages: 1,
                hasMore: cachedGroupFiles.data.length >= PAGE_SIZE,
              },
            },
          ],
          pageParams: [1],
        }
      : undefined,
    initialDataUpdatedAt: cachedGroupFiles?.updatedAt,
  });

  // Deduplicate files across pages to prevent duplicates if uploads/deletions shift offsets
  const allLoadedFiles = useMemo(() => {
    const raw = filesData?.pages.flatMap((page) => page.files) ?? [];
    const seen = new Set<string>();
    const deduped: FileItem[] = [];
    for (const f of raw) {
      const id = f.id || f._id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      deduped.push(f);
    }
    return deduped;
  }, [filesData]);

  // 24-file batch display state + asynchronous background metadata prefetching
  const [displayedBatches, setDisplayedBatches] = useState(1);
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const prevGroupIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevGroupIdRef.current && prevGroupIdRef.current !== selectedGroupId) {
      cancelGroupPrefetch(prevGroupIdRef.current);
    }
    prevGroupIdRef.current = selectedGroupId;
    setDisplayedBatches(1);
    setIsFilterExpanded(false);
  }, [selectedGroupId, activeMemberFilter?.id]);

  // Expose only displayed batches (24, 48, 72...) unless search/type filter needs all loaded
  const displayedLimit = displayedBatches * PAGE_SIZE;
  const files = useMemo(
    () => (isFilterExpanded ? allLoadedFiles : allLoadedFiles.slice(0, displayedLimit)),
    [allLoadedFiles, displayedLimit, isFilterExpanded]
  );

  // Asynchronous background metadata prefetch for the NEXT 24-file batch ONLY
  // Yields 300ms so initial 24 metadata + first 12 priority thumbnails get network priority
  // Never prefetches thumbnails for undisplayed batches
  useEffect(() => {
    if (!isAuthenticated || !userId || !selectedGroupId) return;
    if (isLoadingFiles || isFetchingMoreFiles || !hasMoreFiles) return;

    const loadedCount = allLoadedFiles.length;
    const needsNextBatchPrefetch = loadedCount <= displayedLimit;
    if (!needsNextBatchPrefetch && !isFilterExpanded) return;

    const timer = window.setTimeout(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (!isFetchingMoreFiles && hasMoreFiles) {
        void fetchMoreFiles();
      }
    }, isFilterExpanded ? 80 : 300);

    return () => window.clearTimeout(timer);
  }, [
    isAuthenticated,
    userId,
    selectedGroupId,
    isLoadingFiles,
    isFetchingMoreFiles,
    hasMoreFiles,
    allLoadedFiles.length,
    displayedLimit,
    isFilterExpanded,
    fetchMoreFiles,
  ]);

  const hasMoreToDisplay = useMemo(() => {
    if (isFilterExpanded) return Boolean(hasMoreFiles);
    return allLoadedFiles.length > displayedLimit || Boolean(hasMoreFiles);
  }, [isFilterExpanded, allLoadedFiles.length, displayedLimit, hasMoreFiles]);

  const isNextBatchLoading = Boolean(
    !isFilterExpanded && allLoadedFiles.length <= displayedLimit && isFetchingMoreFiles
  );

  const handleViewMore = useCallback(() => {
    setDisplayedBatches((prev) => {
      const nextBatches = prev + 1;
      const nextLimit = nextBatches * PAGE_SIZE;
      // Only fetch if not already prefetched in React Query
      if (allLoadedFiles.length < nextLimit && hasMoreFiles && !isFetchingMoreFiles) {
        void fetchMoreFiles();
      }
      return nextBatches;
    });
  }, [allLoadedFiles.length, hasMoreFiles, isFetchingMoreFiles, fetchMoreFiles]);

  const handleViewLess = useCallback(() => {
    setDisplayedBatches(1);
  }, []);

  // Create Group Mutation
  const createGroupMutation = useMutation({
    mutationFn: (data: { name: string; description: string }) => api.createGroup(data),
    onSuccess: (res) => {
      invalidateGroupCaches(queryClient, userId);
      const newGroupId = res.group.id || res.group._id;
      navigateToGroup(newGroupId);
      showToast({
        type: "success",
        title: "Group created",
        message: `"${res.group.name}" is ready for sharing.`,
      });
    },
  });

  // Join Group Mutation
  const joinGroupMutation = useMutation({
    mutationFn: (inviteCode: string) => api.joinGroup(inviteCode),
    onSuccess: (res) => {
      invalidateGroupCaches(queryClient, userId);
      const joinedGroupId = res.group.id || res.group._id;
      navigateToGroup(joinedGroupId);
      showToast({
        type: "success",
        title: "Joined group",
        message: `You are now a member of "${res.group.name}".`,
      });
    },
  });

  // Delete File Action
  const handleDeleteFileConfirm = async () => {
    if (!fileToDelete) return;
    setIsDeletingFile(true);
    try {
      const deletedName = fileToDelete.originalName;
      const deletedThumbUrl = fileToDelete.thumbnailUrl;
      const deletedFileId = fileToDelete.id || fileToDelete._id;
      await api.deleteFile(deletedFileId);
      invalidateThumbForFile(userId, deletedThumbUrl, deletedFileId);

      // Immediately remove the deleted file from React Query cache so it disappears without waiting for refetch
      queryClient.setQueriesData<any>(
        { queryKey: ["group-files", userId, selectedGroupId] },
        (oldData: any) => {
          if (!oldData || !Array.isArray(oldData.pages)) return oldData;
          return {
            ...oldData,
            pages: oldData.pages.map((p: any) => ({
              ...p,
              files: Array.isArray(p.files)
                ? p.files.filter((f: any) => (f.id || f._id) !== deletedFileId)
                : p.files,
              pagination: p.pagination
                ? { ...p.pagination, total: Math.max(0, (p.pagination.total || 0) - 1) }
                : p.pagination,
            })),
          };
        }
      );

      invalidateGroupFilesCache(queryClient, userId, selectedGroupId);
      invalidateGroupCaches(queryClient, userId);
      queryClient.invalidateQueries({ queryKey: ["admin-files"] });
      queryClient.invalidateQueries({ queryKey: ["admin-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["admin-storage"] });
      queryClient.invalidateQueries({ queryKey: ["admin-logs"] });
      setFileToDelete(null);
      showToast({
        type: "success",
        title: "File deleted",
        message: `"${deletedName}" was permanently removed.`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Failed to delete file",
        message: err.message || "Please try again.",
      });
    } finally {
      setIsDeletingFile(false);
    }
  };

  // Delete Group Action
  const handleDeleteGroupConfirm = async () => {
    if (!selectedGroupId) return;
    setIsDeletingGroup(true);
    try {
      await api.deleteGroup(selectedGroupId);
      invalidateGroupCaches(queryClient, userId);
      invalidateGroupFilesCache(queryClient, userId, selectedGroupId);
      queryClient.invalidateQueries({ queryKey: ["admin-groups"] });
      queryClient.invalidateQueries({ queryKey: ["admin-files"] });
      queryClient.invalidateQueries({ queryKey: ["admin-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["admin-storage"] });
      queryClient.invalidateQueries({ queryKey: ["admin-logs"] });
      setIsDeleteGroupModalOpen(false);
      setIsGroupInfoOpen(false);
      showToast({
        type: "success",
        title: "Group deleted",
        message: "The group and its files have been removed.",
      });
      const remaining = groups.filter((g) => (g.id || g._id) !== selectedGroupId);
      if (remaining.length > 0) {
        navigateToGroup(remaining[0].id || remaining[0]._id);
      } else {
        setSelectedGroupId(null);
        navigate("/app");
      }
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Failed to delete group",
        message: err.message || "Please try again.",
      });
    } finally {
      setIsDeletingGroup(false);
    }
  };

  // ==============================================================
  // ROUTE RESOLVER & GUARDS
  // ==============================================================
  const normalizedPath = currentPath.toLowerCase().replace(/\/+$/, "") || "/";

  const PUBLIC_PAGE_META: Record<PublicPageRoute, { title: string; description: string }> = {
    "/feedback": {
      title: "Feedback & Support | FileShare",
      description: "Report a bug, share suggestions, or contact FileShare support without needing an account.",
    },
    "/about": {
      title: "About FileShare | Private Academic File Sharing",
      description: "Learn how FileShare helps study groups organize files, preview documents, and study with AI.",
    },
    "/contact": {
      title: "Contact & Support | FileShare",
      description: "Get in touch with FileShare support or submit a technical bug report.",
    },
    "/privacy-policy": {
      title: "Privacy Policy | FileShare",
      description: "How FileShare stores and processes account, group, file, AI study, and feedback data.",
    },
    "/terms": {
      title: "Terms of Service | FileShare",
      description: "Terms of use for FileShare academic workspaces and public support services.",
    },
    "/faq": {
      title: "Frequently Asked Questions | FileShare",
      description: "Answers to common questions about FileShare groups, private storage, AI study notes, and feedback.",
    },
    "/docs": {
      title: "Documentation & Guide | FileShare",
      description: "Step-by-step guide to creating groups, uploading files, and using AI Study Notes in FileShare.",
    },
  };

  const isPublicInfoRoute = normalizedPath in PUBLIC_PAGE_META;

  useEffect(() => {
    const upsertMeta = (name: string, content: string) => {
      let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.name = name;
        document.head.appendChild(el);
      }
      el.content = content;
    };

    const isPublicIndexable = normalizedPath === "/" || isPublicInfoRoute;
    upsertMeta("robots", isPublicIndexable ? "index, follow" : "noindex, nofollow");

    if (isPublicInfoRoute) {
      const meta = PUBLIC_PAGE_META[normalizedPath as PublicPageRoute];
      document.title = meta.title;
      upsertMeta("description", meta.description);
      return;
    }

    if (normalizedPath.startsWith("/ai-study/") || normalizedPath.startsWith("/app/preview/")) {
      return; // Managed by AIStudyPage / StandaloneFilePreview
    }
    if (previewFile?.originalName) {
      document.title = `Preview - ${previewFile.originalName} | FileShare`;
    } else if (normalizedPath === "/report-bug") {
      document.title = "Report a Bug / Suggestions | FileShare";
    } else if (normalizedPath === "/account") {
      document.title = "Account Settings | FileShare";
    } else if (normalizedPath.startsWith("/admin")) {
      document.title = "Admin Portal | FileShare";
    } else if (normalizedPath.startsWith("/app")) {
      document.title = currentGroup?.name ? `${currentGroup.name} | FileShare` : "Workspace | FileShare";
    } else if (normalizedPath === "/login") {
      document.title = "Sign In | FileShare";
    } else if (normalizedPath === "/register") {
      document.title = "Register | FileShare";
    } else {
      document.title = "FileShare — Private Academic File Sharing";
      upsertMeta("description", "Private collaborative file sharing, fast document previews, and AI study notes for academic groups.");
    }
  }, [normalizedPath, isPublicInfoRoute, currentGroup?.name, previewFile?.originalName]);

  const hasBlockingModal = Boolean(
    createGroupOpen ||
      joinGroupOpen ||
      uploadOpen ||
      previewFile ||
      fileToDelete ||
      isDeleteGroupModalOpen ||
      settingsOpen ||
      notificationsOpen
  );

  // 1a. DEDICATED REPORT A BUG / SUGGESTIONS PAGE ('/report-bug')
  if (normalizedPath === "/report-bug") {
    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key="report-bug-page" className="page-transition-wrap">
          <FeedbackPage
            user={user}
            isAuthenticated={isAuthenticated}
            onNavigate={navigate}
          />
        </div>
      </>
    );
  }

  if (normalizedPath === "/support") {
    navigate("/feedback", true);
    return null;
  }

  // 1b. PUBLIC INFO & SUPPORT ROUTES (Accessible without login)
  if (isPublicInfoRoute) {
    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key={`public-${normalizedPath}`} className="page-transition-wrap">
          <PublicPageView
            route={normalizedPath as PublicPageRoute}
            user={user}
            isAuthenticated={isAuthenticated}
            onNavigate={navigate}
          />
        </div>
        {normalizedPath !== "/feedback" && (
          <FeedbackWidget user={user} currentPath={currentPath} onNavigate={navigate} />
        )}
      </>
    );
  }

  // 1. PUBLIC ROUTE: Landing Page ('/') — redirect logged-in users directly to '/app'
  if (normalizedPath === "/") {
    if (isAuthenticated) {
      navigate("/app", true);
      return null;
    }
    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key="landing-page" className="page-transition-wrap">
          <LandingPage
            onNavigate={navigate}
            isAuthenticated={isAuthenticated}
          />
        </div>
        <FeedbackWidget user={user} currentPath={currentPath} onNavigate={navigate} />
      </>
    );
  }

  // 2. PUBLIC AUTH ROUTES: '/login', '/register', '/verify', '/forgot-password', '/reset-password'
  const isAuthRoute =
    normalizedPath === "/login" ||
    normalizedPath === "/register" ||
    normalizedPath === "/verify" ||
    normalizedPath === "/forgot-password" ||
    normalizedPath === "/reset-password";

  if (isAuthRoute) {
    // If user is already authenticated, redirect them to /app
    if (isAuthenticated) {
      navigate("/app", true);
      return null;
    }
    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key={`auth-${normalizedPath}`} className="page-transition-wrap">
          <AuthPage onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />
        </div>
      </>
    );
  }

  // 3. ADMIN CONSOLE ROUTE: '/admin'
  if (normalizedPath.startsWith("/admin")) {
    // If not authenticated, save destination and redirect to /login
    if (!isAuthenticated) {
      sessionStorage.setItem("redirect_after_login", currentPath);
      navigate("/login", true);
      return null;
    }

    // Standalone Preview Route (/app/preview/:fileId) when dragged to a new tab or window
    const standalonePreviewMatch = currentPath.match(/^\/app\/preview\/([a-zA-Z0-9_-]+)/);
    if (standalonePreviewMatch) {
      return (
        <>
          <PageLoadingBar active={isPageLoading} />
          <div key={`standalone-preview-${standalonePreviewMatch[1]}`} className="page-transition-wrap">
            <StandaloneFilePreview
              fileId={standalonePreviewMatch[1]}
              onBack={(gid) => navigate(gid ? `/app/groups/${gid}` : "/app")}
            />
          </div>
        </>
      );
    }

    // Role check: Only system-level website administrators allowed
    if (user?.role !== "admin") {
      return (
        <>
          <PageLoadingBar active={isPageLoading} />
          <div key="admin-denied" className="page-transition-wrap not-found-page-root">
            <div className="not-found-card">
              <span className="not-found-code-badge">ERROR 403</span>
              <h1 className="not-found-title">Access Denied</h1>
              <p className="not-found-desc">
                You do not have administrative privileges to access the FileShare System Administrator Portal.
              </p>
              <div className="not-found-actions">
                <button className="primary-btn" onClick={() => navigate("/app")}>
                  Return to Workspace
                </button>
              </div>
            </div>
          </div>
        </>
      );
    }

    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key="admin-portal" className="page-transition-wrap">
          <AdminPage user={user} onNavigate={navigate} />
        </div>
      </>
    );
  }

  // 3b. ACCOUNT MANAGEMENT ROUTE: '/account'
  if (normalizedPath === "/account") {
    if (!isAuthenticated) {
      sessionStorage.setItem("redirect_after_login", currentPath);
      navigate("/login", true);
      return null;
    }

    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key="account-page" className="page-transition-wrap">
          <AccountPage
            user={user}
            onUpdateUser={(updated) => {
              setUser(updated);
              setUserInfo(updated);
            }}
            onLogout={handleLogout}
            onBackToFiles={() => navigate("/app")}
          />
        </div>
        <FeedbackWidget user={user} currentPath={currentPath} onNavigate={navigate} />
      </>
    );
  }

  // 3c. AI STUDY ASSISTANT ROUTE: '/ai-study/:fileId'
  const aiStudyMatch = normalizedPath.match(/^\/ai-study\/([a-zA-Z0-9_-]+)/);
  if (aiStudyMatch) {
    if (!isAuthenticated) {
      sessionStorage.setItem("redirect_after_login", currentPath);
      navigate("/login", true);
      return null;
    }

    return (
      <>
        <PageLoadingBar active={isPageLoading} />
        <div key={`ai-study-${aiStudyMatch[1]}`} className="page-transition-wrap">
          <AIStudyPage
            fileId={aiStudyMatch[1]}
            onBack={(gid) => navigate(gid ? `/app/groups/${gid}` : "/app")}
          />
        </div>
      </>
    );
  }

  // 4. PROTECTED ROUTES: Starts with '/app'
  if (normalizedPath.startsWith("/app")) {
    // If not authenticated, save destination and redirect to /login
    if (!isAuthenticated) {
      sessionStorage.setItem("redirect_after_login", currentPath);
      navigate("/login", true);
      return null;
    }

    // Standalone Preview Route (/app/preview/:fileId) when dragged to a new tab or window
    const standalonePreviewMatch = currentPath.match(/^\/app\/preview\/([a-zA-Z0-9_-]+)/);
    if (standalonePreviewMatch) {
      return (
        <>
          <PageLoadingBar active={isPageLoading} />
          <div key={`standalone-preview-${standalonePreviewMatch[1]}`} className="page-transition-wrap">
            <StandaloneFilePreview
              fileId={standalonePreviewMatch[1]}
              onBack={(gid) => navigate(gid ? `/app/groups/${gid}` : "/app")}
            />
          </div>
        </>
      );
    }

    // Render Authenticated FileShare Application (WhatsApp Web 3-Panel Workspace)
    return (
      <>
        <PageLoadingBar active={isPageLoading || isFetchingFiles || isReloadingAfterPreview} />
        <div key="workspace-app" className="page-transition-wrap fileshare-app-root">
          <div className="fileshare-three-panel-layout">
          <WaveBackground />
          {/* PANEL 1: LEFT SIDEBAR (Width: 340px) */}
          <div className={`layout-panel-left ${mobileView === "workspace" ? "mobile-hidden" : ""}`}>
            <LeftSidebar
              groups={groups}
              selectedGroupId={selectedGroupId}
              onSelectGroup={(groupId) => navigateToGroup(groupId)}
              onOpenCreateGroup={() => setCreateGroupOpen(true)}
              onOpenJoinGroup={() => setJoinGroupOpen(true)}
              onOpenSettings={() => window.open("/account", "_blank", "noopener,noreferrer")}
              onOpenNotifications={() => setNotificationsOpen(true)}
              onOpenAdmin={() => navigate("/admin")}
              user={user}
              onLogout={handleLogout}
              onSelectFileFromGlobalSearch={(file) => {
                if (file.groupId?._id) {
                  navigateToGroup(file.groupId._id);
                }
                setPreviewFile(file);
              }}
            />
          </div>

          {/* PANEL 2: CENTER WORKSPACE (Flexible width) */}
          <div className={`layout-panel-center ${isGroupInfoOpen ? "drawer-open" : ""} ${mobileView === "sidebar" ? "mobile-hidden" : ""}`}>
            <GroupWorkspace
              group={currentGroup}
              files={files}
              isLoadingFiles={isLoadingFiles || isReloadingAfterPreview}
              onUploadClick={() => setUploadOpen(true)}
              onPreviewFile={(f) => setPreviewFile(f)}
              onDeleteFile={(f) => setFileToDelete(f)}
              onOpenGroupInfo={() => setIsGroupInfoOpen((v) => !v)}
              isGroupInfoOpen={isGroupInfoOpen}
              onBackToSidebar={() => setMobileView("sidebar")}
              activeMemberFilter={activeMemberFilter}
              totalFilesCount={filesData?.pages?.[0]?.pagination?.total}
              hasMoreFiles={hasMoreToDisplay}
              isFetchingMoreFiles={isNextBatchLoading}
              onLoadMoreFiles={handleViewMore}
              canViewLess={displayedBatches > 1 && !isFilterExpanded}
              onViewLess={handleViewLess}
              onFilterActiveChange={setIsFilterExpanded}
              onClearMemberFilter={() => {
                setActiveMemberFilter(null);
                if (selectedGroupId) navigate(`/app/groups/${selectedGroupId}`);
              }}
            />
          </div>

          {/* PANEL 3: RIGHT SIDEBAR / GROUP INFO DRAWER (Width: 340-380px) */}
          {isGroupInfoOpen && (
            <div className="layout-panel-right">
              <GroupInfoDrawer
                isOpen={isGroupInfoOpen}
                onClose={() => setIsGroupInfoOpen(false)}
                group={currentGroup}
                files={files}
                currentUser={user}
                onSelectMemberFilter={(member) => {
                  setActiveMemberFilter(member);
                  if (selectedGroupId) {
                    navigateToGroup(selectedGroupId, member.id);
                  }
                }}
                onDeleteGroupClick={() => setIsDeleteGroupModalOpen(true)}
                onGroupUpdated={() => {
                  invalidateGroupCaches(queryClient, userId);
                  invalidateGroupFilesCache(queryClient, userId, selectedGroupId);
                  refetchFiles();
                }}
                onPreviewFile={(f) => setPreviewFile(f)}
              />
            </div>
          )}
        </div>

        {/* Global Modals for Protected Workspace */}
        <CreateGroupModal
          isOpen={createGroupOpen}
          onClose={() => setCreateGroupOpen(false)}
          onCreate={async (name, desc) => {
            await createGroupMutation.mutateAsync({ name, description: desc });
          }}
        />

        <JoinGroupModal
          isOpen={joinGroupOpen}
          onClose={() => setJoinGroupOpen(false)}
          onJoin={async (code) => {
            await joinGroupMutation.mutateAsync(code);
          }}
        />

        <UploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          groups={groups}
          defaultGroupId={selectedGroupId || undefined}
          targetGroup={currentGroup}
          onSuccess={() => {
            invalidateGroupFilesCache(queryClient, userId, selectedGroupId);
            invalidateGroupCaches(queryClient, userId);
            refetchFiles();
          }}
        />

        <PreviewModal
          file={previewFile}
          onClose={() => {
            setPreviewFile(null);
          }}
        />

        <DeleteModal
          isOpen={Boolean(fileToDelete)}
          title="Delete File"
          message="Do you want to permanently delete this file?"
          confirmLabel="Delete File"
          onConfirm={handleDeleteFileConfirm}
          onClose={() => setFileToDelete(null)}
          loading={isDeletingFile}
        />

        <DeleteModal
          isOpen={isDeleteGroupModalOpen}
          title="Delete Group Permanently"
          message={`Are you sure you want to delete "${currentGroup?.name}"? All shared files, memberships, and records in this group will be permanently erased. This action CANNOT be reversed.`}
          confirmLabel="Delete Group"
          onConfirm={handleDeleteGroupConfirm}
          onClose={() => setIsDeleteGroupModalOpen(false)}
          loading={isDeletingGroup}
        />

        <SettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          user={user}
          onUpdateUser={(updated) => {
            setUser(updated);
            setUserInfo(updated);
            const uid = updated.id || updated._id;
            if (uid) {
              writeUserCache(uid, "auth-me", updated);
              queryClient.setQueryData(["auth-me", uid], updated);
            }
          }}
        />

        <NotificationsModal
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
        />
        </div>
        <FeedbackWidget
          user={user}
          currentPath={currentPath}
          onNavigate={navigate}
          hidden={hasBlockingModal}
        />
      </>
    );
  }

  // 4. INVALID ROUTE: 404 Page Not Found
  return (
    <>
      <PageLoadingBar active={isPageLoading} />
      <div key="not-found-page" className="page-transition-wrap">
        <NotFoundPage
          onNavigate={navigate}
          isAuthenticated={isAuthenticated}
        />
      </div>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </QueryClientProvider>
  );
}
