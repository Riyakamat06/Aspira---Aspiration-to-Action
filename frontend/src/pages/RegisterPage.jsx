
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import authApi from "../api/authApi";

function RegisterPage() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setError("");
    setSuccess("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const password = form.password;

    if (name.length < 2) {
      setError("Please enter your full name.");
      return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    if (password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      await authApi.register({
        name,
        email,
        password,
      });

      setSuccess("Account created successfully! Please sign in.");

      setForm({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
      });

      setTimeout(() => navigate("/login"), 1200);
    } catch (err) {
      const message =
        err.message || "Registration failed. Please try again.";

      if (
        message.toLowerCase().includes("already") ||
        message.toLowerCase().includes("duplicate") ||
        message.toLowerCase().includes("exists")
      ) {
        setError("This email is already registered. Please sign in.");
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <h2 style={{
            color: "#6558d3",
            fontSize: "27px",
            letterSpacing: "3px",
            fontWeight: "800"
          }}>
            ASPIRA
          </h2>
          <p>Aspiration to Action</p>
        </div>

        <h1>Create account</h1>
        <p>Start your journey. Turn your aspirations into achievements.</p>

        {error && (
          <p role="alert" style={{ color: "#d9364f", fontSize: "13px" }}>
            {error}
          </p>
        )}

        {success && (
          <p role="status" style={{ color: "#16a34a", fontSize: "13px" }}>
            {success}
          </p>
        )}

        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Full name</label>
          <input
            id="name"
            name="name"
            type="text"
            placeholder="Enter your full name"
            value={form.name}
            onChange={handleChange}
            autoComplete="name"
            required
          />

          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            placeholder="Enter your email"
            value={form.email}
            onChange={handleChange}
            autoComplete="email"
            required
          />

          <label htmlFor="password">Password</label>
          <div style={{ position: "relative" }}>
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder="Create a password"
              value={form.password}
              onChange={handleChange}
              autoComplete="new-password"
              style={{ paddingRight: "75px" }}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              style={{
                position: "absolute",
                right: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                width: "auto",
                margin: 0,
                padding: "5px",
                background: "transparent",
                color: "#6558d3",
                fontSize: "12px",
              }}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <label htmlFor="confirmPassword">Confirm password</label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            placeholder="Re-enter your password"
            value={form.confirmPassword}
            onChange={handleChange}
            autoComplete="new-password"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Creating account..." : "Create Account →"}
          </button>
        </form>

        <p style={{ textAlign: "center", marginTop: "25px" }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>

        <p style={{ textAlign: "center", fontSize: "11px", marginTop: "22px" }}>
          Every big achievement starts with a dream.
        </p>
      </div>
    </main>
  );
}

export default RegisterPage;
