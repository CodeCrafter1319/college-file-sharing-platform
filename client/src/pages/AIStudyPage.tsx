import React, { useEffect, useState, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft,
  Home,
  Layers,
  Bookmark,
  BookOpen,
  FileText,
  Target,
  Zap,
  Sparkles,
  SlidersHorizontal,
  HelpCircle,
  CheckSquare,
  MessageSquarePlus,
  Send,
  Paperclip,
  Trash2,
  Edit3,
  Check,
  X,
  RotateCcw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  Users,
} from "lucide-react";
import {
  api,
  AIAnalysisStatusResponse,
  AIConversationItem,
  AIMessageItem,
} from "../services/api";
import { useToast } from "../components/Toast/ToastContext";
import { fileType } from "../utils/fileUtils";

type AnalysisSectionId =
  | "overview"
  | "detailed"
  | "important"
  | "chapters"
  | "exam"
  | "mcqs"
  | "revision";

const ANALYSIS_TABS: Array<{ id: AnalysisSectionId; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <Home size={16} /> },
  { id: "detailed", label: "Detailed Explanation", icon: <Layers size={16} /> },
  { id: "important", label: "Important Points", icon: <Bookmark size={16} /> },
  { id: "chapters", label: "Chapter-Wise", icon: <BookOpen size={16} /> },
  { id: "exam", label: "Exam Questions", icon: <FileText size={16} /> },
  { id: "mcqs", label: "MCQs", icon: <Target size={16} /> },
  { id: "revision", label: "Quick Revision", icon: <Zap size={16} /> },
];

const SUGGESTED_PROMPTS: Array<{
  id: string;
  title: string;
  prompt: string;
  icon: React.ReactNode;
}> = [
  {
    id: "summarize",
    title: "Summarize",
    prompt: "Summarize the entire document clearly",
    icon: <BookOpen size={15} />,
  },
  {
    id: "explain",
    title: "Explain Concept",
    prompt: "Explain the most difficult concept in simple terms",
    icon: <SlidersHorizontal size={15} />,
  },
  {
    id: "exam",
    title: "Exam Questions",
    prompt: "Give me 5 important 5-mark exam questions with answers",
    icon: <HelpCircle size={15} />,
  },
  {
    id: "mcqs",
    title: "Generate MCQs",
    prompt: "Generate 10 practice MCQs from this document",
    icon: <CheckSquare size={15} />,
  },
];

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type StageState = "pending" | "active" | "done";

function getLoad1Stages(
  status?: AIAnalysisStatusResponse["status"]
): Array<{ step: number; label: string; state: StageState }> {
  if (status === "extracting") {
    return [
      { step: 1, label: "Queued", state: "done" },
      { step: 2, label: "Extracting Text", state: "active" },
      { step: 3, label: "Generating AI Notes", state: "pending" },
    ];
  }
  if (status === "analyzing") {
    return [
      { step: 1, label: "Queued", state: "done" },
      { step: 2, label: "Extracting Text", state: "done" },
      { step: 3, label: "Generating AI Notes", state: "active" },
    ];
  }
  return [
    { step: 1, label: "Queued", state: "active" },
    { step: 2, label: "Extracting Text", state: "pending" },
    { step: 3, label: "Generating AI Notes", state: "pending" },
  ];
}

function getLoad1StatusText(
  analysisState: AIAnalysisStatusResponse | null,
  isTriggering: boolean
): string {
  if (isTriggering && !analysisState) return "Checking cached analysis...";
  if (analysisState?.progressStage) return analysisState.progressStage;
  switch (analysisState?.status) {
    case "extracting":
      return "Downloading & extracting document text...";
    case "analyzing":
      return "Generating AI study analysis...";
    case "queued":
    case "not_started":
    default:
      return "Queued for document analysis...";
  }
}

function DocumentTypeBadgeIcon({ label }: { label: string }) {
  const shortLabel = (label || "FILE").slice(0, 4).toUpperCase();
  return (
    <svg
      className="ai-filetype-svg"
      width="44"
      height="52"
      viewBox="0 0 44 52"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 2H29L42 15V46C42 48.2091 40.2091 50 38 50H8C5.79086 50 4 48.2091 4 46V6C4 3.79086 5.79086 2 8 2Z"
        stroke="#F1F1F1"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M29 2V15H42"
        stroke="#F1F1F1"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect
        x="10"
        y="27"
        width="26"
        height="13"
        rx="2.5"
        stroke="#F1F1F1"
        strokeWidth="1.5"
      />
      <text
        x="23"
        y="36.5"
        textAnchor="middle"
        fill="#F1F1F1"
        fontSize="8.5"
        fontWeight="700"
        fontFamily="Inter, sans-serif"
        letterSpacing="0.04em"
      >
        {shortLabel}
      </text>
    </svg>
  );
}

interface AIStudyPageProps {
  fileId: string;
  onBack: (groupId?: string) => void;
}

