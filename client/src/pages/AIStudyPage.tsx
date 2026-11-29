import React, { useEffect, useState, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft,
  Sparkles,
  BookOpen,
  FileText,
  Lightbulb,
  Layers,
  GraduationCap,
  CheckCircle2,
  Zap,
  MessageSquarePlus,
  Send,
  Trash2,
  Edit3,
  Check,
  X,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  api,
  AIAnalysisStatusResponse,
  AIConversationItem,
  AIMessageItem,
} from "../services/api";
import { useToast } from "../components/Toast/ToastContext";

type AnalysisSectionId =
  | "overview"
  | "detailed"
  | "important"
  | "chapters"
  | "exam"
  | "mcqs"
  | "revision";

const ANALYSIS_TABS: Array<{ id: AnalysisSectionId; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <BookOpen size={14} /> },
  { id: "detailed", label: "Detailed Explanation", icon: <FileText size={14} /> },
  { id: "important", label: "Important Points", icon: <Lightbulb size={14} /> },
  { id: "chapters", label: "Chapter-Wise", icon: <Layers size={14} /> },
  { id: "exam", label: "Exam Questions", icon: <GraduationCap size={14} /> },
  { id: "mcqs", label: "MCQs", icon: <CheckCircle2 size={14} /> },
  { id: "revision", label: "Quick Revision", icon: <Zap size={14} /> },
];

const SUGGESTED_PROMPTS = [
  "Summarize the entire document clearly",
  "Explain the most difficult concept in simple terms",
  "Give me 5 important 5-mark exam questions with answers",
  "Generate 10 practice MCQs from this document",
  "List all key definitions and formulas",
];

interface AIStudyPageProps {
  fileId: string;
  onBack: (groupId?: string) => void;
}

