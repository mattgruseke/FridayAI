"use client";

import { useState, useEffect } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { signUp, validateInviteCode } from "@/app/(auth)/actions";
import { getErrorMessage } from "@/lib/errors";
import { siteConfig } from "@/config/site";

const Signup = () => {
  // 1 = invite code, 2 = account details. Invite step is skipped unless siteConfig.inviteOnly.
  const [step, setStep] = useState(siteConfig.inviteOnly ? 1 : 2);
  const [inviteCode, setInviteCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // An invite email links to /signup?code=...&email=..., so fill those in and, if the
  // code is still good, skip straight to choosing a password.
  useEffect(() => {
    const code = searchParams?.get("code")?.trim();
    const invitedEmail = searchParams?.get("email")?.trim();
    if (invitedEmail) setEmail(invitedEmail);
    if (!code) return;
    setInviteCode(code);
    if (!siteConfig.inviteOnly) return;
    validateInviteCode(code)
      .then(({ valid }) => {
        if (valid) setStep(2);
        else setError("That invite code has expired or was already used. Reply to your invite email for a new one.");
      })
      .catch(() => {});
  }, [searchParams]);

  useEffect(() => {
    if (isAuthenticated) {
      router.push("/");
    }
  }, [isAuthenticated, router]);

  const handleValidateCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { valid, error: codeError } = await validateInviteCode(inviteCode);

      if (!valid) {
        setError(codeError || "Invalid invite code.");
        setLoading(false);
        return;
      }

      setStep(2);
    } catch (err) {
      setError(
        getErrorMessage(err) || "Error validating invite code. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    // Validate passwords match
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    // Validate password strength
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const { error: signUpError } = await signUp(email, password, inviteCode);
      if (signUpError) throw new Error(signUpError);
      setSuccess(true);
    } catch (err) {
      const message = getErrorMessage(err);
      if (message.includes("User already registered")) {
        setError("An account with this email already exists.");
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="auth-container">
        <div className="auth-box">
          <div className="auth-header">
            <Link href="/" className="auth-logo">
              {siteConfig.name}
            </Link>
            <h1>Check Your Email</h1>
          </div>

          <div className="auth-success-message">
            <div className="success-icon">✓</div>
            <p>
              We&apos;ve sent a verification link to <strong>{email}</strong>
            </p>
            <p className="auth-hint">
              Click the link in the email to verify your account, then you can
              log in.
            </p>
          </div>

          <div className="auth-footer">
            <p>
              Already verified? <Link href="/login">Log in</Link>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-box">
        <div className="auth-header">
          <Link href="/" className="auth-logo">
            {siteConfig.name}
          </Link>
          <h1>Sign Up</h1>
          {siteConfig.inviteOnly && (
          <div className="auth-steps">
            <span className={`step ${step >= 1 ? "active" : ""}`}>
              1. Invite Code
            </span>
            <span className="step-divider">→</span>
            <span className={`step ${step >= 2 ? "active" : ""}`}>
              2. Account
            </span>
          </div>
          )}
        </div>

        {error && <div className="auth-error">{error}</div>}

        {step === 1 ? (
          <form onSubmit={handleValidateCode}>
            <div className="form-group">
              <label htmlFor="inviteCode">Invite Code</label>
              <input
                type="text"
                id="inviteCode"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Enter your invite code"
                required
                autoComplete="off"
                style={{ textTransform: "uppercase" }}
              />
              <p className="form-hint">
                {siteConfig.name} is currently invite-only. Enter your invite
                code to continue.
              </p>
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? "Validating..." : "Continue"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignUp}>
            {siteConfig.inviteOnly && (
            <div className="invite-badge">
              Using code: <strong>{inviteCode}</strong>
              <button
                type="button"
                className="change-code-btn"
                onClick={() => setStep(1)}
              >
                Change
              </button>
            </div>
            )}

            <div className="form-group">
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>
              <input
                type="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                minLength={8}
              />
            </div>

            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm Password</label>
              <input
                type="password"
                id="confirmPassword"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                required
              />
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? "Creating Account..." : "Create Account"}
            </button>
          </form>
        )}

        <div className="auth-footer">
          <p>
            Already have an account? <Link href="/login">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Signup;
