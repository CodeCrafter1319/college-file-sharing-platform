import React, { useState, useEffect, useRef } from "react";
import { User as UserIcon, Lock, Eye, EyeOff, Check, X as XIcon, ArrowLeft, Mail } from "lucide-react";
import { Icon } from "../components/Icons";
import { GoogleAuthButton } from "../components/GoogleAuthButton";
import { useToast } from "../components/Toast/ToastContext";
import { api, setAuthToken, setUserInfo, User } from "../services/api";

interface AuthPageProps {
  onAuthSuccess: (user: User) => void;
  initialRoute?: string;
  onNavigate?: (path: string) => void;
}

type AuthView = "login" | "register" | "google-password" | "verify" | "forgot" | "reset";

export function AuthPage({ onAuthSuccess, initialRoute, onNavigate }: AuthPageProps) {
  const { showToast } = useToast();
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
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [newPassword, setNewPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  // UI State
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pendingGoogleToken, setPendingGoogleToken] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const handleGoogleLogin = async (idToken: string) => {
    setError("");
    setSuccessMsg("");
    setGoogleLoading(true);
    try {
      const res = await api.googleLogin(idToken);
      if (res.requiresPasswordSetup && res.email) {
        setPendingGoogleToken(idToken);
        setEmail(res.email);
        setPassword("");
        setConfirmPassword("");
        setSuccessMsg("Google account verified! Set a password to store your account and continue.");
        switchView("google-password");
        return;
      }
      if (res.requiresVerification && res.email) {
        setEmail(res.email);
        setResendCooldown(60);
        setSuccessMsg(res.message || "Please verify your email address to sign in.");
        switchView("verify");
        return;
      }
      setAuthToken(res.token);
      setUserInfo(res.user);
      showToast({
        type: "success",
        title: "Signed in",
        message: `Welcome back, ${res.user.name}!`,
      });
      onAuthSuccess(res.user);
    } catch (err: any) {
      const msg = err.message || "Google sign-in failed. Please try again.";
      showToast({ type: "error", title: "Google sign-in failed", message: msg });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleSignup = async (idToken: string) => {
    setError("");
    setSuccessMsg("");
    setGoogleLoading(true);
    try {
      const res = await api.googleSignup(idToken);
      if (res.requiresPasswordSetup && res.email) {
        setPendingGoogleToken(idToken);
        setEmail(res.email);
        setPassword("");
        setConfirmPassword("");
        setSuccessMsg("Google account verified! Set a password to store your account and continue.");
        switchView("google-password");
        return;
      }
      setEmail(res.email);
      setResendCooldown(60);
      setSuccessMsg(res.message || "Verification code sent to your email!");
      switchView("verify");
    } catch (err: any) {
      setError(err.message || "Google sign-up failed. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGooglePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!pendingGoogleToken) {
      setError("Your Google session expired. Please click Sign in with Google again.");
      switchView("login");
      return;
    }

    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Password must be at least 8 characters and include uppercase, lowercase, and a number.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await api.completeGoogleSignup(pendingGoogleToken, password);
      setPendingGoogleToken("");
      setEmail(res.email);
      setResendCooldown(60);
      showToast({
        type: "info",
        title: "Verification code sent",
        message: `Check ${res.email} for the 6-digit OTP.`,
      });
      switchView("verify");
    } catch (err: any) {
      const msg = err.message || "Failed to save password. Please try again.";
      showToast({ type: "error", title: "Sign up failed", message: msg });
    } finally {
      setLoading(false);
    }
  };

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
      "google-password": "/register",
      verify: "/verify",
      forgot: "/forgot-password",
      reset: "/reset-password",
    };
    window.history.pushState({}, "", pathMap[newView]);
  };

  // Navigate back to Home (/)
  const handleBackToHome = () => {
    if (onNavigate) {
      onNavigate("/");
    } else {
      window.location.href = "/";
    }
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
      showToast({
        type: "success",
        title: "Signed in",
        message: `Welcome back, ${res.user.name}!`,
      });
      onAuthSuccess(res.user);
    } catch (err: any) {
      const msg = err.message || "Invalid email or password.";
      showToast({ type: "error", title: "Sign in failed", message: msg });
    } finally {
      setLoading(false);
    }
  };

  // 2. CREATE ACCOUNT SUBMIT
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();

    if (!trimmedFirst) {
      setError("Please enter your first name.");
      return;
    }

    if (!trimmedLast) {
      setError("Please enter your last name.");
      return;
    }

    const fullName = `${trimmedFirst} ${trimmedLast}`;
    if (fullName.length < 2) {
      setError("Please enter your full name (minimum 2 characters).");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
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

    if (!agreedToTerms) {
      setError("You must agree to the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.register({
        name: fullName,
        email: trimmedEmail,
        password,
      });

      setResendCooldown(60);
      setSuccessMsg(res.message || `Verification code sent to ${trimmedEmail}`);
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
      showToast({
        type: "success",
        title: "Account verified",
        message: "Welcome to FileShare!",
      });
      setTimeout(() => {
        onAuthSuccess(res.user);
      }, 450);
    } catch (err: any) {
      const msg = err.message || "Invalid or expired code. Please request a new code.";
      const isExpired = msg.toLowerCase().includes("expired");
      showToast({
        type: isExpired ? "warning" : "error",
        title: isExpired ? "OTP expired" : "Verification failed",
        message: msg,
        action: resendCooldown === 0 ? { label: "Resend OTP", onClick: () => handleResendOtp() } : undefined,
      });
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
      showToast({
        type: "info",
        title: "Verification code sent",
        message: `A new 6-digit code was sent to ${email.trim()}.`,
      });
    } catch (err: any) {
      const msg = err.message || "Failed to resend code.";
      showToast({ type: "error", title: "Could not resend OTP", message: msg });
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
          viewBox="0 0 420 420"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <filter id="corner-glow-tl" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="8" result="blur1" />
              <feGaussianBlur stdDeviation="3" result="blur2" />
              <feMerge>
                <feMergeNode in="blur1" />
                <feMergeNode in="blur2" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="corner-grad-tl" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFA654" stopOpacity="0.85" />
              <stop offset="45%" stopColor="#FF7A1A" stopOpacity="0.75" />
              <stop offset="80%" stopColor="#E96A10" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#FF7A1A" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Inner glowing circular arc */}
          <path
            d="M -30 220 A 250 250 0 0 0 220 -30"
            stroke="url(#corner-grad-tl)"
            strokeWidth="2.5"
            filter="url(#corner-glow-tl)"
          />
          <path
            d="M -30 220 A 250 250 0 0 0 220 -30"
            stroke="#FFE4C4"
            strokeWidth="0.85"
            strokeOpacity="0.8"
          />
          {/* Outer glowing circular arc */}
          <path
            d="M -40 330 A 370 370 0 0 0 330 -40"
            stroke="url(#corner-grad-tl)"
            strokeWidth="2"
            filter="url(#corner-glow-tl)"
          />
          <path
            d="M -40 330 A 370 370 0 0 0 330 -40"
            stroke="#FFE4C4"
            strokeWidth="0.7"
            strokeOpacity="0.65"
          />
        </svg>

        <svg
          className="auth-deco-lines deco-bottom-right"
          viewBox="0 0 420 420"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <filter id="corner-glow-br" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="8" result="blur1" />
              <feGaussianBlur stdDeviation="3" result="blur2" />
              <feMerge>
                <feMergeNode in="blur1" />
                <feMergeNode in="blur2" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="corner-grad-br" x1="100%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#FFA654" stopOpacity="0.85" />
              <stop offset="45%" stopColor="#FF7A1A" stopOpacity="0.75" />
              <stop offset="80%" stopColor="#E96A10" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#FF7A1A" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Inner glowing circular arc */}
          <path
            d="M 200 450 A 250 250 0 0 0 450 200"
            stroke="url(#corner-grad-br)"
            strokeWidth="2.5"
            filter="url(#corner-glow-br)"
          />
          <path
            d="M 200 450 A 250 250 0 0 0 450 200"
            stroke="#FFE4C4"
            strokeWidth="0.85"
            strokeOpacity="0.8"
          />
          {/* Outer glowing circular arc */}
          <path
            d="M 90 460 A 370 370 0 0 0 460 90"
            stroke="url(#corner-grad-br)"
            strokeWidth="2"
            filter="url(#corner-glow-br)"
          />
          <path
            d="M 90 460 A 370 370 0 0 0 460 90"
            stroke="#FFE4C4"
            strokeWidth="0.7"
            strokeOpacity="0.65"
          />
        </svg>

        {/* Real cursor-following radial spotlight */}
        <div className="auth-spotlight" ref={spotlightRef} />
      </div>
      {/* Two-panel Authentication Container */}
      <div className="auth-two-panel-container">
        {/* Continuous wave artwork extending from left across into right background */}
        <div className="auth-wave-canvas" aria-hidden="true">
          <svg
            className="auth-wave-svg"
            viewBox="0 0 800 680"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            preserveAspectRatio="none"
          >
            <defs>
              {/* Controlled curve-specific Gaussian blur filters */}
              <filter id="curve-blur-wide" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="8" />
              </filter>
              <filter id="curve-blur-mid" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="3.5" />
              </filter>
              <filter id="curve-blur-tight" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="1.5" />
              </filter>

              {/* Luminous Warm Orange Stroke Gradients (pure vibrant orange: #FF7A1A to #FF8A24) */}
              <linearGradient id="line-grad-top" x1="0%" y1="40%" x2="100%" y2="15%">
                <stop offset="0%" stopColor="#E96A10" stopOpacity="0.65" />
                <stop offset="22%" stopColor="#FF7A1A" stopOpacity="1" />
                <stop offset="50%" stopColor="#FF8A24" stopOpacity="1" />
                <stop offset="72%" stopColor="#FF7A1A" stopOpacity="0.95" />
                <stop offset="88%" stopColor="#D95B0B" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#FF7A1A" stopOpacity="0" />
              </linearGradient>

              <linearGradient id="line-grad-main" x1="0%" y1="60%" x2="100%" y2="35%">
                <stop offset="0%" stopColor="#E96A10" stopOpacity="0.75" />
                <stop offset="25%" stopColor="#FF7A1A" stopOpacity="1" />
                <stop offset="52%" stopColor="#FF8A24" stopOpacity="1" />
                <stop offset="75%" stopColor="#FF7A1A" stopOpacity="0.95" />
                <stop offset="90%" stopColor="#D95B0B" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#FF7A1A" stopOpacity="0" />
              </linearGradient>

              <linearGradient id="line-grad-mid-trail" x1="0%" y1="50%" x2="100%" y2="25%">
                <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.3" />
                <stop offset="35%" stopColor="#FF8A24" stopOpacity="0.85" />
                <stop offset="70%" stopColor="#E96A10" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#E96A10" stopOpacity="0" />
              </linearGradient>

              <linearGradient id="line-grad-sub" x1="0%" y1="70%" x2="100%" y2="50%">
                <stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.35" />
                <stop offset="35%" stopColor="#FF8526" stopOpacity="0.8" />
                <stop offset="75%" stopColor="#E96A10" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#E96A10" stopOpacity="0" />
              </linearGradient>

              {/* Translucent Amber Ribbon Fills (bounded strictly within ribbon paths) */}
              <linearGradient id="ribbon-grad-top" x1="0%" y1="30%" x2="100%" y2="10%">
                <stop offset="0%" stopColor="#D95B0B" stopOpacity="0.22" />
                <stop offset="32%" stopColor="#A84408" stopOpacity="0.30" />
                <stop offset="65%" stopColor="#541F03" stopOpacity="0.14" />
                <stop offset="85%" stopColor="#220B01" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#0B0B0C" stopOpacity="0" />
              </linearGradient>

              <linearGradient id="ribbon-grad-main" x1="0%" y1="50%" x2="100%" y2="35%">
                <stop offset="0%" stopColor="#E05E09" stopOpacity="0.26" />
                <stop offset="28%" stopColor="#B84A0A" stopOpacity="0.34" />
                <stop offset="62%" stopColor="#5E2203" stopOpacity="0.16" />
                <stop offset="85%" stopColor="#220B01" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#0B0B0C" stopOpacity="0" />
              </linearGradient>

              {/* Seamless right-side fade */}
              <linearGradient id="wave-edge-dissolve" x1="58%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0B0B0C" stopOpacity="0" />
                <stop offset="60%" stopColor="#0B0B0C" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#0B0B0C" stopOpacity="1" />
              </linearGradient>
            </defs>

            {/* Ribbon 1: Upper Translucent Warm Amber Area */}
            <path
              d="M -20 270 C 160 290, 420 180, 620 110 S 780 70, 820 60 L 820 160 C 720 180, 520 260, 280 340 S 60 360, -20 335 Z"
              fill="url(#ribbon-grad-top)"
            />

            {/* Curve 1 (Upper Wave): Layered Concentrated Orange Glow directly on the curve */}
            {/* Outer halo */}
            <path
              d="M -20 270 C 160 290, 420 180, 620 110 S 780 70, 820 60"
              stroke="#FF7A1A"
              strokeWidth="16"
              strokeOpacity="0.35"
              filter="url(#curve-blur-wide)"
            />
            {/* Mid halo */}
            <path
              d="M -20 270 C 160 290, 420 180, 620 110 S 780 70, 820 60"
              stroke="#FF8A24"
              strokeWidth="8"
              strokeOpacity="0.60"
              filter="url(#curve-blur-mid)"
            />
            {/* Inner burning glow */}
            <path
              d="M -20 270 C 160 290, 420 180, 620 110 S 780 70, 820 60"
              stroke="#FFA040"
              strokeWidth="4"
              strokeOpacity="0.85"
              filter="url(#curve-blur-tight)"
            />
            {/* Luminous sharp core curve */}
            <path
              d="M -20 270 C 160 290, 420 180, 620 110 S 780 70, 820 60"
              stroke="url(#line-grad-top)"
              strokeWidth="2.2"
            />

            {/* Secondary Thin Glowing Trail between ribbons */}
            <path
              d="M -20 325 C 170 345, 430 240, 640 165 S 780 120, 820 110"
              stroke="#FF7A1A"
              strokeWidth="6"
              strokeOpacity="0.35"
              filter="url(#curve-blur-mid)"
            />
            <path
              d="M -20 325 C 170 345, 430 240, 640 165 S 780 120, 820 110"
              stroke="url(#line-grad-mid-trail)"
              strokeWidth="1.6"
            />

            {/* Ribbon 2: Main Central Translucent Warm Amber Area */}
            <path
              d="M -20 395 C 170 435, 420 335, 640 260 S 780 205, 820 190 L 820 290 C 740 320, 520 420, 320 490 S 60 510, -20 480 Z"
              fill="url(#ribbon-grad-main)"
            />

            {/* Curve 2 (Main Central Wave): Layered Concentrated Orange Glow directly on the curve */}
            {/* Outer halo */}
            <path
              d="M -20 395 C 170 435, 420 335, 640 260 S 780 205, 820 190"
              stroke="#FF7A1A"
              strokeWidth="20"
              strokeOpacity="0.40"
              filter="url(#curve-blur-wide)"
            />
            {/* Mid halo */}
            <path
              d="M -20 395 C 170 435, 420 335, 640 260 S 780 205, 820 190"
              stroke="#FF8A24"
              strokeWidth="10"
              strokeOpacity="0.70"
              filter="url(#curve-blur-mid)"
            />
            {/* Inner burning glow */}
            <path
              d="M -20 395 C 170 435, 420 335, 640 260 S 780 205, 820 190"
              stroke="#FFA040"
              strokeWidth="4.5"
              strokeOpacity="0.90"
              filter="url(#curve-blur-tight)"
            />
            {/* Luminous sharp core curve */}
            <path
              d="M -20 395 C 170 435, 420 335, 640 260 S 780 205, 820 190"
              stroke="url(#line-grad-main)"
              strokeWidth="2.6"
            />

            {/* Curve 3: Lower Supporting Luminous Curve */}
            <path
              d="M -20 510 C 180 565, 440 485, 650 395 S 780 330, 820 305"
              stroke="#FF7A1A"
              strokeWidth="10"
              strokeOpacity="0.30"
              filter="url(#curve-blur-mid)"
            />
            <path
              d="M -20 510 C 180 565, 440 485, 650 395 S 780 330, 820 305"
              stroke="url(#line-grad-sub)"
              strokeWidth="2.0"
            />

            {/* Natural rightward fade */}
            <rect width="100%" height="100%" fill="url(#wave-edge-dissolve)" />
          </svg></div>

        {/* Left Panel — Branding and Visual Text */}
        <div className="auth-panel-left">
          <div className="auth-left-card">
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
          {/* Back to Home Link in upper-right */}
          <button
            type="button"
            className="auth-back-home-btn"
            onClick={handleBackToHome}
            title="Back to Home"
          >
            <ArrowLeft size={14} className="back-home-icon" />
            <span>Back to Home</span>
          </button>

          <div className={`auth-right-content ${view === "register" ? "auth-register-content" : ""}`}>
            {/* Mobile College Files Brand Header */}
            <div className="auth-mobile-brand">
              <span className="auth-brand-pill">COLLEGE FILES</span>
              <span className="auth-brand-line" />
            </div>

            {/* View Headings */}
            {view === "login" && (
              <div className="auth-form-heading">
                <h2>Welcome Back</h2>
              </div>
            )}
            {view === "register" && (
              <div className="auth-form-heading">
                <h2>Create Account</h2>
              </div>
            )}
            {view === "google-password" && (
              <div className="auth-form-heading">
                <h2>Set Account Password</h2>
                <p>
                  Create a password for <strong>{email}</strong> before verifying via OTP.
                </p>
              </div>
            )}
            {view === "verify" && (
              <div className="auth-form-heading">
                <h2>Verify Email</h2>
                <p>
                  Enter the 6-digit confirmation code sent to <strong>{email}</strong>
                </p>
              </div>
            )}
            {view === "forgot" && (
              <div className="auth-form-heading">
                <h2>Reset Password</h2>
                <p>Enter your account email to receive a password reset code.</p>
              </div>
            )}
            {view === "reset" && (
              <div className="auth-form-heading">
                <h2>Set New Password</h2>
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
                    <Mail size={16} className="field-icon" />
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

                <button type="submit" className="btn-auth-submit" disabled={loading || googleLoading}>
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Signing in...</span>
                    </div>
                  ) : (
                    <span>Sign In</span>
                  )}
                </button>

                <div className="auth-oauth-divider">
                  <span>OR</span>
                </div>

                <GoogleAuthButton
                  mode="signin"
                  disabled={loading}
                  loading={googleLoading}
                  onCredential={handleGoogleLogin}
                  onError={(msg) => setError(msg)}
                />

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
                {/* First Row: First Name and Last Name side-by-side */}
                <div className="form-row-2col">
                  <div className="form-group">
                    <label>First Name</label>
                    <div className="input-with-icon">
                      <UserIcon size={16} className="field-icon" />
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Enter first name"
                        autoComplete="given-name"
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Last Name</label>
                    <div className="input-with-icon">
                      <UserIcon size={16} className="field-icon" />
                      <input
                        type="text"
                        required
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Enter last name"
                        autoComplete="family-name"
                      />
                    </div>
                  </div>
                </div>

                {/* Second Row: Email */}
                <div className="form-group">
                  <label>Email</label>
                  <div className="input-with-icon">
                    <Mail size={16} className="field-icon" />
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

                {/* Third Row: Password */}
                <div className="form-group">
                  <label>Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword((v) => !v)}
                      title={showPassword ? "Hide password" : "Show password"}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Fourth Row: Confirm Password */}
                <div className="form-group">
                  <label>Confirm Password</label>
                  <div className="input-with-icon">
                    <Lock size={16} className="field-icon" />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm your password"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Mandatory Checkbox */}
                <div className="auth-terms-row">
                  <label className="checkbox-label terms-agreement-label">
                    <input
                      type="checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="auth-checkbox-input"
                    />
                    <span className="terms-text">
                      I agree to the{" "}
                      <a href="#terms" onClick={(e) => e.preventDefault()} className="terms-link">
                        Terms of Service
                      </a>{" "}
                      and{" "}
                      <a href="#privacy" onClick={(e) => e.preventDefault()} className="terms-link">
                        Privacy Policy
                      </a>
                      .
                    </span>
                  </label>
                </div>

                {/* Primary Button */}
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

                <div className="auth-oauth-divider">
                  <span>OR</span>
                </div>

                <GoogleAuthButton
                  mode="signup"
                  disabled={loading}
                  loading={googleLoading}
                  onCredential={handleGoogleSignup}
                  onError={(msg) => setError(msg)}
                />

                {/* Footer */}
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

            {/* VIEW 2b: SET PASSWORD FOR NEW GOOGLE ACCOUNT */}
            {view === "google-password" && (
              <form onSubmit={handleGooglePasswordSubmit} className="auth-portal-form">
                <div className="form-group">
                  <label>Google Email</label>
                  <div className="input-with-icon">
                    <Mail size={16} className="field-icon" />
                    <input type="email" value={email} readOnly disabled />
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
                      placeholder="Min 8 chars, upper, lower, number"
                      autoComplete="new-password"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn-eye-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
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
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="btn-eye-toggle"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button type="submit" className="btn-auth-submit" disabled={loading}>
                  {loading ? (
                    <div className="btn-spinner-wrap">
                      <div className="mini-spinner" />
                      <span>Saving & sending OTP...</span>
                    </div>
                  ) : (
                    <span>Save Password & Continue to OTP</span>
                  )}
                </button>

                <div className="auth-footer-prompt">
                  <button
                    type="button"
                    className="link-switch-action"
                    onClick={() => {
                      setPendingGoogleToken("");
                      switchView("login");
                    }}
                  >
                    Back to Sign In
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
                    <Mail size={16} className="field-icon" />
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