export function AIStudyPage({ fileId, onBack }: AIStudyPageProps) {
  const { showToast, updateToast } = useToast();
  const analysisToastIdRef = useRef<string | null>(null);
  const [analysisState, setAnalysisState] = useState<AIAnalysisStatusResponse | null>(null);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [isTriggering, setIsTriggering] = useState(true);

  const [activeSection, setActiveSection] = useState<AnalysisSectionId>("overview");
  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);
  const [mcqSelections, setMcqSelections] = useState<Record<number, string>>({});
  const [expandedAnswers, setExpandedAnswers] = useState<Record<string, boolean>>({});
  const [mobileTab, setMobileTab] = useState<"analysis" | "chat">("analysis");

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
  const pollTimerRef = useRef<number | null>(null);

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
        if (res.status === "queued" || res.status === "extracting" || res.status === "analyzing") {
          analysisToastIdRef.current = showToast({
            type: "loading",
            title: "Analyzing document",
            message: "AI is processing your file.",
            duration: 0,
          });
        } else if (res.status === "failed") {
          showToast({
            type: "error",
            title: "Analysis failed",
            message: res.errorMessage || "Could not analyze this document.",
            action: { label: "Retry", onClick: () => initAnalysis(true) },
          });
        }
      } catch (err) {
        const msg = (err as Error).message || "Failed to load document analysis";
        setInitialError(msg);
        const isQuota = msg.toLowerCase().includes("limit") || msg.toLowerCase().includes("quota");
        showToast({
          type: isQuota ? "warning" : "error",
          title: isQuota ? "AI usage limit reached" : "Analysis unavailable",
          message: msg,
        });
      } finally {
        setIsTriggering(false);
      }
    },
    [fileId, showToast]
  );

  useEffect(() => {
    const fileName = analysisState?.file?.originalName;
    document.title = fileName ? `AI Study - ${fileName} | FileShare` : "AI Study | FileShare";
  }, [analysisState?.file?.originalName]);

  useEffect(() => {
    initAnalysis(false);
  }, [initAnalysis]);

  // Poll status while queued / extracting / analyzing
  useEffect(() => {
    const status = analysisState?.status;
    if (status === "queued" || status === "extracting" || status === "analyzing") {
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const next = await api.getAIAnalysisStatus(fileId);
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
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [analysisState?.status, fileId]);

  // Load user's private conversations for this file
  const loadConversations = useCallback(async () => {
    try {
      const { conversations: list } = await api.listAIConversations(fileId);
      setConversations(list);
      if (list.length > 0 && !activeConvId) {
        setActiveConvId(list[0]._id);
        setAnswerMode(list[0].answerMode || "document_only");
      }
    } catch {
      // Handled when user opens chat
    }
  }, [fileId, activeConvId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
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

  const handleNewChat = async () => {
    try {
      const { conversation } = await api.createAIConversation(fileId, "New Study Chat", answerMode);
      setConversations((prev) => [conversation, ...prev]);
      setActiveConvId(conversation._id);
      setMessages([]);
      setChatError(null);
      setMobileTab("chat");
    } catch (err) {
      setChatError((err as Error).message || "Could not create a new chat");
    }
  };

  const handleDeleteConversation = async (convId: string) => {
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

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setChatInput("");
    setIsStreaming(true);
    setStreamingText("");

    try {
      let accumulated = "";
      await api.streamAIChatMessage(targetConvId, text, answerMode, {
        onChunk: (chunk) => {
          accumulated += chunk;
          setStreamingText(accumulated);
        },
        onDone: (payload) => {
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
      });
    } catch (err) {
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
      setIsStreaming(false);
      setStreamingText("");
    }
  };

  const toggleAnswer = (key: string) => {
    setExpandedAnswers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const analysis = analysisState?.analysis;
  const isReady = analysisState?.status === "completed" && Boolean(analysis);

  return (
    <div className="ai-study-root">
      {/* Top Bar */}
      <header className="ai-study-topbar">
        <div className="ai-topbar-left">
          <button
            className="ai-back-btn"
            onClick={() => onBack(analysisState?.file?.groupId)}
            title="Return to FileShare"
          >
            <ArrowLeft size={16} />
            <span>Back to FileShare</span>
          </button>

          <div className="ai-brand-divider" />

          <div className="ai-doc-meta">
            <div className="ai-doc-title-row">
              <span className="ai-badge-pill">
                <Sparkles size={12} />
                FileShare AI
              </span>
              <h1 className="ai-doc-filename" title={analysisState?.file?.originalName}>
                {analysisState?.file?.originalName || "Loading document..."}
              </h1>
            </div>
            {analysisState?.file?.groupName && (
              <span className="ai-doc-group-name">Group: {analysisState.file.groupName}</span>
            )}
          </div>
        </div>

        <div className="ai-topbar-right">
          {analysisState?.provider && (
            <span className="ai-model-pill" title="Powered by external AI API">
              <ShieldCheck size={13} />
              {analysisState.provider.toUpperCase()} · {analysisState.model}
            </span>
          )}

          <button className="ai-new-chat-btn" onClick={handleNewChat} disabled={!isReady}>
            <MessageSquarePlus size={15} />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="ai-mobile-tabs">
        <button
          className={`ai-mobile-tab-btn ${mobileTab === "analysis" ? "active" : ""}`}
          onClick={() => setMobileTab("analysis")}
        >
          <BookOpen size={15} />
          <span>Document Analysis</span>
        </button>
        <button
          className={`ai-mobile-tab-btn ${mobileTab === "chat" ? "active" : ""}`}
          onClick={() => setMobileTab("chat")}
        >
          <Sparkles size={15} />
          <span>AI Study Chat</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="ai-study-workspace">
        {/* LEFT PANEL: Document Analysis */}
        <section className={`ai-analysis-panel ${mobileTab === "analysis" ? "mobile-visible" : "mobile-hidden"}`}>
          {initialError ? (
            <div className="ai-state-card error">
              <AlertTriangle size={28} />
              <h2>Unable to Open Study Assistant</h2>
              <p>{initialError}</p>
              <button className="ai-primary-btn" onClick={() => initAnalysis(false)}>
                <RotateCcw size={14} />
                <span>Try Again</span>
              </button>
            </div>
          ) : isTriggering || !analysisState || analysisState.status === "queued" || analysisState.status === "extracting" || analysisState.status === "analyzing" ? (
            <div className="ai-state-card loading">
              <div className="ai-spinner-ring" />
              <h2>Preparing Document Study Guide</h2>
              <p className="ai-stage-text">
                {analysisState?.progressStage || "Checking cached analysis..."}
              </p>
              <div className="ai-progress-steps">
                <span className={analysisState?.status === "queued" ? "active" : "done"}>1. Queued</span>
                <span className={analysisState?.status === "extracting" ? "active" : analysisState?.status === "analyzing" ? "done" : ""}>
                  2. Extracting Text
                </span>
                <span className={analysisState?.status === "analyzing" ? "active" : ""}>
                  3. Generating AI Notes
                </span>
              </div>
              <p className="ai-sub-note">
                This analysis is generated once per file version and shared with your group.
              </p>
            </div>
          ) : analysisState.status === "failed" ? (
            <div className="ai-state-card error">
              <AlertTriangle size={28} />
              <h2>Document Analysis Failed</h2>
              <p>{analysisState.errorMessage || "An unexpected error occurred while analyzing this file."}</p>
              <button className="ai-primary-btn" onClick={() => initAnalysis(true)}>
                <RotateCcw size={14} />
                <span>Retry Analysis</span>
              </button>
            </div>
          ) : analysis ? (
            <>
              {/* Section Navigation Tabs */}
              <nav className="ai-section-tabs" aria-label="Analysis sections">
                {ANALYSIS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    className={`ai-section-tab ${activeSection === tab.id ? "active" : ""}`}
                    onClick={() => setActiveSection(tab.id)}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </nav>

              {/* Section Body */}
              <div className="ai-section-content">
                {activeSection === "overview" && (
                  <div className="ai-doc-section">
                    <div className="ai-card">
                      <span className="ai-eyebrow">{analysis.overview.subject || "Document Overview"}</span>
                      <h2 className="ai-section-heading">{analysis.overview.title || analysisState.file.originalName}</h2>
                      <p className="ai-prose">{analysis.overview.introduction}</p>
                    </div>

                    <div className="ai-card">
                      <h3 className="ai-card-title">Complete Summary</h3>
                      <p className="ai-prose">{analysis.overview.summary}</p>
                    </div>

                    {analysis.overview.topicsCovered?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Topics Covered</h3>
                        <ul className="ai-bullet-list">
                          {analysis.overview.topicsCovered.map((topic, idx) => (
                            <li key={idx}>{topic}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.overview.structure?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Document Structure</h3>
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
                    {(analysis.detailedExplanation || []).map((item, idx) => (
                      <div key={idx} className="ai-card">
                        <div className="ai-card-header-row">
                          <h3 className="ai-card-title">{item.topic}</h3>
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
                      </div>
                    ))}
                  </div>
                )}

                {activeSection === "important" && (
                  <div className="ai-doc-section">
                    {analysis.importantPoints?.facts?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Key Facts & Concepts</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.facts.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    )}

                    {analysis.importantPoints?.definitions?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Important Definitions</h3>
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
                      <div className="ai-card">
                        <h3 className="ai-card-title">Formulas & Rules</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.formulas.map((f, i) => (
                            <li key={i}><code>{f}</code></li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.importantPoints?.comparisons?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Comparisons & Differences</h3>
                        {analysis.importantPoints.comparisons.map((comp, i) => (
                          <div key={i} className="ai-sub-block">
                            <h4>{comp.title}</h4>
                            <ul className="ai-bullet-list">
                              {(comp.points || []).map((p, pi) => <li key={pi}>{p}</li>)}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}

                    {analysis.importantPoints?.keyObservations?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Important Observations</h3>
                        <ul className="ai-bullet-list">
                          {analysis.importantPoints.keyObservations.map((o, i) => <li key={i}>{o}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {activeSection === "chapters" && (
                  <div className="ai-doc-section">
                    {(analysis.chapterWise || []).length === 0 ? (
                      <div className="ai-card">
                        <p className="ai-prose">No distinct chapter breakdown was identified in this document.</p>
                      </div>
                    ) : (
                      <>
                        <div className="ai-chapter-nav">
                          {analysis.chapterWise.map((ch, idx) => (
                            <button
                              key={idx}
                              className={`ai-chapter-pill ${selectedChapterIdx === idx ? "active" : ""}`}
                              onClick={() => setSelectedChapterIdx(idx)}
                            >
                              {ch.chapterTitle || `Unit ${idx + 1}`}
                            </button>
                          ))}
                        </div>

                        {analysis.chapterWise[selectedChapterIdx] && (() => {
                          const ch = analysis.chapterWise[selectedChapterIdx];
                          return (
                            <div className="ai-card">
                              <div className="ai-card-header-row">
                                <h3 className="ai-section-heading">{ch.chapterTitle}</h3>
                                {ch.pageReferences && <span className="ai-ref-badge">{ch.pageReferences}</span>}
                              </div>
                              <p className="ai-prose">{ch.summary}</p>

                              {ch.detailedTopics?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Detailed Topics</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.detailedTopics.map((t, i) => <li key={i}>{t}</li>)}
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
                                    {ch.keyPoints.map((k, i) => <li key={i}>{k}</li>)}
                                  </ul>
                                </div>
                              )}

                              {ch.examples?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Examples</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.examples.map((ex, i) => <li key={i}>{ex}</li>)}
                                  </ul>
                                </div>
                              )}

                              {ch.potentialExamQuestions?.length > 0 && (
                                <div className="ai-sub-block">
                                  <h4>Potential Exam Questions</h4>
                                  <ul className="ai-bullet-list">
                                    {ch.potentialExamQuestions.map((q, i) => <li key={i}>{q}</li>)}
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
                    <div className="ai-disclaimer-banner">
                      <AlertTriangle size={15} />
                      <span>
                        {analysis.examPreparation?.disclaimer ||
                          "AI-generated practice questions grounded in this document, not guaranteed examination questions."}
                      </span>
                    </div>

                    {[
                      { title: "2-Mark Short Questions", list: analysis.examPreparation?.twoMarkQuestions || [], prefix: "2m" },
                      { title: "5-Mark Medium Questions", list: analysis.examPreparation?.fiveMarkQuestions || [], prefix: "5m" },
                      { title: "8 / 10-Mark Long Questions", list: analysis.examPreparation?.eightTenMarkQuestions || [], prefix: "10m" },
                      { title: "Comparison Questions", list: analysis.examPreparation?.comparisonQuestions || [], prefix: "cmp" },
                    ].map(
                      (group) =>
                        group.list.length > 0 && (
                          <div key={group.prefix} className="ai-card">
                            <h3 className="ai-card-title">{group.title}</h3>
                            <div className="ai-qa-list">
                              {group.list.map((qa, idx) => {
                                const key = `${group.prefix}-${idx}`;
                                const isOpen = Boolean(expandedAnswers[key]);
                                return (
                                  <div key={key} className="ai-qa-item">
                                    <button className="ai-qa-question" onClick={() => toggleAnswer(key)}>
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
                    <div className="ai-disclaimer-banner">
                      <AlertTriangle size={15} />
                      <span>
                        {analysis.examPreparation?.disclaimer ||
                          "AI-generated practice MCQs grounded in this document."}
                      </span>
                    </div>

                    {(analysis.examPreparation?.mcqs || []).map((mcq, idx) => {
                      const selected = mcqSelections[idx];
                      return (
                        <div key={idx} className="ai-card">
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
                                  className={`ai-mcq-opt ${stateClass} ${isSelected ? "selected" : ""}`}
                                  onClick={() => setMcqSelections((prev) => ({ ...prev, [idx]: opt }))}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {selected && (
                            <div className="ai-mcq-feedback">
                              <strong>
                                {selected === mcq.correctAnswer ? "Correct!" : `Answer: ${mcq.correctAnswer}`}
                              </strong>
                              <p>{mcq.explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeSection === "revision" && (
                  <div className="ai-doc-section">
                    <div className="ai-card">
                      <h3 className="ai-card-title">Last-Minute Summary</h3>
                      <p className="ai-prose">{analysis.quickRevision?.lastMinuteSummary}</p>
                    </div>

                    {analysis.quickRevision?.shortNotes?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Quick Revision Notes</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.shortNotes.map((n, i) => <li key={i}>{n}</li>)}
                        </ul>
                      </div>
                    )}

                    {analysis.quickRevision?.formulaSheet?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Formula Sheet</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.formulaSheet.map((f, i) => (
                            <li key={i}><code>{f}</code></li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.quickRevision?.keyDifferences?.length > 0 && (
                      <div className="ai-card">
                        <h3 className="ai-card-title">Important Differences</h3>
                        <ul className="ai-bullet-list">
                          {analysis.quickRevision.keyDifferences.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </section>

        {/* RIGHT PANEL: Private AI Chat */}
        <aside className={`ai-chat-panel ${mobileTab === "chat" ? "mobile-visible" : "mobile-hidden"}`}>
          {/* Chat Header: Conversation Switcher + Mode Toggle */}
          <div className="ai-chat-header">
            <div className="ai-chat-conv-bar">
              <div className="ai-conv-pills">
                {conversations.length === 0 ? (
                  <span className="ai-conv-empty">Your private study chats</span>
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
                          <button onClick={() => handleSaveRename(conv._id)} title="Save">
                            <Check size={12} />
                          </button>
                          <button onClick={() => setEditingConvId(null)} title="Cancel">
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            className="ai-conv-select"
                            onClick={() => setActiveConvId(conv._id)}
                            title={conv.title}
                          >
                            {conv.title}
                          </button>
                          <button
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
              <span className="ai-mode-label">Answer Mode:</span>
              <div className="ai-mode-segmented">
                <button
                  className={answerMode === "document_only" ? "active" : ""}
                  onClick={() => handleModeChange("document_only")}
                  title="Strict grounding in uploaded document only"
                >
                  Document Only
                </button>
                <button
                  className={answerMode === "document_plus_general" ? "active" : ""}
                  onClick={() => handleModeChange("document_plus_general")}
                  title="Document context plus general academic explanation"
                >
                  Doc + General
                </button>
              </div>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="ai-chat-messages">
            {messages.length === 0 && !isStreaming ? (
              <div className="ai-chat-welcome">
                <div className="ai-welcome-icon">
                  <Sparkles size={22} />
                </div>
                <h3>Ask anything about this document</h3>
                <p>
                  Your conversations are completely private to you. Try a quick study prompt below:
                </p>
                <div className="ai-suggested-prompts">
                  {SUGGESTED_PROMPTS.map((p, idx) => (
                    <button
                      key={idx}
                      className="ai-prompt-chip"
                      disabled={!isReady}
                      onClick={() => sendMessage(p)}
                    >
                      {p}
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

                      {msg.sender === "assistant" && msg.sourceReferences && msg.sourceReferences.length > 0 && (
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
                <button onClick={() => sendMessage(lastFailedPrompt)}>
                  <RotateCcw size={12} />
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Chat Input */}
          <form
            className="ai-chat-input-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(chatInput);
            }}
          >
            <textarea
              className="ai-chat-textarea"
              rows={2}
              placeholder={
                isReady
                  ? "Ask a follow-up, request examples, 5-mark answers, or MCQs..."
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
          </form>
        </aside>
      </div>
    </div>
  );
}
