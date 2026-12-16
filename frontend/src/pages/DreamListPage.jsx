
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import dreamApi from "../api/dreamApi";

function DreamListPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [dreams, setDreams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  // Fetch dreams from the backend
  useEffect(() => {
    let cancelled = false;

    const loadDreams = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await dreamApi.getAllDreams();

        const dreamList = Array.isArray(response)
          ? response
          : Array.isArray(response?.dreams)
          ? response.dreams
          : [];

        if (!cancelled) {
          setDreams(dreamList);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load your dreams.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadDreams();

    return () => {
      cancelled = true;
    };
  }, []);

  // Delete a dream through the backend
  const handleDelete = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this dream?"
    );

    if (!confirmed) return;

    try {
      setDeletingId(id);
      setError("");

      await dreamApi.deleteDream(id);

      setDreams((previous) =>
        previous.filter((dream) => dream.id !== id)
      );
    } catch (err) {
      setError(err.message || "Unable to delete this dream.");
    } finally {
      setDeletingId(null);
    }
  };

  const userName = user?.name || "Achiever";

  const activeDreams = dreams.filter(
    (dream) => dream.status !== "completed"
  ).length;

  const completedDreams = dreams.filter(
    (dream) => dream.status === "completed"
  ).length;

  return (
    <div className="dashboard-layout">
      <main className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <p style={{ color: "#6558d3", fontWeight: "600" }}>
              YOUR ASPIRA JOURNEY
            </p>

            <h1>Dashboard</h1>

            <p>
              Welcome back, {userName}! Keep moving towards your dreams.
            </p>
          </div>

          <button onClick={() => navigate("/intake")}>
            + Add New Dream
          </button>
        </header>

        <section className="welcome-card">
          <div>
            <h2>Your dreams deserve a plan.</h2>

            <p>
              Turn your aspirations into achievable goals with
              your personalized learning journey.
            </p>

            <button onClick={() => navigate("/intake")}>
              Start a New Journey →
            </button>
          </div>

          <span style={{ fontSize: "65px" }}>🚀</span>
        </section>

        <section className="stats-grid">
          <div className="stat-card">
            <h3>{dreams.length}</h3>
            <p>Total Dreams</p>
            <span>✨ Your aspirations</span>
          </div>

          <div className="stat-card">
            <h3>{activeDreams}</h3>
            <p>Active Dreams</p>
            <span>🎯 Goals in progress</span>
          </div>

          <div className="stat-card">
            <h3>{completedDreams}</h3>
            <p>Completed Dreams</p>
            <span>🏆 Achievements</span>
          </div>
        </section>

        <section className="dreams-section">
          <div className="section-heading">
            <div>
              <h2>My Dreams ✨</h2>
              <p>
                Your aspirations and learning journeys in one place.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="empty-state">
              <h3>Loading your dreams...</h3>
              <p>Please wait while we fetch your data.</p>
            </div>
          ) : error && dreams.length === 0 ? (
            <div className="empty-state">
              <h3>Unable to load dreams</h3>
              <p>{error}</p>
              <button onClick={() => window.location.reload()}>
                Try Again
              </button>
            </div>
          ) : dreams.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: "55px" }}>🌱</div>

              <h3>Your journey starts here!</h3>

              <p>
                You haven't added any dreams yet.
                Create your first dream and let ASPIRA
                help you achieve it.
              </p>

              <button onClick={() => navigate("/intake")}>
                + Add Your First Dream
              </button>
            </div>
          ) : (
            <>
              {error && (
                <p role="alert" style={{ color: "red" }}>
                  {error}
                </p>
              )}

              <div className="dream-cards">
                {dreams.map((dream) => (
                  <article className="dream-card" key={dream.id}>
                    <span className="dream-category">
                      {dream.status || "Your Dream"}
                    </span>

                    <h3>{dream.title || "Untitled Dream"}</h3>

                    <p>
                      {dream.description ||
                        "Your journey towards achieving this dream begins here."}
                    </p>

                    <div className="dream-actions">
                      <button
                        onClick={() =>
                          navigate(`/roadmap/${dream.id}`)
                        }
                      >
                        Open Roadmap →
                      </button>

                      <button
                        className="delete-btn"
                        disabled={deletingId === dream.id}
                        onClick={() => handleDelete(dream.id)}
                      >
                        {deletingId === dream.id
                          ? "Deleting..."
                          : "Delete"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

export default DreamListPage;
