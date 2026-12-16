
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import authApi from "../api/authApi";

function LoginPage() {
  const navigate = useNavigate();
  const { login, logout } = useAuth();

  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const email = form.email.trim().toLowerCase();
    const password = form.password;

    if (!email || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    setLoading(true);

    try {
      // 1. Authenticate with the backend
      const result = await authApi.login({
        email,
        password,
      });

      const response = result?.data ?? result;

      // 2. Get access token
      const token = response?.access_token;

      if (!token) {
        throw new Error(
          "The server did not return an access token."
        );
      }

      // 3. Temporarily save token for the profile request
      localStorage.setItem("aspira_token", token);

      // 4. Get the authenticated user's profile
      let userData =
        response.user ||
        response.user_data ||
        null;

      if (!userData) {
        const profileResult = await authApi.getProfile();
        const profile = profileResult?.data ?? profileResult;

        userData = profile.user || profile;
      }

      if (!userData || typeof userData !== "object") {
        throw new Error(
          "Unable to retrieve your account information."
        );
      }

      // 5. Save the authenticated user and token
      login(userData, token);

      // 6. Open dashboard
      navigate("/dreams", { replace: true });

    } catch (err) {
      console.error("Login error:", err);

      // Clear unsuccessful login session
      localStorage.removeItem("aspira_token");
      localStorage.removeItem("aspira_user");

      logout();

      const serverError =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        err.message;

      setError(
        typeof serverError === "string"
          ? serverError
          : "Login failed. Please check your email and password."
      );

    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">

        <div style={{ textAlign: "center", marginBottom: "30px" }}>
          <h2
            style={{
              color: "#6558d3",
              fontSize: "27px",
              letterSpacing: "3px",
              fontWeight: "800",
            }}
          >
            ASPIRA
          </h2>

          <p>Aspiration to Action</p>
        </div>

        <h1>Welcome back!</h1>

        <p>
          Sign in to continue working towards your dreams.
        </p>

        {error && (
          <p
            role="alert"
            style={{
              color: "#dc2626",
              fontSize: "13px",
              marginTop: "12px",
            }}
          >
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">
            Email address
          </label>

          <input
            id="email"
            type="email"
            name="email"
            placeholder="Enter your email"
            value={form.email}
            onChange={handleChange}
            autoComplete="email"
            required
          />

          <label htmlFor="password">
            Password
          </label>

          <div style={{ position: "relative" }}>
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              name="password"
              placeholder="Enter your password"
              value={form.password}
              onChange={handleChange}
              autoComplete="current-password"
              style={{ paddingRight: "75px" }}
              required
            />

            <button
              type="button"
              onClick={() =>
                setShowPassword((prev) => !prev)
              }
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

          <button type="submit" disabled={loading}>
            {loading ? "Signing in..." : "Sign In →"}
          </button>
        </form>

        <p
          style={{
            textAlign: "center",
            marginTop: "25px",
            marginBottom: 0,
          }}
        >
          Don't have an account?{" "}
          <Link to="/register">
            Create account
          </Link>
        </p>

        <p
          style={{
            textAlign: "center",
            fontSize: "11px",
            marginTop: "22px",
            marginBottom: 0,
          }}
        >
          Your journey begins with one step.
        </p>

      </div>
    </main>
  );
}

export default LoginPage;
