import React, { useState, useEffect, useRef } from "react";
import { Folder, User as UserIcon, Lock, Eye, EyeOff, Check, X as XIcon, ArrowLeft } from "lucide-react";
import { Icon } from "../components/Icons";
import { api, setAuthToken, setUserInfo, User } from "../services/api";

interface AuthPageProps {
  onAuthSuccess: (user: User) => void;
  initialRoute?: string;
}

type AuthView = "login" | "register" | "verify" | "forgot" | "reset";

export function AuthPage({ onAuthSuccess, initialRoute }: AuthPageProps) {
  // Determine initial view from URL path
  const getViewFromPath = (): AuthView => {
    const path = window.location.pathname.toLowerCase();
    if (path.includes("register") || path.includes("signup")) return "register";
    if (path.includes("verify")) return "verify";
    if (path.includes("forgot")) return "forgot";
    if (path.includes("reset")) return "reset";
    return "login";
  };

  const [view, setView] = useState<AuthView>(getViewFromPath);

  // Form Fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [newPassword, setNewPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  // UI State
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Resend Countdown
  const [resendCooldown, setResendCooldown] = useState(0);

  // OTP input refs
  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);

  // Navigate view with URL sync
  const switchView = (newView: AuthView) => {
    setView(newView);
    setError("");
    setSuccessMsg("");
    const pathMap: Record<AuthView, string> = {
      login: "/login",
      register: "/register",
      verify: "/verify",
      forgot: "/forgot-password",
      reset: "/reset-password",
    };
    window.history.pushState({}, "", pathMap[newView]);
  };

  // Sync with browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setView(getViewFromPath());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Resend timer countdown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Real cursor-following radial spotlight with smooth interpolation (lerp)
  const spotlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Respect accessibility: prefers-reduced-motion
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Check if device supports fine hover pointer (disables on mobile/tablets)
    const hasFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    if (!hasFinePointer || prefersReducedMotion) return;

    const spotlight = spotlightRef.current;
    if (!spotlight) return;

    let targetX = -500;
    let targetY = -500;
    let currentX = -500;
    let currentY = -500;
    let rafId: number | null = null;
    let isMoving = false;
    let hasEntered = false;

    const animate = () => {
      // Smooth following factor (0.12 provides soft atmospheric motion)
      const ease = 0.12;
      const dx = targetX - currentX;
      const dy = targetY - currentY;

      currentX += dx * ease;
      currentY += dy * ease;

      if (spotlight) {
        spotlight.style.setProperty("--spotlight-x", `${currentX.toFixed(1)}px`);
        spotlight.style.setProperty("--spotlight-y", `${currentY.toFixed(1)}px`);
      }

      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) {
        rafId = requestAnimationFrame(animate);
      } else {
        isMoving = false;
        rafId = null;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;

      if (!hasEntered) {
        hasEntered = true;
        currentX = targetX;
        currentY = targetY;
        spotlight.style.setProperty("--spotlight-x", `${currentX.toFixed(1)}px`);
        spotlight.style.setProperty("--spotlight-y", `${currentY.toFixed(1)}px`);
        spotlight.style.setProperty("--spotlight-opacity", "1");
      }

      if (!isMoving) {
        isMoving = true;
        rafId = requestAnimationFrame(animate);
      }
    };

    const handleMouseLeave = () => {
      hasEntered = false;
      if (spotlight) {
        spotlight.style.setProperty("--spotlight-opacity", "0");
      }
    };

    const handleMouseEnter = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      currentX = targetX;
      currentY = targetY;
      if (spotlight) {
        spotlight.style.setProperty("--spotlight-x", `${currentX.toFixed(1)}px`);
        spotlight.style.setProperty("--spotlight-y", `${currentY.toFixed(1)}px`);
        spotlight.style.setProperty("--spotlight-opacity", "1");
      }
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("mouseleave", handleMouseLeave);
    document.addEventListener("mouseenter", handleMouseEnter);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
      document.removeEventListener("mouseenter", handleMouseEnter);
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
    };
  }, []);

  // Password strength check
  const getPasswordStrength = (pwd: string) => {
    if (!pwd) return { score: 0, label: "Empty", color: "#64748B" };
    let score = 0;
    if (pwd.length >= 8) score++;
    if (pwd.length >= 12) score++;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^a-zA-Z0-9]/.test(pwd)) score++;

    if (score <= 2) return { score: 1, label: "Weak", color: "#EF4444" };
    if (score <= 4) return { score: 2, label: "Medium", color: "#F59E0B" };
    return { score: 3, label: "Strong", color: "#10B981" };
  };

  const strength = getPasswordStrength(view === "register" ? password : newPassword);

  // Handle OTP digit changes
  const handleOtpChange = (index: number, val: string) => {
    const cleanVal = val.replace(/[^0-9]/g, "").slice(-1);
    const updated = [...otp];
    updated[index] = cleanVal;
    setOtp(updated);

    if (cleanVal && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/[^0-9]/g, "").slice(0, 6);
    if (!pasted) return;
    const updated = [...otp];
    for (let i = 0; i < pasted.length; i++) {
      updated[i] = pasted[i];
    }
    setOtp(updated);
    const nextIdx = Math.min(5, pasted.length);
    otpInputsRef.current[nextIdx]?.focus();
  };

  // 1. SIGN IN SUBMIT
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.login({ email: email.trim(), password });
      if (res.requiresVerification) {
        setResendCooldown(60);
        setSuccessMsg(res.message || "Please verify your email address to sign in.");
        switchView("verify");
        return;
      }

      setAuthToken(res.token);
      setUserInfo(res.user);
      onAuthSuccess(res.user);
    } catch (err: any) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  // 2. CREATE ACCOUNT SUBMIT
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!name.trim() || name.trim().length < 2) {
      setError("Please enter your full name (minimum 2 characters).");
      return;
    }

    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Password must contain at least one uppercase letter, one lowercase letter, and one number.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.register({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      setResendCooldown(60);
      setSuccessMsg(`Verification code sent to ${email.trim()}`);
      switchView("verify");
    } catch (err: any) {
      setError(err.message || "Registration failed. Please check your inputs.");
    } finally {
      setLoading(false);
    }
  };

  // 3. VERIFY REGISTRATION OTP SUBMIT
  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const fullOtp = otp.join("");
    if (fullOtp.length !== 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.verifyRegistration({
        email: email.trim(),
        otp: fullOtp,
      });

      setAuthToken(res.token);
      setUserInfo(res.user);
      setSuccessMsg("Email verified successfully! Redirecting...");
      setTimeout(() => {
        onAuthSuccess(res.user);
      }, 600);
    } catch (err: any) {
      setError(err.message || "Invalid or expired code. Please request a new code.");
    } finally {
      setLoading(false);
    }
  };

  // 4. RESEND OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || !email.trim()) return;
    setError("");
    setSuccessMsg("");

    try {
      const res = await api.resendOtp({
        email: email.trim(),
        purpose: view === "reset" ? "password_reset" : "registration",
      });
      setResendCooldown(60);
      setSuccessMsg(`A new code was sent to ${email.trim()}`);
    } catch (err: any) {
      setError(err.message || "Failed to resend code.");
    }
  };

  // 5. FORGOT PASSWORD SUBMIT
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);

    try {
      await api.forgotPassword({ email: email.trim() });
      setResendCooldown(60);
      setSuccessMsg("If your email is registered, a password reset code was sent.");
      switchView("reset");
    } catch (err: any) {
      setError(err.message || "Failed to process request.");
    } finally {
      setLoading(false);
    }
  };

  // 6. RESET PASSWORD SUBMIT
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const fullOtp = otp.join("");
    if (fullOtp.length !== 6) {
      setError("Please enter the 6-digit reset code.");
      return;
    }

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }

    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError("New password must contain an uppercase letter, lowercase letter, and number.");
      return;
    }

    setLoading(true);

    try {
      await api.resetPassword({
        email: email.trim(),
        otp: fullOtp,
        newPassword,
      });

      setSuccessMsg("Password reset successfully! Please sign in with your new password.");
      setPassword("");
      setTimeout(() => {
        switchView("login");
      }, 1500);
    } catch (err: any) {
      setError(err.message || "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-portal-wrapper">
      {/* Subtle atmospheric orange lighting and cursor spotlight */}
      <div className="auth-ambient-bg" aria-hidden="true">
        {/* Soft corner radial glow */}
        <div className="auth-corner-glow glow-top-left" />
        <div className="auth-corner-glow glow-bottom-right" />

        {/* Subtle curved decorative lines */}
        <svg
          className="auth-deco-lines deco-top-left"
          viewBox="0 0 380 380"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M-20,180 Q100,100 180,-20"
            stroke="rgba(255, 122, 26, 0.08)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            d="M-40,260 Q140,150 260,-40"
            stroke="rgba(255, 122, 26, 0.05)"
            strokeWidth="1"
          />
          <path
            d="M-10,340 Q200,200 340,-10"
            stroke="rgba(233, 106, 16, 0.04)"
            strokeWidth="1"
          />
        </svg>

        <svg
          className="auth-deco-lines deco-bottom-right"
          viewBox="0 0 380 380"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M400,200 Q280,280 200,400"
            stroke="rgba(255, 122, 26, 0.08)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            d="M420,120 Q240,230 120,420"
            stroke="rgba(255, 122, 26, 0.05)"
            strokeWidth="1"
          />
          <path
            d="M390,40 Q180,180 40,390"
            stroke="rgba(233, 106, 16, 0.04)"
            strokeWidth="1"
          />
        </svg>

        {/* Real cursor-following radial spotlight */}
        <div className="auth-spotlight" ref={spotlightRef} />
      </div>
      {/* Two-panel Authentication Container */}
      <div className="auth-two-panel-container">
        {/* Left Panel — Branding and Visual Artwork */}
        <div className="auth-panel-left">
          <div className="auth-left-card">
            {/* Background abstract waves artwork */}
            <div className="auth-left-art" aria-hidden="true">
              <svg
                className="auth-wave-svg"
                viewBox="0 0 540 680"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                preserveAspectRatio="none"
              >
                <defs>
                  <filter id="wave-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="soft-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="9" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>

                  <radialGradient id="ambient-underglow" cx="45%" cy="40%" r="48%">
                    <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.16" />
                    <stop offset="50%" stopColor="#E96A10" stopOpacity="0.05" />
                    <stop offset="100%" stopColor="#0D0D0D" stopOpacity="0" />
                  </radialGradient>

                  <radialGradient id="subtle-leftglow" cx="15%" cy="58%" r="42%">
                    <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.12" />
                    <stop offset="60%" stopColor="#FF7A1A" stopOpacity="0.02" />
                    <stop offset="100%" stopColor="#0D0D0D" stopOpacity="0" />
                  </radialGradient>

                  <linearGradient id="ribbon-grad-1" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.12" />
                    <stop offset="50%" stopColor="#E96A10" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#0D0D0D" stopOpacity="0.01" />
                  </linearGradient>

                  <linearGradient id="ribbon-grad-2" x1="0%" y1="0%" x2="100%" y2="80%">
                    <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.16" />
                    <stop offset="45%" stopColor="#C86218" stopOpacity="0.08" />
                    <stop offset="100%" stopColor="#0D0D0D" stopOpacity="0" />
                  </linearGradient>

                  <linearGradient id="line-grad-1" x1="0%" y1="40%" x2="100%" y2="20%">
                    <stop offset="0%" stopColor="#E96A10" stopOpacity="0.3" />
                    <stop offset="35%" stopColor="#FF7A1A" stopOpacity="0.9" />
                    <stop offset="70%" stopColor="#FFA654" stopOpacity="1" />
                    <stop offset="100%" stopColor="#FF7A1A" stopOpacity="0.4" />
                  </linearGradient>

                  <linearGradient id="line-grad-2" x1="0%" y1="60%" x2="100%" y2="35%">
                    <stop offset="0%" stopColor="#E96A10" stopOpacity="0.25" />
                    <stop offset="40%" stopColor="#FF7A1A" stopOpacity="0.95" />
                    <stop offset="75%" stopColor="#FFA654" stopOpacity="0.85" />
                    <stop offset="100%" stopColor="#E96A10" stopOpacity="0.3" />
                  </linearGradient>

                  <linearGradient id="line-grad-3" x1="0%" y1="75%" x2="100%" y2="55%">
                    <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.15" />
                    <stop offset="45%" stopColor="#FF7A1A" stopOpacity="0.5" />
                    <stop offset="100%" stopColor="#E96A10" stopOpacity="0.1" />
                  </linearGradient>
                </defs>

                {/* Atmospheric lighting under waves */}
                <rect width="100%" height="100%" fill="url(#ambient-underglow)" />
                <rect width="100%" height="100%" fill="url(#subtle-leftglow)" />

                {/* Wave Ribbon 1 (Upper ribbon surface) */}
                <path
                  d="M -20 280 C 130 330, 360 210, 560 110 L 560 260 C 360 320, 140 410, -20 370 Z"
                  fill="url(#ribbon-grad-1)"
                />
                <path
                  d="M -20 280 C 130 330, 360 210, 560 110"
                  stroke="url(#line-grad-1)"
                  strokeWidth="1.8"
                  filter="url(#wave-glow)"
                />

                {/* Wave Ribbon 2 (Main central curved ribbon) */}
                <path
                  d="M -20 390 C 140 450, 360 360, 560 260 L 560 410 C 360 490, 140 560, -20 500 Z"
                  fill="url(#ribbon-grad-2)"
                />
                <path
                  d="M -20 390 C 140 450, 360 360, 560 260"
                  stroke="url(#line-grad-2)"
                  strokeWidth="2.2"
                  filter="url(#wave-glow)"
                />

                {/* Wave Ribbon 3 (Lower supporting curve) */}
                <path
                  d="M -20 520 C 160 580, 370 510, 560 420"
                  stroke="url(#line-grad-3)"
                  strokeWidth="1.2"
                  filter="url(#soft-glow)"
                />

                {/* Faint accent trail */}
                <path
                  d="M -20 210 C 160 240, 380 140, 560 60"
                  stroke="rgba(255, 122, 26, 0.25)"
                  strokeWidth="0.75"
                  strokeDasharray="4 4"
                />
              </svg>
            </div>

            {/* Top brand header */}
            <div className="auth-left-brand">
              <span className="auth-brand-pill">COLLEGE FILES</span>
              <span className="auth-brand-line" />
            </div>

            {/* Bottom Headline & Text */}
            <div className="auth-left-content">
              <h1 className="auth-left-headline">
                <span>Share.</span>
                <span>Collaborate.</span>
                <span className="accent-orange">Grow.</span>
              </h1>
              <p className="auth-left-subtext">
                A secure space for your study materials, projects, and college resources.
              </p>
            </div>
          </div>
        </div>

        {/* Right Panel — Authentication Form */}
        <div className="auth-panel-right">
          <div className="auth-right-content">
            {/* Brand Header */}
            <div className="auth-form-brand">
              <Folder size={20} className="auth-form-brand-icon" strokeWidth={2.2} />
              <span className="auth-form-brand-name">FileShare</span>
            </div>

            {/* View Headings */}
            {view === "login" && (
              <div className="auth-form-heading">
                <h2>
                  Welcome <span className="accent-orange">Back</span>
                </h2>
                <p>Enter your email and password to access your account.</p>
              </div>
            )}
            {view === "register" && (
              <div className="auth-form-heading">
                <h2>
                  Create <span className="accent-orange">Account</span>
                </h2>
                <p>Enter your details to create your college files account.</p>
              </div>
            )}
            {view === "verify" && (
              <div className="auth-form-heading">
                <h2>
                  Verify <span className="accent-orange">Email</span>
                </h2>
                <p>
                  Enter the 6-digit confirmation code sent to <strong>{email}</strong>
                </p>
              </div>
            )}
            {view === "forgot" && (
              <div className="auth-form-heading">
                <h2>
                  Reset <span className="accent-orange">Password</span>
                </h2>
                <p>Enter your account email to receive a password reset code.</p>
              </div>
            )}
            {view === "reset" && (
              <div className="auth-form-heading">
                <h2>
                  Set New <span className="accent-orange">Password</span>
                </h2>
                <p>
                  Enter the 6-digit code sent to <strong>{email}</strong>
                </p>
              </div>
            )}

            {/* Feedback Banners */}
            {error && (
              <div className="auth-feedback-banner error">
                <XIcon size={15} />
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="auth-feedback-banner success">
                <Check size={15} />
                <span>{successMsg}</span>
              </div>
            )}

            {/* VIEW 1: SIGN IN FORM */}
            {view === "login" && (
              <form onSubmit={handleLoginSubmit} className="auth-portal-form">
                <div className="form-group">
                  <label>Email</label>
                  <div className="input-with-icon">
                    <UserIcon size={16} className="field-icon" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      autoComplete="email"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="auth-forgot-row">
                  <button
                    type="button"
                    className="link-forgot-password"
                    onClick={() => switchView("forgot")}
                  >
                    Forgot Password?
                  </button>
                </div>

                <div className="auth-remember-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember me</span>
                  </label>
                </div>

                <button type="submit" className="btn-auth-submit" disabled={loading}>
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Signing in...</span>
                    </div>
                  ) : (
                    <span>Sign In</span>
                  )}
                </button>

                <div className="auth-footer-prompt">
                  <span>Don't have an account?</span>
                  <button
                    type="button"
                    className="link-switch-action"
                    onClick={() => switchView("register")}
                  >
                    Sign Up
                  </button>
                </div>
              </form>
            )}

            {/* VIEW 2: CREATE ACCOUNT FORM */}
            {view === "register" && (
              <form onSubmit={handleRegisterSubmit} className="auth-portal-form">
                <div className="form-group">
                  <label>Full Name</label>
                  <div className="input-with-icon">
                    <UserIcon size={16} className="field-icon" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Email</label>
                  <div className="input-with-icon">
                    <UserIcon size={16} className="field-icon" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  {/* Password Strength Indicator */}
                  {password && (
                    <div className="password-strength-container">
                      <div className="strength-bars">
                        <span
                          className={`bar ${strength.score >= 1 ? "filled" : ""}`}
                          style={{ backgroundColor: strength.score >= 1 ? strength.color : undefined }}
                        />
                        <span
                          className={`bar ${strength.score >= 2 ? "filled" : ""}`}
                          style={{ backgroundColor: strength.score >= 2 ? strength.color : undefined }}
                        />
                        <span
                          className={`bar ${strength.score >= 3 ? "filled" : ""}`}
                          style={{ backgroundColor: strength.score >= 3 ? strength.color : undefined }}
                        />
                      </div>
                      <span className="strength-label" style={{ color: strength.color }}>
                        {strength.label} password
                      </span>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Confirm Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button type="submit" className="btn-auth-submit" disabled={loading}>
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Creating account...</span>
                    </div>
                  ) : (
                    <span>Create Account</span>
                  )}
                </button>

                <div className="auth-footer-prompt">
                  <span>Already have an account?</span>
                  <button
                    type="button"
                    className="link-switch-action"
                    onClick={() => switchView("login")}
                  >
                    Sign In
                  </button>
                </div>
              </form>
            )}

            {/* VIEW 3: EMAIL OTP VERIFICATION */}
            {view === "verify" && (
              <form onSubmit={handleVerifySubmit} className="auth-portal-form">
                <div className="otp-inputs-grid" onPaste={handleOtpPaste}>
                  {otp.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        otpInputsRef.current[i] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      className="otp-digit-box"
                      autoFocus={i === 0}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  className="btn-auth-submit"
                  disabled={loading || otp.join("").length !== 6}
                >
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Verifying code...</span>
                    </div>
                  ) : (
                    <span>Verify & Sign In</span>
                  )}
                </button>

                <div className="resend-otp-row">
                  {resendCooldown > 0 ? (
                    <span className="resend-countdown-text">
                      Resend code in <strong>{resendCooldown}s</strong>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn-resend-otp"
                      onClick={handleResendOtp}
                    >
                      Resend Verification Code
                    </button>
                  )}
                </div>

                <div className="auth-footer-prompt">
                  <button
                    type="button"
                    className="link-back-action"
                    onClick={() => switchView("register")}
                  >
                    ← Change Email or Register Again
                  </button>
                </div>
              </form>
            )}

            {/* VIEW 4: FORGOT PASSWORD */}
            {view === "forgot" && (
              <form onSubmit={handleForgotSubmit} className="auth-portal-form">
                <div className="form-group">
                  <label>Email</label>
                  <div className="input-with-icon">
                    <UserIcon size={16} className="field-icon" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      autoFocus
                    />
                  </div>
                </div>

                <button type="submit" className="btn-auth-submit" disabled={loading}>
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Sending reset code...</span>
                    </div>
                  ) : (
                    <span>Send Reset Code</span>
                  )}
                </button>

                <div className="auth-footer-prompt">
                  <button
                    type="button"
                    className="link-back-action"
                    onClick={() => switchView("login")}
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {/* VIEW 5: RESET PASSWORD */}
            {view === "reset" && (
              <form onSubmit={handleResetSubmit} className="auth-portal-form">
                <div className="otp-inputs-grid" onPaste={handleOtpPaste}>
                  {otp.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        otpInputsRef.current[i] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      className="otp-digit-box"
                    />
                  ))}
                </div>

                <div className="form-group" style={{ marginTop: 14 }}>
                  <label>New Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-auth-submit"
                  disabled={loading || otp.join("").length !== 6 || !newPassword}
                >
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Updating password...</span>
                    </div>
                  ) : (
                    <span>Reset Password & Sign In</span>
                  )}
                </button>

                <div className="auth-footer-prompt">
                  <button
                    type="button"
                    className="link-back-action"
                    onClick={() => switchView("login")}
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
