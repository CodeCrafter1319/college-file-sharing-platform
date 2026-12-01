import React, { useState, useEffect, useMemo, useCallback } from "react";
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, getAuthToken, getUserInfo, removeAuthToken, setUserInfo, User, Group, FileItem } from "./services/api";

// Public Pages
import { LandingPage } from "./pages/LandingPage";
import { AuthPage } from "./pages/AuthPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { AdminPage } from "./pages/AdminPage";
import { AccountPage } from "./pages/AccountPage";
import { AIStudyPage } from "./pages/AIStudyPage";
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

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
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
      removeAuthToken();
      localStorage.removeItem("user");
      setUser(null);
      navigate("/login");
    };
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, [navigate]);

  // Sliding 90-day (3-month) session refresh whenever the user opens the site
  useEffect(() => {
    if (!getAuthToken()) return;
    let cancelled = false;
    api
      .getMe()
      .then((freshUser) => {
        if (!cancelled && freshUser) {
          setUser(freshUser);
        }
      })
      .catch(() => {
        // 401 is handled globally by auth:unauthorized
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Logout handler
  const handleLogout = () => {
    removeAuthToken();
    localStorage.removeItem("user");
    setUser(null);
    queryClient.clear();
    navigate("/login");
  };

  // Auth Success Handler
  const handleAuthSuccess = (authUser: User) => {
    setUser(authUser);
    setUserInfo(authUser);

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
  const [activeMemberFilter, setActiveMemberFilter] = useState<{ id: string; name: string } | null>(null);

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

  // Sync selected group from URL
  useEffect(() => {
    if (urlGroupId) {
      if (urlGroupId !== selectedGroupId) {
        setSelectedGroupId(urlGroupId);
        setMobileView("workspace");
      }
    } else {
      setSelectedGroupId(null);
      setMobileView("sidebar");
    }
  }, [urlGroupId]);

  // Fetch User Groups (Only when authenticated)
  const { data: groups = [] } = useQuery({
    queryKey: ["groups"],
    queryFn: api.getGroups,
    enabled: isAuthenticated,
  });

  const currentGroup = useMemo(() => {
    if (!selectedGroupId) return null;
    return groups.find((g) => (g.id || g._id) === selectedGroupId) || null;
  }, [groups, selectedGroupId]);

  // Fetch Files for Selected Group
  const {
    data: files = [],
    isLoading: isLoadingFiles,
    isFetching: isFetchingFiles,
    refetch: refetchFiles,
  } = useQuery({
    queryKey: ["group-files", selectedGroupId, activeMemberFilter?.id],
    queryFn: () => {
      if (!selectedGroupId) return Promise.resolve([]);
      return api.getGroupFiles(selectedGroupId, {
        uploaderId: activeMemberFilter?.id,
      });
    },
    enabled: Boolean(isAuthenticated && selectedGroupId),
  });

  // Create Group Mutation
  const createGroupMutation = useMutation({
    mutationFn: (data: { name: string; description: string }) => api.createGroup(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["groups"] });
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
      queryClient.invalidateQueries({ queryKey: ["groups"] });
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
      await api.deleteFile(fileToDelete.id || fileToDelete._id);
      queryClient.invalidateQueries({ queryKey: ["group-files", selectedGroupId] });
      queryClient.invalidateQueries({ queryKey: ["groups"] });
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
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      queryClient.invalidateQueries({ queryKey: ["group-files"] });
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

  useEffect(() => {
    if (normalizedPath.startsWith("/ai-study/") || normalizedPath.startsWith("/app/preview/")) {
      return; // Managed by AIStudyPage / StandaloneFilePreview
    }
    if (previewFile?.originalName) {
      document.title = `Preview - ${previewFile.originalName} | FileShare`;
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
      document.title = "FileShare";
    }
  }, [normalizedPath, currentGroup?.name, previewFile?.originalName]);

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
                  queryClient.invalidateQueries({ queryKey: ["groups"] });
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
            queryClient.invalidateQueries({ queryKey: ["group-files"] });
            queryClient.invalidateQueries({ queryKey: ["groups"] });
            refetchFiles();
          }}
        />

        <PreviewModal
          file={previewFile}
          onClose={() => {
            setPreviewFile(null);
            setIsPageLoading(true);
            setIsReloadingAfterPreview(true);
            Promise.all([
              queryClient.invalidateQueries({ queryKey: ["group-files"] }),
              queryClient.invalidateQueries({ queryKey: ["groups"] }),
              refetchFiles(),
            ]).finally(() => {
              setIsReloadingAfterPreview(false);
            });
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
          }}
        />

        <NotificationsModal
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
        />
        </div>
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
