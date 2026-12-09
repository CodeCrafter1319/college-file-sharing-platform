import React, { useState } from "react";
import {
  Bug,
  Lightbulb,
  MessageSquare,
  HelpCircle,
  Mail,
  Shield,
  BookOpen,
  FileText,
  ArrowRight,
  Folder,
} from "lucide-react";
import { User } from "../services/api";
import { FeedbackForm, FeedbackCategory } from "../components/FeedbackForm";
import { Icon } from "../components/Icons";
import WaveBackground from "../components/WaveBackground";

export type PublicPageRoute =
  | "/feedback"
  | "/about"
  | "/contact"
  | "/privacy-policy"
  | "/terms"
  | "/faq"
  | "/docs";

interface PublicPageProps {
  route: PublicPageRoute;
  user: User | null;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}

const FAQ_ITEMS = [
  {
    q: "Who can access files uploaded to a FileShare group?",
    a: "Only authenticated members of that specific group can view, preview, or download its files. Files are stored in a private Cloudflare R2 bucket and accessed through short-lived authenticated presigned URLs.",
  },
  {
    q: "Do I need an account to submit feedback or report a bug?",
    a: "No. Anyone can submit bug reports, feature suggestions, or general feedback on the public Feedback & Support page without logging in.",
  },
  {
    q: "What happens when I submit feedback?",
    a: "Your submission is saved in MongoDB with a unique reference ID, and an email notification is sent to the FileShare maintainer inbox for review.",
  },
  {
    q: "What file types and sizes are supported for feedback screenshots?",
    a: "You can attach an optional PNG, JPG, or WebP screenshot up to 5 MB. Uploaded screenshots are validated server-side and stored privately.",
  },
  {
    q: "How does the AI Study Assistant work?",
    a: "For supported document formats (PDF, Word, PowerPoint, text, spreadsheets), FileShare extracts text, generates study notes and quizzes using Google Gemini, and caches the analysis per file version.",
  },
];

