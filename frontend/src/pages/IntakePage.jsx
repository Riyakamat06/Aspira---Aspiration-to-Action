
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import dreamApi from "../api/dreamApi";
import roadmapApi from "../api/roadmapApi";

function IntakePage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [form, setForm] = useState({
    title: "",
    category: "",
    description: "",
    currentLevel: "",
    interests: "",
    timeline: "",
    hours: "",
    learningStyle: "mixed",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Keep the created dream ID if roadmap generation needs to be retried.
  const [createdDreamId, setCreatedDreamId] = useState(null);

  const userId = user?.id || user?._id || user?.email;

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

    if (!userId) {
      setError("Please log in before creating a dream.");
      return;
    }

    if (form.title.trim().length < 3 || form.title.trim().length > 120) {
      setError("Career goal must contain 3 to 120 characters.");
      return;
    }

    if (form.description.trim().length < 10) {
      setError("Please describe your dream in at least 10 characters.");
      return;
    }

    if (form.interests.trim().length < 3) {
      setError("Please enter your interests and skills.");
      return;
    }

    if (!form.timeline || !form.hours || !form.currentLevel) {
      setError("Please complete all required fields.");
      return;
    }

    const hoursPerWeek = Number(form.hours) * 7;
    const timelineMonths = Number(form.timeline);

    if (hoursPerWeek < 1 || hoursPerWeek > 60) {
      setError("Your weekly commitment must be between 1 and 60 hours.");
      return;
    }

    setLoading(true);

    try {
      let dreamId = createdDreamId;

      // Step 1: Save the dream in the backend.
      if (!dreamId) {
        const dream = await dreamApi.createDream({
          title: form.title.trim(),
          description: form.description.trim(),
        });

        if (!dream?.id) {
          throw new Error("Dream was saved, but its ID was not returned.");
        }

        dreamId = dream.id;
        setCreatedDreamId(dreamId);
      }

      // Step 2: Prepare answers in the exact backend format.
      const answers = {
        target_career: form.title.trim(),
        current_level: form.currentLevel.toLowerCase(),
        current_skills: form.interests.trim(),
        hours_per_week: hoursPerWeek,
        timeline_months: timelineMonths,
        learning_style: form.learningStyle,
        extra_context: [
          `Career category: ${form.category}`,
          `Additional information: ${form.description.trim()}`,
        ].join("\n"),
      };

      // Step 3: Generate the personalised roadmap.
      await roadmapApi.generateRoadmap(answers, dreamId);

      // Step 4: Open the dreams page.
      navigate("/dreams");
    } catch (err) {
      console.error("Dream or roadmap creation error:", err);

      setError(
        err.message ||
          "Unable to create your roadmap. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="intake-page">
      <header className="intake-header">
        <h2>
          ASPIRA<span style={{ color: "#20243a" }}>.</span>
        </h2>

        <button
          type="button"
          onClick={() => navigate("/dreams")}
          disabled={loading}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="intake-container">
        <div className="intake-heading">
          <span>YOUR FUTURE STARTS HERE</span>

          <h1>Let's define your dream.</h1>

          <p>
            Every great achievement begins with a clear goal.
            Share your aspirations and let us help you build a path forward.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: "12px",
            color: "#85899c",
            fontSize: "12px",
          }}
        >
          <span>Dream creation</span>
          <span>Step 1 of 1</span>
        </div>

        <div
          style={{
            height: "5px",
            background: "#e8e5fa",
            borderRadius: "10px",
            marginBottom: "25px",
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "#6558d3",
              borderRadius: "10px",
            }}
          />
        </div>

        <form className="intake-form" onSubmit={handleSubmit}>
          <section className="form-section">
            <h3>01 — Define your aspiration</h3>

            <label htmlFor="title">
              What do you want to achieve?
            </label>

            <input
              id="title"
              type="text"
              name="title"
              maxLength={120}
              placeholder="e.g. Become a Software Developer"
              value={form.title}
              onChange={handleChange}
              required
            />

            <label htmlFor="category">
              Choose your career field
            </label>

            <select
              id="category"
              name="category"
              value={form.category}
              onChange={handleChange}
              required
            >
              <option value="">Select a career category</option>
              <option value="Technology">Technology</option>
              <option value="Engineering">Engineering</option>
              <option value="Medical">Medical and Healthcare</option>
              <option value="Business">Business and Management</option>
              <option value="Arts and Design">Arts and Design</option>
              <option value="Education">Education</option>
              <option value="Government">Government Services</option>
              <option value="Other">Other</option>
            </select>

            <label htmlFor="description">
              Tell us about your dream
            </label>

            <textarea
              id="description"
              name="description"
              placeholder="Describe what success looks like for you..."
              value={form.description}
              onChange={handleChange}
              rows="4"
              required
            />
          </section>

          <section className="form-section">
            <h3>02 — Understand your starting point</h3>

            <label htmlFor="currentLevel">
              How would you describe your current level?
            </label>

            <select
              id="currentLevel"
              name="currentLevel"
              value={form.currentLevel}
              onChange={handleChange}
              required
            >
              <option value="">Choose your experience level</option>
              <option value="Beginner">
                Beginner — Just getting started
              </option>
              <option value="Intermediate">
                Intermediate — Know the basics
              </option>
              <option value="Advanced">
                Advanced — Have good experience
              </option>
            </select>

            <label htmlFor="interests">
              What are your interests and skills?
            </label>

            <textarea
              id="interests"
              name="interests"
              placeholder="Mention your skills, interests, strengths or subjects you enjoy..."
              value={form.interests}
              onChange={handleChange}
              rows="4"
              required
            />

            <label htmlFor="learningStyle">
              How do you learn best?
            </label>

            <select
              id="learningStyle"
              name="learningStyle"
              value={form.learningStyle}
              onChange={handleChange}
              required
            >
              <option value="mixed">A mix of different methods</option>
              <option value="videos">Video tutorials</option>
              <option value="reading">Reading and documentation</option>
              <option value="projects">Hands-on projects</option>
            </select>
          </section>

          <section className="form-section">
            <h3>03 — Plan your commitment</h3>

            <label htmlFor="timeline">
              In how many months do you want to be ready?
            </label>

            <select
              id="timeline"
              name="timeline"
              value={form.timeline}
              onChange={handleChange}
              required
            >
              <option value="">Select your target timeline</option>
              <option value="3">Within 3 months</option>
              <option value="6">Within 6 months</option>
              <option value="12">Within 1 year</option>
              <option value="24">Within 2 years</option>
              <option value="36">Within 3 years</option>
            </select>

            <label htmlFor="hours">
              How much time can you dedicate daily?
            </label>

            <select
              id="hours"
              name="hours"
              value={form.hours}
              onChange={handleChange}
              required
            >
              <option value="">Select daily commitment</option>
              <option value="1">1 hour per day</option>
              <option value="2">2 hours per day</option>
              <option value="3">3 hours per day</option>
              <option value="4">4 hours per day</option>
              <option value="5">5 hours per day</option>
            </select>
          </section>

          {error && (
            <p
              role="alert"
              style={{
                color: "#d9364f",
                marginBottom: "18px",
                fontSize: "13px",
              }}
            >
              {error}
            </p>
          )}

          <div className="intake-actions">
            <button
              type="button"
              className="cancel-btn"
              onClick={() => navigate("/dreams")}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="submit-btn"
              disabled={loading}
            >
              {loading ? "Generating Roadmap..." : "Create My Roadmap →"}
            </button>
          </div>

          <p
            style={{
              textAlign: "center",
              color: "#999",
              fontSize: "11px",
              marginTop: "20px",
            }}
          >
            Your goals are the beginning of your journey with ASPIRA.
          </p>
        </form>
      </main>
    </div>
  );
}

export default IntakePage;
