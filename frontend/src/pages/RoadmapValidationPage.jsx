
import { useEffect, useState } from "react";
import dreamApi from "../api/dreamApi";
import roadmapApi from "../api/roadmapApi";

function unwrapResponse(response) {
  return response?.data ?? response;
}

function getDreams(response) {
  const data = unwrapResponse(response);

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.dreams)) return data.dreams;
  if (Array.isArray(data?.items)) return data.items;

  return [];
}

function RoadmapValidationPage() {
  const [dreams, setDreams] = useState([]);
  const [selectedDreamId, setSelectedDreamId] = useState("");
  const [readiness, setReadiness] = useState(null);

  const [loadingDreams, setLoadingDreams] = useState(true);
  const [loadingReadiness, setLoadingReadiness] = useState(false);
  const [error, setError] = useState("");

  // Load the user's dreams from the backend.
  useEffect(() => {
    let cancelled = false;

    async function loadDreams() {
      try {
        setLoadingDreams(true);
        setError("");

        const response = await dreamApi.getAllDreams();
        const dreamList = getDreams(response);

        if (cancelled) return;

        setDreams(dreamList);

        if (dreamList.length > 0) {
          const firstId = dreamList[0].id || dreamList[0]._id;
          setSelectedDreamId(String(firstId || ""));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load your dreams.");
        }
      } finally {
        if (!cancelled) {
          setLoadingDreams(false);
        }
      }
    }

    loadDreams();

    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch backend readiness information for the selected dream.
  useEffect(() => {
    let cancelled = false;

    async function loadReadiness() {
      if (!selectedDreamId) {
        setReadiness(null);
        return;
      }

      try {
        setLoadingReadiness(true);
        setError("");
        setReadiness(null);

        const response = await roadmapApi.getReadiness(
          selectedDreamId
        );

        if (!cancelled) {
          setReadiness(unwrapResponse(response));
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || "Unable to fetch roadmap readiness."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingReadiness(false);
        }
      }
    }

    loadReadiness();

    return () => {
      cancelled = true;
    };
  }, [selectedDreamId]);

  const selectedDream = dreams.find(
    (dream) =>
      String(dream.id || dream._id) === String(selectedDreamId)
  );

  const readinessObject =
    readiness && typeof readiness === "object"
      ? readiness
      : null;

  const score =
    readinessObject?.score ??
    readinessObject?.readiness_score ??
    readinessObject?.completion_percentage ??
    readinessObject?.percentage;

  const strengths =
    readinessObject?.strengths ||
    readinessObject?.completed_items ||
    readinessObject?.completed ||
    [];

  const improvements =
    readinessObject?.missing_items ||
    readinessObject?.recommendations ||
    readinessObject?.suggestions ||
    readinessObject?.improvements ||
    [];

  const scoreNumber = Number(score);
  const validScore =
    score !== undefined &&
    score !== null &&
    Number.isFinite(scoreNumber);

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <span style={styles.label}>
            ASPIRA • ROADMAP REVIEW
          </span>

          <h1>Roadmap Validation ✨</h1>

          <p style={styles.subtitle}>
            Review the readiness of your career roadmap and
            identify areas that need more attention.
          </p>
        </header>

        <section style={styles.card}>
          <div style={styles.sectionTitle}>
            <span>📝</span>
            <h2>Select Your Career Dream</h2>
          </div>

          {loadingDreams ? (
            <p style={styles.infoText}>
              Loading your dreams...
            </p>
          ) : dreams.length === 0 ? (
            <div style={styles.emptyState}>
              <h3>No dreams found</h3>
              <p>
                Create a career dream and generate a roadmap
                before checking its readiness.
              </p>
            </div>
          ) : (
            <>
              <label style={styles.heading} htmlFor="dreamSelect">
                Your Career Goal
              </label>

              <select
                id="dreamSelect"
                value={selectedDreamId}
                onChange={(event) =>
                  setSelectedDreamId(event.target.value)
                }
                style={styles.input}
              >
                {dreams.map((dream) => {
                  const dreamId = dream.id || dream._id;

                  return (
                    <option
                      key={dreamId}
                      value={String(dreamId)}
                    >
                      {dream.title || dream.name || "Untitled Dream"}
                    </option>
                  );
                })}
              </select>

              {selectedDream && (
                <div style={styles.dreamInfo}>
                  <h3>
                    {selectedDream.title || selectedDream.name}
                  </h3>
                  <p>
                    {selectedDream.description ||
                      "Your selected career goal."}
                  </p>
                </div>
              )}
            </>
          )}
        </section>

        {error && (
          <div role="alert" style={styles.error}>
            ⚠️ {error}
          </div>
        )}

        {loadingReadiness && (
          <section style={styles.resultCard}>
            <h2>Checking roadmap readiness...</h2>
            <p style={styles.subtitle}>
              Please wait while ASPIRA retrieves your results.
            </p>
          </section>
        )}

        {!loadingReadiness && readinessObject && (
          <section style={styles.resultCard}>
            <div style={styles.resultHeader}>
              <div>
                <span style={styles.label}>
                  BACKEND READINESS REPORT
                </span>

                <h2>Your Roadmap Analysis</h2>

                <p style={styles.goalText}>
                  Career goal:{" "}
                  {selectedDream?.title ||
                    selectedDream?.name ||
                    "Selected dream"}
                </p>
              </div>

              {validScore && (
                <div style={styles.scoreCircle}>
                  <strong>{scoreNumber}%</strong>
                  <span>Readiness</span>
                </div>
              )}
            </div>

            {validScore && (
              <>
                <div style={styles.progressTrack}>
                  <div
                    style={{
                      ...styles.progressFill,
                      width: `${Math.min(
                        100,
                        Math.max(0, scoreNumber)
                      )}%`,
                    }}
                  />
                </div>

                <p style={styles.scoreMessage}>
                  {scoreNumber >= 80
                    ? "Your roadmap shows strong readiness."
                    : scoreNumber >= 50
                    ? "Your roadmap is progressing. Review the suggested improvements."
                    : "Your roadmap may need more preparation."}
                </p>
              </>
            )}

            {Array.isArray(strengths) && strengths.length > 0 && (
              <div style={styles.feedbackSection}>
                <h3>✅ Strengths Identified</h3>

                {strengths.map((item, index) => (
                  <div key={index} style={styles.feedbackItem}>
                    ✓ {typeof item === "string"
                      ? item
                      : item.title || item.name || item.description || JSON.stringify(item)}
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(improvements) &&
              improvements.length > 0 && (
                <div style={styles.feedbackSection}>
                  <h3>⚠️ Areas to Improve</h3>

                  {improvements.map((item, index) => (
                    <div key={index} style={styles.missingItem}>
                      + {typeof item === "string"
                        ? item
                        : item.title || item.name || item.description || JSON.stringify(item)}
                    </div>
                  ))}
                </div>
              )}

            <div style={styles.suggestionBox}>
              <h3>💡 Backend Readiness Details</h3>
              <pre style={styles.jsonOutput}>
                {JSON.stringify(readinessObject, null, 2)}
              </pre>
            </div>
          </section>
        )}

        {!loadingDreams &&
          !loadingReadiness &&
          selectedDreamId &&
          !readiness &&
          !error && (
            <section style={styles.resultCard}>
              <p style={styles.infoText}>
                No readiness information was returned for this dream.
              </p>
            </section>
          )}

        <div style={styles.tip}>
          💡 <strong>Tip:</strong> Keep your roadmap updated with
          learning goals, practical projects, experience and milestones.
        </div>
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    padding: "40px 20px",
    background: "linear-gradient(135deg, #f5efff, #eee5ff)",
    fontFamily: "Arial, sans-serif",
  },
  container: {
    maxWidth: "900px",
    margin: "auto",
  },
  header: {
    marginBottom: "28px",
  },
  label: {
    color: "#9169d5",
    fontSize: "12px",
    fontWeight: "bold",
    letterSpacing: "1.5px",
  },
  subtitle: {
    color: "#81758f",
    lineHeight: "1.7",
    maxWidth: "700px",
  },
  card: {
    background: "#fff",
    padding: "30px",
    borderRadius: "20px",
    boxShadow: "0 10px 30px rgba(89,54,145,0.09)",
  },
  sectionTitle: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "25px",
    color: "#49316d",
  },
  heading: {
    display: "block",
    color: "#49316d",
    fontWeight: "bold",
    marginBottom: "10px",
    marginTop: "18px",
    fontSize: "14px",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px",
    border: "1px solid #e2d9f3",
    borderRadius: "11px",
    fontSize: "14px",
    outlineColor: "#9872e5",
    background: "#fcfbff",
  },
  dreamInfo: {
    marginTop: "20px",
    padding: "18px",
    background: "#f4efff",
    borderRadius: "12px",
    color: "#56358e",
    lineHeight: "1.7",
  },
  resultCard: {
    marginTop: "25px",
    background: "#fff",
    padding: "30px",
    borderRadius: "20px",
    boxShadow: "0 10px 30px rgba(89,54,145,0.08)",
  },
  resultHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    flexWrap: "wrap",
  },
  goalText: {
    color: "#81758f",
    fontSize: "14px",
  },
  scoreCircle: {
    width: "105px",
    height: "105px",
    borderRadius: "50%",
    background: "#f0eaff",
    color: "#7047bc",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  },
  progressTrack: {
    height: "11px",
    background: "#eee8f8",
    borderRadius: "20px",
    marginTop: "25px",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    background: "linear-gradient(90deg, #9c78e7, #6447bd)",
    borderRadius: "20px",
  },
  scoreMessage: {
    color: "#7252b1",
    fontSize: "14px",
    marginTop: "13px",
  },
  feedbackSection: {
    marginTop: "28px",
  },
  feedbackItem: {
    padding: "12px",
    background: "#effaf4",
    color: "#27794e",
    borderRadius: "9px",
    marginTop: "9px",
    fontSize: "14px",
  },
  missingItem: {
    padding: "12px",
    background: "#fff7e9",
    color: "#a66a19",
    borderRadius: "9px",
    marginTop: "9px",
    fontSize: "14px",
  },
  suggestionBox: {
    marginTop: "28px",
    padding: "20px",
    borderRadius: "13px",
    background: "#f4efff",
    color: "#56358e",
    fontSize: "14px",
  },
  jsonOutput: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontSize: "12px",
    lineHeight: "1.6",
  },
  error: {
    marginTop: "20px",
    padding: "15px",
    background: "#fff0f0",
    color: "#c53030",
    borderRadius: "10px",
  },
  emptyState: {
    padding: "20px",
    background: "#faf8ff",
    borderRadius: "12px",
    color: "#75668a",
  },
  infoText: {
    color: "#81758f",
    lineHeight: "1.7",
  },
  tip: {
    marginTop: "22px",
    padding: "17px",
    background: "#fff",
    borderRadius: "12px",
    color: "#75668a",
    fontSize: "13px",
    lineHeight: "1.6",
  },
};

export default RoadmapValidationPage;