export function AIStudyPage({ fileId, onBack }: AIStudyPageProps) {
  const { showToast, updateToast, dismissToast } = useToast();
  const analysisToastIdRef = useRef<string | null>(null);
  const [analysisState, setAnalysisState] = useState<AIAnalysisStatusResponse | null>(null);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [isTriggering, setIsTriggering] = useState(true);

  const [activeSection, setActiveSection] = useState<AnalysisSectionId>("overview");
  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);
  const [mcqSelections, setMcqSelections] = useState<Record<number, string>>({});
  const [expandedAnswers, setExpandedAnswers] = useState<Record<string, boolean>>({});
  const [mobileTab, setMobileTab] = useState<"sidebar" | "analysis" | "chat">("analysis");

  // Private Chat State
  const [conversations, setConversations] = useState<AIConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [answerMode, setAnswerMode] = useState<"document_only" | "document_plus_general">("document_only");
  const [chatInput, setChatInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const readerScrollRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const streamSeqRef = useRef(0);
  const skipNextFetchConvIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  const abortActiveStream = useCallback(() => {
    streamSeqRef.current += 1;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    setIsStreaming(false);
    setStreamingText("");
  }, []);

  useEffect(() => {
    return () => {
      abortActiveStream();
    };
  }, [abortActiveStream]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingText, scrollToBottom]);

  // Trigger or load shared document analysis
  const initAnalysis = useCallback(
    async (retry = false) => {
      setIsTriggering(true);
      setInitialError(null);
      try {
        const res = await api.startAIAnalysis(fileId, retry);
        setAnalysisState(res);
        const analysisToastId = `ai-analysis-${fileId}`;
        if (res.status === "queued" || res.status === "extracting" || res.status === "analyzing") {
          analysisToastIdRef.current = showToast({
            id: analysisToastId,
            type: "loading",
            title: "Analyzing document",
            message: "AI is processing your file.",
            duration: 0,
          });
        } else if (res.status === "completed") {
          if (analysisToastIdRef.current) {
            updateToast(analysisToastIdRef.current, {
              type: "success",
              title: "Analysis completed",
              message: "Your document study guide is ready.",
            });
            analysisToastIdRef.current = null;
          }
        } else if (res.status === "failed") {
          const failOpts = {
            type: "error" as const,
            title: "Analysis failed",
            message: res.errorMessage || "Could not analyze this document.",
            action: { label: "Retry", onClick: () => initAnalysis(true) },
          };
          if (analysisToastIdRef.current) {
            updateToast(analysisToastIdRef.current, failOpts);
            analysisToastIdRef.current = null;
          } else {
            showToast(failOpts);
          }
        }
      } catch (err) {
        const msg = (err as Error).message || "Failed to load document analysis";
        setInitialError(msg);
        const isQuota = msg.toLowerCase().includes("limit") || msg.toLowerCase().includes("quota");
        const errOpts = {
          type: (isQuota ? "warning" : "error") as "warning" | "error",
          title: isQuota ? "AI usage limit reached" : "Analysis unavailable",
          message: msg,
        };
        if (analysisToastIdRef.current) {
          updateToast(analysisToastIdRef.current, errOpts);
          analysisToastIdRef.current = null;
        } else {
          showToast(errOpts);
        }
      } finally {
        setIsTriggering(false);
      }
    },
    [fileId, showToast, updateToast]
  );

  useEffect(() => {
    const fileName = analysisState?.file?.originalName;
    document.title = fileName ? `AI Study - ${fileName} | FileShare` : "AI Study | FileShare";
  }, [analysisState?.file?.originalName]);

  useEffect(() => {
    initAnalysis(false);
  }, [initAnalysis]);

  // Poll status while not_started / queued / extracting / analyzing
  useEffect(() => {
    const status = analysisState?.status;
    let cancelled = false;

    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    if (
      status === "not_started" ||
      status === "queued" ||
      status === "extracting" ||
      status === "analyzing"
    ) {
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const next = await api.getAIAnalysisStatus(fileId);
          if (cancelled) return;
          setAnalysisState(next);
          if (next.status === "completed" || next.status === "failed") {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            if (next.status === "completed") {
              if (analysisToastIdRef.current) {
                updateToast(analysisToastIdRef.current, {
                  type: "success",
                  title: "Analysis completed",
                  message: "Your document study guide is ready.",
                });
                analysisToastIdRef.current = null;
              } else {
                showToast({
                  type: "success",
                  title: "Analysis completed",
                  message: "Your document study guide is ready.",
                });
              }
            } else if (next.status === "failed") {
              const failOpts = {
                type: "error" as const,
                title: "Analysis failed",
                message: next.errorMessage || "Could not analyze this document.",
                action: { label: "Retry", onClick: () => initAnalysis(true) },
              };
              if (analysisToastIdRef.current) {
                updateToast(analysisToastIdRef.current, failOpts);
                analysisToastIdRef.current = null;
              } else {
                showToast(failOpts);
              }
            }
          }
        } catch {
          // Keep polling quietly
        }
      }, 2200);
    }

    return () => {
      cancelled = true;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [analysisState?.status, fileId]);

  // Safety guard: ensure the "Analyzing document" loading toast never lingers once completed/failed or on unmount
  useEffect(() => {
    if (analysisState?.status === "completed" && analysisToastIdRef.current) {
      updateToast(analysisToastIdRef.current, {
        type: "success",
        title: "Analysis completed",
        message: "Your document study guide is ready.",
      });
      analysisToastIdRef.current = null;
    } else if (analysisState?.status === "failed" && analysisToastIdRef.current) {
      dismissToast(analysisToastIdRef.current);
      analysisToastIdRef.current = null;
    }
  }, [analysisState?.status, updateToast, dismissToast]);

  useEffect(() => {
    return () => {
      if (analysisToastIdRef.current) {
        dismissToast(analysisToastIdRef.current);
        analysisToastIdRef.current = null;
      }
    };
  }, [fileId, dismissToast]);

  // Load user's private conversations for this file
  const loadConversations = useCallback(async () => {
    try {
      const { conversations: list } = await api.listAIConversations(fileId);
      setConversations(list);
      if (list.length > 0 && !activeConvIdRef.current) {
        setActiveConvId(list[0]._id);
        setAnswerMode(list[0].answerMode || "document_only");
      }
    } catch {
      // Handled when user opens chat
    }
  }, [fileId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    if (skipNextFetchConvIdRef.current === activeConvId) {
      skipNextFetchConvIdRef.current = null;
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { conversation, messages: msgs } = await api.getAIMessages(activeConvId);
        if (!cancelled) {
          setMessages(msgs);
          setAnswerMode(conversation.answerMode || "document_only");
          setChatError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setChatError((err as Error).message || "Failed to load chat history");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeConvId]);

  const handleSelectSection = (sectionId: AnalysisSectionId) => {
    setActiveSection(sectionId);
    if (mobileTab === "sidebar") {
      setMobileTab("analysis");
    }
    if (readerScrollRef.current) {
      readerScrollRef.current.scrollTop = 0;
    }
  };

  const handleSelectConversation = (convId: string) => {
    if (convId === activeConvId) return;
    abortActiveStream();
    setChatError(null);
    setLastFailedPrompt(null);
    setActiveConvId(convId);
  };

  const handleNewChat = async () => {
    abortActiveStream();
    try {
      const { conversation } = await api.createAIConversation(fileId, "New Study Chat", answerMode);
      skipNextFetchConvIdRef.current = conversation._id;
      setConversations((prev) => [conversation, ...prev]);
      setActiveConvId(conversation._id);
      setMessages([]);
      setChatError(null);
      setLastFailedPrompt(null);
      setMobileTab("chat");
    } catch (err) {
      setChatError((err as Error).message || "Could not create a new chat");
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    if (activeConvId === convId) {
      abortActiveStream();
    }
    try {
      await api.deleteAIConversation(convId);
      setConversations((prev) => {
        const remaining = prev.filter((c) => c._id !== convId);
        if (activeConvId === convId) {
          setActiveConvId(remaining[0]?._id || null);
          if (remaining.length === 0) setMessages([]);
        }
        return remaining;
      });
    } catch (err) {
      setChatError((err as Error).message || "Could not delete chat");
    }
  };

  const handleSaveRename = async (convId: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingConvId(null);
      return;
    }
    try {
      const { conversation } = await api.updateAIConversation(convId, { title: trimmed });
      setConversations((prev) => prev.map((c) => (c._id === convId ? conversation : c)));
    } catch {
      // Ignore
    } finally {
      setEditingConvId(null);
    }
  };

  const handleModeChange = async (mode: "document_only" | "document_plus_general") => {
    setAnswerMode(mode);
    if (activeConvId) {
      try {
        const { conversation } = await api.updateAIConversation(activeConvId, { answerMode: mode });
        setConversations((prev) => prev.map((c) => (c._id === activeConvId ? conversation : c)));
      } catch {
        // Non-blocking
      }
    }
  };

  const sendMessage = async (promptText: string) => {
    const text = promptText.trim();
    if (!text || isStreaming) return;
    if (analysisState?.status !== "completed") return;

    setChatError(null);
    setLastFailedPrompt(null);

    let targetConvId = activeConvId;
    if (!targetConvId) {
      try {
        const { conversation } = await api.createAIConversation(fileId, "New Study Chat", answerMode);
        skipNextFetchConvIdRef.current = conversation._id;
        setConversations((prev) => [conversation, ...prev]);
        targetConvId = conversation._id;
        setActiveConvId(conversation._id);
      } catch (err) {
        setChatError((err as Error).message || "Failed to start conversation");
        return;
      }
    }

    const optimisticUserMsg: AIMessageItem = {
      _id: `temp-${Date.now()}`,
      conversationId: targetConvId,
      sender: "user",
      message: text,
      answerMode,
      createdAt: new Date().toISOString(),
    };

    const controller = new AbortController();
    streamAbortRef.current = controller;
    const requestSeq = ++streamSeqRef.current;

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setChatInput("");
    setIsStreaming(true);
    setStreamingText("");

    try {
      let accumulated = "";
      await api.streamAIChatMessage(
        targetConvId,
        text,
        answerMode,
        {
          onChunk: (chunk) => {
            if (requestSeq !== streamSeqRef.current || controller.signal.aborted) return;
            accumulated += chunk;
            setStreamingText(accumulated);
          },
          onDone: (payload) => {
            if (requestSeq !== streamSeqRef.current || controller.signal.aborted) return;
            setMessages((prev) => [
              ...prev.filter((m) => m._id !== optimisticUserMsg._id),
              payload.userMessage,
              payload.assistantMessage,
            ]);
            setConversations((prev) =>
              prev.map((c) => (c._id === payload.conversation._id ? { ...c, ...payload.conversation } : c))
            );
            setStreamingText("");
          },
          onError: (msg) => {
            if (requestSeq !== streamSeqRef.current || controller.signal.aborted) return;
            setChatError(msg);
            setLastFailedPrompt(text);
            const isQuota = msg.toLowerCase().includes("limit") || msg.toLowerCase().includes("quota");
            showToast({
              type: isQuota ? "warning" : "error",
              title: isQuota ? "AI usage limit reached" : "AI response failed",
              message: msg,
              action: !isQuota ? { label: "Retry", onClick: () => sendMessage(text) } : undefined,
            });
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || requestSeq !== streamSeqRef.current) {
        return;
      }
      const msg = (err as Error).message || "Failed to get AI response";
      setChatError(msg);
      setLastFailedPrompt(text);
      const isQuota = msg.toLowerCase().includes("limit") || msg.toLowerCase().includes("quota");
      showToast({
        type: isQuota ? "warning" : "error",
        title: isQuota ? "AI usage limit reached" : "Chat request failed",
        message: msg,
        action: !isQuota ? { label: "Retry", onClick: () => sendMessage(text) } : undefined,
      });
    } finally {
      if (requestSeq === streamSeqRef.current) {
        streamAbortRef.current = null;
        setIsStreaming(false);
        setStreamingText("");
      }
    }
  };

  const toggleAnswer = (key: string) => {
    setExpandedAnswers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const analysis = analysisState?.analysis;
  const isReady = analysisState?.status === "completed" && Boolean(analysis);
  const fileMeta = analysisState?.file;
  const [fileTypeLabel] = fileType(fileMeta?.mimeType || "", fileMeta?.originalName || "");
  const formattedSize = formatFileSize(fileMeta?.fileSize);
  const totalPages = analysisState?.totalPages || 0;
  const isPresentation = fileTypeLabel === "PPT";
  const unitSingular = isPresentation ? "slide" : "page";
  const unitLowerPlural = isPresentation ? "slides" : "pages";
  const unitTitlePlural = isPresentation ? "Slides" : "Pages";

  const metaParts: string[] = [];
  if (formattedSize) metaParts.push(formattedSize);
  if (totalPages > 0) metaParts.push(`${totalPages} ${totalPages === 1 ? unitSingular : unitLowerPlural}`);

  const load1Stages = getLoad1Stages(analysisState?.status);
  const load1MetaCells: Array<{ key: string; icon: React.ReactNode; value: string; label: string; muted?: boolean }> = [];
  if (formattedSize) {
    load1MetaCells.push({
      key: "size",
      icon: <FileText size={16} />,
      value: formattedSize,
      label: "File Size",
    });
  }
  load1MetaCells.push({
    key: "pages",
    icon: <Layers size={16} />,
    value: totalPages > 0 ? String(totalPages) : "Pending",
    label: totalPages === 1 ? (isPresentation ? "Slide" : "Page") : unitTitlePlural,
    muted: totalPages <= 0,
  });
  if (fileMeta?.groupName) {
    load1MetaCells.push({
      key: "group",
      icon: <Users size={16} />,
      value: fileMeta.groupName,
      label: "Group",
    });
  }

  return (
    <div className="ai-study-root">
      {/* Top Bar */}
      <header className="ai-study-topbar">
        <div className="ai-topbar-left">
          <button
            className="ai-back-btn"
            onClick={() => onBack(fileMeta?.groupId)}
            title="Return to FileShare"
          >
            <ArrowLeft size={15} />
            <span>Back to FileShare</span>
          </button>

          <div className="ai-brand-divider" />

          <div className="ai-topbar-brand">
            <BookOpen size={18} className="ai-topbar-brand-icon" />
            <span className="ai-topbar-brand-title">AI Study Assistant</span>
          </div>
        </div>

        <div className="ai-topbar-right">
          {fileMeta?.groupName && (
            <span className="ai-group-badge" title={`Group: ${fileMeta.groupName}`}>
              Group: {fileMeta.groupName}
            </span>
          )}

          <button
            className="ai-new-chat-btn"
            onClick={handleNewChat}
            disabled={Boolean(initialError)}
          >
            <MessageSquarePlus size={15} />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Tablet & Mobile Panel Switcher */}
      <div className="ai-mobile-tabs" role="tablist" aria-label="Study workspace views">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "sidebar"}
          className={`ai-mobile-tab-btn ai-mobile-only-tab ${mobileTab === "sidebar" ? "active" : ""}`}
          onClick={() => setMobileTab("sidebar")}
        >
          <Layers size={14} />
          <span>Sections</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "analysis"}
          className={`ai-mobile-tab-btn ${
            mobileTab === "analysis" ? "active" : mobileTab === "sidebar" ? "tablet-active" : ""
          }`}
          onClick={() => setMobileTab("analysis")}
        >
          <BookOpen size={14} />
          <span>Document</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "chat"}
          className={`ai-mobile-tab-btn ${mobileTab === "chat" ? "active" : ""}`}
          onClick={() => setMobileTab("chat")}
        >
          <Sparkles size={14} />
          <span>AI Chat</span>
        </button>
      </div>

      {/* Main Three-Panel Workspace */}
      <div className="ai-study-workspace">
        {/* LEFT PANEL: Document Sidebar */}
        <aside
          className={`ai-sidebar-panel ${
            mobileTab === "sidebar"
              ? "mobile-visible tablet-visible"
              : mobileTab === "analysis"
                ? "mobile-hidden tablet-visible"
                : "mobile-hidden tablet-hidden"
          }`}
        >
          <div className="ai-doc-identity">
            <div className="ai-filetype-wrap">
              <DocumentTypeBadgeIcon label={fileTypeLabel} />
            </div>
            <h1 className="ai-doc-filename" title={fileMeta?.originalName || "Loading document..."}>
              {fileMeta?.originalName || "Loading document..."}
            </h1>
            {metaParts.length > 0 && (
              <p className="ai-doc-stats">{metaParts.join(" · ")}</p>
            )}
          </div>

          <div className="ai-sidebar-divider" />

          <nav className="ai-sidebar-nav" aria-label="Study guide sections">
            {ANALYSIS_TABS.map((tab) => {
              const isActive = activeSection === tab.id;
              const isOverviewActive = tab.id === "overview" && isActive;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={!isReady}
                  className={`ai-nav-item ${isActive ? "active" : ""} ${
                    isOverviewActive ? "overview-active" : ""
                  }`}
                  onClick={() => handleSelectSection(tab.id)}
                >
                  <span className="ai-nav-icon">{tab.icon}</span>
                  <span className="ai-nav-label">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* CENTRE PANEL: Document Content */}
        <section
          className={`ai-content-panel ${
            mobileTab === "analysis"
              ? "mobile-visible tablet-visible"
              : mobileTab === "sidebar"
                ? "mobile-hidden tablet-visible"
                : "mobile-hidden tablet-hidden"
          }`}
        >
          {initialError ? (
            <div className="ai-state-wrapper">
              <div className="ai-state-card error">
                <AlertTriangle size={28} />
                <h2>Unable to Open Study Assistant</h2>
                <p>{initialError}</p>
                <button className="ai-primary-btn" onClick={() => initAnalysis(false)}>
                  <RotateCcw size={14} />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          ) : isTriggering ||
            !analysisState ||
            analysisState.status === "not_started" ||
            analysisState.status === "queued" ||
            analysisState.status === "extracting" ||
            analysisState.status === "analyzing" ? (
            <div className="ai-load1-wrapper">
              <div className="ai-load1-container">
                <div className="ai-load1-ring-wrap" role="status" aria-live="polite">
                  <div className="ai-load1-ring" aria-hidden="true" />
                  <FileText size={26} className="ai-load1-center-icon" aria-hidden="true" />
                </div>

                <h2 className="ai-load1-heading">Preparing Document Study Guide</h2>
                <p className="ai-load1-status">{getLoad1StatusText(analysisState, isTriggering)}</p>

                <div className="ai-load1-stepper" aria-label="Document analysis progress stages">
                  {load1Stages.map((stage, idx) => (
                    <React.Fragment key={stage.step}>
                      <div className={`ai-load1-step ${stage.state}`}>
                        <div className={`ai-load1-node ${stage.state}`}>
                          {stage.state === "done" ? (
                            <Check size={14} strokeWidth={2.75} />
                          ) : (
                            <span>{stage.step}</span>
                          )}
                        </div>
                        <span className={`ai-load1-label ${stage.state}`}>{stage.label}</span>
                      </div>
                      {idx < load1Stages.length - 1 && (
                        <div
                          className={`ai-load1-connector ${stage.state === "done" ? "done" : ""}`}
                          aria-hidden="true"
                        />
                      )}
                    </React.Fragment>
                  ))}
                </div>

                <div className="ai-load1-info-banner">
                  <Info size={16} className="ai-load1-info-icon" aria-hidden="true" />
                  <span>
                    This analysis is generated once per file version and shared with your group.
                  </span>
                </div>

                {load1MetaCells.length > 0 && (
                  <div className="ai-load1-meta-bar">
                    {load1MetaCells.map((cell) => (
                      <div key={cell.key} className="ai-load1-meta-cell">
                        <span className="ai-load1-meta-icon" aria-hidden="true">
                          {cell.icon}
                        </span>
                        <div className="ai-load1-meta-text">
                          <span
                            className={`ai-load1-meta-value ${cell.muted ? "muted" : ""}`}
                            title={cell.value}
                          >
                            {cell.value}
                          </span>
                          <span className="ai-load1-meta-label">{cell.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : analysisState.status === "failed" ? (
            <div className="ai-state-wrapper">
              <div className="ai-state-card error">
                <AlertTriangle size={28} />
                <h2>Document Analysis Failed</h2>
                <p>{analysisState.errorMessage || "An unexpected error occurred while analyzing this file."}</p>
                <button className="ai-primary-btn" onClick={() => initAnalysis(true)}>
                  <RotateCcw size={14} />
                  <span>Retry Analysis</span>
                </button>
              </div>
            </div>
          ) : analysis ? (
            <div className="ai-reader-scroll" ref={readerScrollRef}>
              <div className="ai-reader-container">
                {activeSection === "overview" && (
                  <div className="ai-doc-section">
                    <div className="ai-overview-hero">
                      <span className="ai-eyebrow">
                        {analysis.overview.subject || "Document Overview"}
                      </span>
                      <h2 className="ai-hero-title">
                        {analysis.overview.title || fileMeta?.originalName}
                      </h2>
                      <p className="ai-prose ai-hero-intro">{analysis.overview.introduction}</p>
                    </div>

                    <div className="ai-surface-block">
                      <div className="ai-block-heading">
                        <FileText size={17} className="ai-block-icon accent" />
                        <h3>Complete Summary</h3>
                      </div>
                      <p className="ai-prose">{analysis.overview.summary}</p>
                    </div>

                    {analysis.overview.topicsCovered?.length > 0 && (
                      <div className="ai-surface-block">
                        <div className="ai-block-heading">
                          <Layers size={17} className="ai-block-icon accent" />
                          <h3>Topics Covered</h3>
                        </div>
                        <ul className="ai-topics-grid">
                          {analysis.overview.topicsCovered.map((topic, idx) => (
                            <li key={idx}>{topic}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.overview.structure?.length > 0 && (
                      <div className="ai-surface-block">
                        <div className="ai-block-heading">
                          <BookOpen size={17} className="ai-block-icon" />
                          <h3>Document Structure</h3>
                        </div>
                        <ol className="ai-numbered-list">
                          {analysis.overview.structure.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}

                {activeSection === "detailed" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Detailed Explanation</h2>
                      <p className="ai-section-subtitle">
                        In-depth breakdown of core topics, examples, and key terminology from this document.
                      </p>
                    </div>
                    <div className="ai-editorial-list">
                      {(analysis.detailedExplanation || []).map((item, idx) => (
                        <article key={idx} className="ai-editorial-item">
                          <div className="ai-card-header-row">
                            <h3 className="ai-item-title">{item.topic}</h3>
                            {item.pageReference && (
                              <span className="ai-ref-badge">{item.pageReference}</span>
                            )}
                          </div>
                          <p className="ai-prose">{item.explanation}</p>
                          {item.example && (
                            <div className="ai-callout">
                              <strong>Example:</strong> {item.example}
                            </div>
                          )}
                          {item.terminology && item.terminology.length > 0 && (
                            <div className="ai-pill-row">
                              {item.terminology.map((t, tIdx) => (
                                <span key={tIdx} className="ai-term-pill">{t}</span>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                {activeSection === "important" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Important Points</h2>
                      <p className="ai-section-subtitle">
                        Essential facts, definitions, formulas, and comparative takeaways.
                      </p>
                    </div>

                    {analysis.importantPoints?.facts?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Key Facts &amp; Concepts</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.facts.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.importantPoints?.definitions?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Important Definitions</h3>
                        <div className="ai-def-list">
                          {analysis.importantPoints.definitions.map((d, i) => (
                            <div key={i} className="ai-def-item">
                              <span className="ai-def-term">{d.term}</span>
                              <span className="ai-def-desc">{d.definition}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {analysis.importantPoints?.formulas?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Formulas &amp; Rules</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.formulas.map((f, i) => (
                            <li key={i}>
                              <code className="ai-inline-code">{f}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.importantPoints?.comparisons?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Comparisons &amp; Differences</h3>
                        <div className="ai-sub-list">
                          {analysis.importantPoints.comparisons.map((comp, i) => (
                            <div key={i} className="ai-sub-block">
                              <h4>{comp.title}</h4>
                              <ul className="ai-bullet-list">
                                {(comp.points || []).map((p, pi) => (
                                  <li key={pi}>{p}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {analysis.importantPoints?.keyObservations?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Important Observations</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.keyObservations.map((o, i) => (
                            <li key={i}>{o}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {activeSection === "chapters" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Chapter-Wise Breakdown</h2>
                      <p className="ai-section-subtitle">
                        Structured unit-by-unit study notes extracted from the document.
                      </p>
                    </div>

                    {(analysis.chapterWise || []).length === 0 ? (
                      <div className="ai-surface-block">
                        <p className="ai-prose">
                          No distinct chapter breakdown was identified in this document.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="ai-chapter-nav" role="tablist" aria-label="Document chapters">
                          {analysis.chapterWise.map((ch, idx) => (
                            <button
                              key={idx}
                              type="button"
                              role="tab"
                              aria-selected={selectedChapterIdx === idx}
                              className={`ai-chapter-btn ${selectedChapterIdx === idx ? "active" : ""}`}
                              onClick={() => setSelectedChapterIdx(idx)}
                            >
                              {ch.chapterTitle || `Unit ${idx + 1}`}
                            </button>
                          ))}
                        </div>

                        {analysis.chapterWise[selectedChapterIdx] && (() => {
                          const ch = analysis.chapterWise[selectedChapterIdx];
                          return (
                            <div className="ai-surface-block">
                              <div className="ai-card-header-row">
                                <h3 className="ai-item-title">{ch.chapterTitle}</h3>
                                {ch.pageReferences && (
                                  <span className="ai-ref-badge">{ch.pageReferences}</span>
                                )}
                              </div>
                              <p className="ai-prose">{ch.summary}</p>

                              {ch.detailedTopics?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Detailed Topics</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.detailedTopics.map((t, i) => (
                                      <li key={i}>{t}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {ch.definitions?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Definitions</h4>
                                  <div className="ai-def-list">
                                    {ch.definitions.map((d, i) => (
                                      <div key={i} className="ai-def-item">
                                        <span className="ai-def-term">{d.term}</span>
                                        <span className="ai-def-desc">{d.definition}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {ch.keyPoints?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Key Points</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.keyPoints.map((k, i) => (
                                      <li key={i}>{k}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {ch.examples?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Examples</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.examples.map((ex, i) => (
                                      <li key={i}>{ex}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {ch.potentialExamQuestions?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Potential Exam Questions</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.potentialExamQuestions.map((q, i) => (
                                      <li key={i}>{q}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                )}

                {activeSection === "exam" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Exam Questions</h2>
                      <p className="ai-section-subtitle">
                        Practice short, medium, long-form, and comparison questions with model answers.
                      </p>
                    </div>

                    <div className="ai-disclaimer-banner">
                      <AlertTriangle size={15} />
                      <span>
                        {analysis.examPreparation?.disclaimer ||
                          "AI-generated practice questions grounded in this document, not guaranteed examination questions."}
                      </span>
                    </div>

                    {[
                      {
                        title: "2-Mark Short Questions",
                        list: analysis.examPreparation?.twoMarkQuestions || [],
                        prefix: "2m",
                      },
                      {
                        title: "5-Mark Medium Questions",
                        list: analysis.examPreparation?.fiveMarkQuestions || [],
                        prefix: "5m",
                      },
                      {
                        title: "8 / 10-Mark Long Questions",
                        list: analysis.examPreparation?.eightTenMarkQuestions || [],
                        prefix: "10m",
                      },
                      {
                        title: "Comparison Questions",
                        list: analysis.examPreparation?.comparisonQuestions || [],
                        prefix: "cmp",
                      },
                    ].map(
                      (group) =>
                        group.list.length > 0 && (
                          <div key={group.prefix} className="ai-surface-block">
                            <h3 className="ai-block-title">{group.title}</h3>
                            <div className="ai-qa-list">
                              {group.list.map((qa, idx) => {
                                const key = `${group.prefix}-${idx}`;
                                const isOpen = Boolean(expandedAnswers[key]);
                                return (
                                  <div key={key} className="ai-qa-item">
                                    <button
                                      type="button"
                                      className="ai-qa-question"
                                      onClick={() => toggleAnswer(key)}
                                      aria-expanded={isOpen}
                                    >
                                      <span>
                                        Q{idx + 1}. {qa.question}
                                      </span>
                                      {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                    </button>
                                    {isOpen && <div className="ai-qa-answer">{qa.answer}</div>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )
                    )}
                  </div>
                )}

                {activeSection === "mcqs" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Practice MCQs</h2>
                      <p className="ai-section-subtitle">
                        Test your understanding with instant answer verification and explanations.
                      </p>
                    </div>

                    <div className="ai-disclaimer-banner">
                      <AlertTriangle size={15} />
                      <span>
                        {analysis.examPreparation?.disclaimer ||
                          "AI-generated practice MCQs grounded in this document."}
                      </span>
                    </div>

                    <div className="ai-editorial-list">
                      {(analysis.examPreparation?.mcqs || []).map((mcq, idx) => {
                        const selected = mcqSelections[idx];
                        return (
                          <div key={idx} className="ai-surface-block">
                            <h3 className="ai-mcq-q">
                              {idx + 1}. {mcq.question}
                            </h3>
                            <div className="ai-mcq-options">
                              {(mcq.options || []).map((opt, oIdx) => {
                                const isSelected = selected === opt;
                                const isCorrect = opt === mcq.correctAnswer;
                                let stateClass = "";
                                if (selected) {
                                  if (isCorrect) stateClass = "correct";
                                  else if (isSelected) stateClass = "wrong";
                                }
                                return (
                                  <button
                                    key={oIdx}
                                    type="button"
                                    className={`ai-mcq-opt ${stateClass} ${isSelected ? "selected" : ""}`}
                                    onClick={() =>
                                      setMcqSelections((prev) => ({ ...prev, [idx]: opt }))
                                    }
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {selected && (
                              <div className="ai-mcq-feedback">
                                <strong>
                                  {selected === mcq.correctAnswer
                                    ? "Correct!"
                                    : `Answer: ${mcq.correctAnswer}`}
                                </strong>
                                <p>{mcq.explanation}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeSection === "revision" && (
                  <div className="ai-doc-section">
                    <div className="ai-section-header">
                      <h2 className="ai-section-title">Quick Revision</h2>
                      <p className="ai-section-subtitle">
                        Condensed last-minute notes, formulas, and key contrasts.
                      </p>
                    </div>

                    <div className="ai-surface-block">
                      <h3 className="ai-block-title">Last-Minute Summary</h3>
                      <p className="ai-prose">{analysis.quickRevision?.lastMinuteSummary}</p>
                    </div>

                    {analysis.quickRevision?.shortNotes?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Quick Revision Notes</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.shortNotes.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.quickRevision?.formulaSheet?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Formula Sheet</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.formulaSheet.map((f, i) => (
                            <li key={i}>
                              <code className="ai-inline-code">{f}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.quickRevision?.keyDifferences?.length > 0 && (
                      <div className="ai-surface-block">
                        <h3 className="ai-block-title">Important Differences</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.keyDifferences.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </section>

        {/* RIGHT PANEL: Private AI Chat */}
        <aside
          className={`ai-chat-panel ${
            mobileTab === "chat" ? "mobile-visible tablet-visible" : "mobile-hidden tablet-hidden"
          }`}
        >
          {/* Chat Header: Conversation Switcher + Answer Mode Toggle */}
          <div className="ai-chat-header">
            <div className="ai-chat-conv-bar">
              <div className="ai-conv-pills">
                {conversations.length === 0 ? (
                  <span className="ai-conv-empty">Private study chat</span>
                ) : (
                  conversations.map((conv) => (
                    <div
                      key={conv._id}
                      className={`ai-conv-chip ${activeConvId === conv._id ? "active" : ""}`}
                    >
                      {editingConvId === conv._id ? (
                        <div className="ai-conv-edit">
                          <input
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveRename(conv._id);
                              if (e.key === "Escape") setEditingConvId(null);
                            }}
                            autoFocus
                          />
                          <button type="button" onClick={() => handleSaveRename(conv._id)} title="Save">
                            <Check size={12} />
                          </button>
                          <button type="button" onClick={() => setEditingConvId(null)} title="Cancel">
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="ai-conv-select"
                            onClick={() => handleSelectConversation(conv._id)}
                            title={conv.title}
                          >
                            {conv.title}
                          </button>
                          <button
                            type="button"
                            className="ai-conv-action"
                            onClick={() => {
                              setEditingConvId(conv._id);
                              setEditingTitle(conv.title);
                            }}
                            title="Rename chat"
                          >
                            <Edit3 size={11} />
                          </button>
                          <button
                            type="button"
                            className="ai-conv-action danger"
                            onClick={() => handleDeleteConversation(conv._id)}
                            title="Delete chat"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="ai-mode-toggle-row">
              <span className="ai-mode-label">Answer Mode</span>
              <div className="ai-mode-segmented">
                <button
                  type="button"
                  className={answerMode === "document_only" ? "active" : ""}
                  onClick={() => handleModeChange("document_only")}
                  title="Strict grounding in uploaded document only"
                >
                  Document Only
                </button>
                <button
                  type="button"
                  className={answerMode === "document_plus_general" ? "active" : ""}
                  onClick={() => handleModeChange("document_plus_general")}
                  title="Document context plus general academic explanation"
                >
                  Doc + General
                </button>
              </div>
            </div>
          </div>

          {/* Chat Messages / Empty State */}
          <div className="ai-chat-messages">
            {messages.length === 0 && !isStreaming ? (
              <div className="ai-chat-welcome">
                <div className="ai-welcome-icon">
                  <Sparkles size={22} />
                </div>
                <h3>Study with AI</h3>
                <p>
                  Ask questions, get explanations, generate notes, MCQs and more from this document.
                </p>
                <div className="ai-suggested-prompts">
                  {SUGGESTED_PROMPTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ai-prompt-card"
                      disabled={!isReady}
                      onClick={() => sendMessage(item.prompt)}
                      title={item.prompt}
                    >
                      <span className="ai-prompt-card-icon">{item.icon}</span>
                      <span className="ai-prompt-card-title">{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div key={msg._id} className={`ai-msg-row ${msg.sender}`}>
                    <div className={`ai-msg-bubble ${msg.sender}`}>
                      {msg.sender === "assistant" ? (
                        <div className="ai-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.message}</ReactMarkdown>
                        </div>
                      ) : (
                        <p>{msg.message}</p>
                      )}

                      {msg.sender === "assistant" &&
                        msg.sourceReferences &&
                        msg.sourceReferences.length > 0 && (
                          <div className="ai-msg-sources">
                            {msg.sourceReferences.slice(0, 4).map((ref, idx) => (
                              <span key={idx} className="ai-source-pill" title={ref.excerpt}>
                                Page {ref.pageNumber}
                                {ref.sectionTitle ? ` · ${ref.sectionTitle}` : ""}
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  </div>
                ))}

                {isStreaming && (
                  <div className="ai-msg-row assistant">
                    <div className="ai-msg-bubble assistant streaming">
                      {streamingText ? (
                        <div className="ai-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                        </div>
                      ) : (
                        <div className="ai-typing-dots">
                          <span />
                          <span />
                          <span />
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Chat Error Banner */}
          {chatError && (
            <div className="ai-chat-error">
              <span>{chatError}</span>
              {lastFailedPrompt && (
                <button type="button" onClick={() => sendMessage(lastFailedPrompt)}>
                  <RotateCcw size={12} />
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Fixed Chat Input Composer */}
          <form
            className="ai-chat-input-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(chatInput);
            }}
          >
            <div className="ai-composer-box">
              <span className="ai-composer-attach" title="Grounded in this document" aria-hidden="true">
                <Paperclip size={16} />
              </span>
              <textarea
                className="ai-chat-textarea"
                rows={1}
                placeholder={
                  isReady
                    ? "Ask a question about this document..."
                    : "Waiting for document analysis to complete..."
                }
                value={chatInput}
                disabled={!isReady || isStreaming}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(chatInput);
                  }
                }}
              />
              <button
                type="submit"
                className="ai-send-btn"
                disabled={!isReady || isStreaming || !chatInput.trim()}
                title="Send message"
              >
                <Send size={16} />
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