function PublicHeader({
  currentRoute,
  isAuthenticated,
  onNavigate,
}: {
  currentRoute: string;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}) {
  const navLinks: Array<{ label: string; path: PublicPageRoute }> = [
    { label: "Docs", path: "/docs" },
    { label: "FAQ", path: "/faq" },
    { label: "About", path: "/about" },
    { label: "Feedback", path: "/feedback" },
    { label: "Contact", path: "/contact" },
  ];

  return (
    <header className="fs-public-header">
      <div className="fs-public-header-inner">
        <button
          type="button"
          className="fs-public-brand"
          onClick={() => onNavigate(isAuthenticated ? "/app" : "/")}
        >
          <Icon name="folder" size={20} className="fs-public-brand-icon" />
          <span className="fs-public-brand-name">FileShare</span>
        </button>

        <nav className="fs-public-nav" aria-label="Public navigation">
          {navLinks.map((item) => (
            <button
              key={item.path}
              type="button"
              className={`fs-public-nav-link ${currentRoute === item.path ? "active" : ""}`}
              onClick={() => onNavigate(item.path)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="fs-public-header-cta">
          {isAuthenticated ? (
            <button
              type="button"
              className="fs-fb-btn-primary"
              onClick={() => onNavigate("/app")}
            >
              <span>Open Workspace</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="fs-fb-btn-secondary"
                onClick={() => onNavigate("/login")}
              >
                Sign In
              </button>
              <button
                type="button"
                className="fs-fb-btn-primary"
                onClick={() => onNavigate("/register")}
              >
                Get Started
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function PublicFooter({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <footer className="fs-public-footer">
      <div className="fs-public-footer-inner">
        <div className="fs-public-footer-brand">
          <strong>FileShare</strong>
          <p>Private academic group file sharing, fast document previews, and AI-assisted study notes.</p>
        </div>

        <div className="fs-public-footer-links">
          <div className="fs-public-footer-col">
            <span>Product</span>
            <button type="button" onClick={() => onNavigate("/")}>Home</button>
            <button type="button" onClick={() => onNavigate("/docs")}>Documentation</button>
            <button type="button" onClick={() => onNavigate("/faq")}>FAQ</button>
          </div>
          <div className="fs-public-footer-col">
            <span>Support</span>
            <button type="button" onClick={() => onNavigate("/feedback")}>Feedback & Support</button>
            <button type="button" onClick={() => onNavigate("/about")}>About</button>
            <button type="button" onClick={() => onNavigate("/contact")}>Contact</button>
          </div>
          <div className="fs-public-footer-col">
            <span>Legal</span>
            <button type="button" onClick={() => onNavigate("/privacy-policy")}>Privacy Policy</button>
            <button type="button" onClick={() => onNavigate("/terms")}>Terms of Service</button>
          </div>
        </div>
      </div>

      <div className="fs-public-footer-bottom">
        <span>© {new Date().getFullYear()} FileShare</span>
        <span>Private & Collaborative Academic File Sharing</span>
      </div>
    </footer>
  );
}

export function PublicPageView({
  route,
  user,
  isAuthenticated,
  onNavigate,
}: PublicPageProps) {
  const [feedbackCategory, setFeedbackCategory] = useState<FeedbackCategory>("bug");

  const selectFeedbackSection = (cat: FeedbackCategory) => {
    setFeedbackCategory(cat);
    const el = document.getElementById("feedback-form-section");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="fs-public-page-root">
      <WaveBackground />
      <PublicHeader
        currentRoute={route}
        isAuthenticated={isAuthenticated}
        onNavigate={onNavigate}
      />

      <main className="fs-public-main">
        {route === "/feedback" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">FEEDBACK & SUPPORT</span>
              <h1>Help us make FileShare better</h1>
              <p>
                Found a bug, have an idea for a new workflow, or want to share general feedback?
                Submit a report below—no account required. Every report is saved securely with a
                unique reference ID and forwarded for review.
              </p>
            </section>

            {/* Three Quick Category Sections */}
            <section className="fs-public-cards-3" aria-label="Feedback options">
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><Bug size={20} /></div>
                <h2>Report a Bug</h2>
                <p>
                  Tell us what you were doing, reproduction steps, and expected vs. actual
                  behaviour. Safe browser and screen context is captured automatically.
                </p>
                <button
                  type="button"
                  className="fs-public-card-action"
                  onClick={() => selectFeedbackSection("bug")}
                >
                  <span>Report a Bug</span>
                  <ArrowRight size={14} />
                </button>
              </article>

              <article className="fs-public-card">
                <div className="fs-public-card-icon"><Lightbulb size={20} /></div>
                <h2>Suggestions</h2>
                <p>
                  Share an idea that would improve study group collaboration, file organization,
                  or AI study workflows.
                </p>
                <button
                  type="button"
                  className="fs-public-card-action"
                  onClick={() => selectFeedbackSection("feature")}
                >
                  <span>Share a Suggestion</span>
                  <ArrowRight size={14} />
                </button>
              </article>

              <article className="fs-public-card">
                <div className="fs-public-card-icon"><MessageSquare size={20} /></div>
                <h2>General Feedback</h2>
                <p>
                  Share usability notes, performance observations, or general support questions
                  with the FileShare team.
                </p>
                <button
                  type="button"
                  className="fs-public-card-action"
                  onClick={() => selectFeedbackSection("general")}
                >
                  <span>Send General Feedback</span>
                  <ArrowRight size={14} />
                </button>
              </article>
            </section>

            {/* Main Submission Form */}
            <section id="feedback-form-section" className="fs-public-panel">
              <div className="fs-public-panel-head">
                <h2>Submit Feedback</h2>
                <p>Attach an optional screenshot (PNG, JPG, or WebP up to 5 MB) if helpful.</p>
              </div>
              <FeedbackForm
                user={user}
                currentRoute="/feedback"
                initialCategory={feedbackCategory}
                onCategoryChange={setFeedbackCategory}
              />
            </section>

            {/* FAQ & Contact Support */}
            <section className="fs-public-grid-2">
              <div className="fs-public-panel">
                <div className="fs-public-panel-head">
                  <h2><HelpCircle size={18} /> Frequently Asked Questions</h2>
                </div>
                <div className="fs-public-faq-list">
                  {FAQ_ITEMS.slice(0, 4).map((item) => (
                    <div key={item.q} className="fs-public-faq-item">
                      <h3>{item.q}</h3>
                      <p>{item.a}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="fs-public-panel">
                <div className="fs-public-panel-head">
                  <h2><Mail size={18} /> Contact Support</h2>
                </div>
                <p className="fs-public-body-text">
                  All support inquiries and bug reports submitted through this form are logged in
                  our database with a tracking reference ID and delivered directly to the FileShare
                  maintainer inbox.
                </p>
                <p className="fs-public-body-text">
                  If you include your email address, we can follow up using the Reply-To header
                  without exposing your address publicly.
                </p>
                <div className="fs-public-inline-links">
                  <button type="button" className="fs-fb-btn-secondary" onClick={() => onNavigate("/docs")}>
                    Read Documentation
                  </button>
                  <button type="button" className="fs-fb-btn-secondary" onClick={() => onNavigate("/faq")}>
                    View Full FAQ
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {route === "/about" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">ABOUT FILESHARE</span>
              <h1>Private, fast file sharing for academic groups</h1>
              <p>
                FileShare is built for students and study groups who need a clean, focused
                workspace to organize lecture notes, assignments, presentations, and study guides
                without clutter.
              </p>
            </section>

            <section className="fs-public-cards-3">
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><Folder size={20} /></div>
                <h2>Group-Scoped Workspaces</h2>
                <p>
                  Create invite-only groups with role-based membership so course materials stay
                  organized with the right peers.
                </p>
              </article>
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><Shield size={20} /></div>
                <h2>Private Cloud Storage</h2>
                <p>
                  Files, thumbnails, and avatars are stored in private Cloudflare R2 storage and
                  served via authenticated requests and short-lived presigned URLs.
                </p>
              </article>
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><BookOpen size={20} /></div>
                <h2>AI Study Companion</h2>
                <p>
                  Generate structured summaries, key concepts, and document Q&amp;A powered by
                  Google Gemini inside supported document workspaces.
                </p>
              </article>
            </section>
          </div>
        )}

        {route === "/contact" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">CONTACT</span>
              <h1>Get in touch with FileShare</h1>
              <p>
                Use our Feedback &amp; Support portal to report technical issues, suggest product
                improvements, or ask questions about your workspace.
              </p>
            </section>

            <section className="fs-public-panel">
              <h2>Direct Support &amp; Bug Reports</h2>
              <p className="fs-public-body-text">
                Submitting via the Feedback &amp; Support form ensures your message receives a
                unique reference ID and is routed directly to the maintainer inbox with optional
                screenshot attachments.
              </p>
              <div className="fs-public-inline-links">
                <button
                  type="button"
                  className="fs-fb-btn-primary"
                  onClick={() => onNavigate("/feedback")}
                >
                  <span>Open Feedback &amp; Support Form</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </section>
          </div>
        )}

        {route === "/faq" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">FAQ</span>
              <h1>Frequently Asked Questions</h1>
              <p>Answers to common questions about FileShare groups, storage, AI study tools, and feedback.</p>
            </section>

            <section className="fs-public-panel">
              <div className="fs-public-faq-list">
                {FAQ_ITEMS.map((item) => (
                  <div key={item.q} className="fs-public-faq-item">
                    <h3>{item.q}</h3>
                    <p>{item.a}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {route === "/docs" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">DOCUMENTATION</span>
              <h1>Getting Started with FileShare</h1>
              <p>A quick guide to organizing groups, uploading documents, and using AI Study Notes.</p>
            </section>

            <section className="fs-public-cards-3">
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><Folder size={20} /></div>
                <h2>1. Create or Join a Group</h2>
                <p>
                  After signing in, create a new study group from the left sidebar or join an
                  existing group using its invite code.
                </p>
              </article>
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><FileText size={20} /></div>
                <h2>2. Upload &amp; Preview Files</h2>
                <p>
                  Upload PDFs, documents, slides, spreadsheets, images, or code files. Thumbnails
                  are cached locally in your browser for fast revisits.
                </p>
              </article>
              <article className="fs-public-card">
                <div className="fs-public-card-icon"><BookOpen size={20} /></div>
                <h2>3. Study with AI Notes</h2>
                <p>
                  Open the three-dot menu on any supported document and choose Analyze with AI to
                  generate summaries and ask document-grounded questions.
                </p>
              </article>
            </section>
          </div>
        )}

        {route === "/privacy-policy" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">PRIVACY POLICY</span>
              <h1>How FileShare handles your data</h1>
              <p>Accurate summary of the data FileShare stores and processes to operate the service.</p>
            </section>

            <section className="fs-public-panel fs-public-prose">
              <h2>1. Account &amp; Group Data</h2>
              <p>
                When you register, FileShare stores your name, email address, hashed password (or
                Google Sign-In identifier), and group memberships in MongoDB Atlas. Passwords are
                never stored in plaintext.
              </p>

              <h2>2. Uploaded Files, Thumbnails &amp; Avatars</h2>
              <p>
                Files, generated WebP thumbnails, profile avatars, and optional feedback screenshots
                are stored in private Cloudflare R2 object storage and accessed via authenticated
                endpoints or short-lived presigned URLs. Your browser may also cache thumbnails and
                your profile avatar locally in IndexedDB for faster loading.
              </p>

              <h2>3. AI Study Assistant</h2>
              <p>
                When you explicitly request AI analysis or chat on a document, relevant extracted
                document text is sent to the Google Gemini API to generate study notes and answers.
              </p>

              <h2>4. Feedback &amp; Support Submissions</h2>
              <p>
                Feedback submissions are stored in MongoDB and emailed to the maintainer inbox. If
                you attach a screenshot or include an email address, they are used solely to review
                and follow up on your report.
              </p>
            </section>
          </div>
        )}

        {route === "/terms" && (
          <div className="fs-public-container">
            <section className="fs-public-hero">
              <span className="fs-public-eyebrow">TERMS OF SERVICE</span>
              <h1>Terms of Use</h1>
              <p>Guidelines for using FileShare workspaces and public support tools.</p>
            </section>

            <section className="fs-public-panel fs-public-prose">
              <h2>1. Acceptable Use</h2>
              <p>
                You are responsible for the files you upload and share within your groups. Do not
                upload malicious executables, unlawful content, or materials you do not have
                permission to share.
              </p>

              <h2>2. Group Access &amp; Moderation</h2>
              <p>
                Group creators and administrators manage group membership and may remove files or
                members as needed to keep workspaces organized and safe.
              </p>

              <h2>3. Service Availability</h2>
              <p>
                FileShare is provided on an as-is basis. Features, AI daily token limits, and file
                size limits may be adjusted to maintain reliability for all users.
              </p>
            </section>
          </div>
        )}
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
