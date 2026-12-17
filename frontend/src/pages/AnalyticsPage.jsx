

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import dreamApi from "../api/dreamApi";
import analyticsApi from "../api/analyticsApi";

function AnalyticsPage() {
  const navigate = useNavigate();
  const [dreams, setDreams] = useState([]);
  const [weeklyData, setWeeklyData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await dreamApi.getAllDreams();
        const data = response?.data ?? response;
        const dreamList = Array.isArray(data)
          ? data
          : data?.dreams || data?.items || [];

        setDreams(dreamList);

        const results = await Promise.all(
          dreamList.map(async (dream) => {
            const id = dream.id ?? dream._id;
            if (!id) return null;

            try {
              const result = await analyticsApi.getWeeklyProgress(id);
              const weekly = result?.data ?? result;

              return {
                dreamId: id,
                title: dream.title || "Untitled Dream",
                weeks: Array.isArray(weekly?.weeks) ? weekly.weeks : [],
              };
            } catch {
              return {
                dreamId: id,
                title: dream.title || "Untitled Dream",
                weeks: [],
              };
            }
          })
        );

        setWeeklyData(results.filter(Boolean));
      } catch (err) {
        setError(err.message || "Unable to load analytics.");
      } finally {
        setLoading(false);
      }
    };

    loadAnalytics();
  }, []);

  const allWeeks = weeklyData.flatMap((dream) => dream.weeks);
  const totalDue = allWeeks.reduce((sum, week) => sum + (week.tasks_due || 0), 0);
  const totalCompleted = allWeeks.reduce(
    (sum, week) => sum + (week.tasks_completed || 0),
    0
  );
  const pending = Math.max(0, totalDue - totalCompleted);
  const progress = totalDue
    ? Math.round((totalCompleted / totalDue) * 100)
    : 0;

  const stats = [
    { icon: "🎯", value: dreams.length, label: "Total Dreams", color: "#6558d3" },
    { icon: "✅", value: totalCompleted, label: "Tasks Completed", color: "#239568" },
    { icon: "⏳", value: pending, label: "Pending Tasks", color: "#d99a36" },
    { icon: "📊", value: `${progress}%`, label: "Recorded Progress", color: "#4385c5" },
  ];

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <button style={styles.back} onClick={() => navigate("/dreams")}>
          ← Back to Dashboard
        </button>

        <header style={styles.header}>
          <span style={styles.eyebrow}>YOUR GROWTH AT A GLANCE</span>
          <h1>Progress Analytics</h1>
          <p style={styles.subtitle}>
            Understand your learning habits, track your achievements,
            and see how far you have come.
          </p>
        </header>

        {loading ? (
          <p style={styles.muted}>Loading your analytics...</p>
        ) : error ? (
          <p role="alert" style={styles.error}>{error}</p>
        ) : (
          <>
            <section style={styles.statsGrid}>
              {stats.map((stat) => (
                <div style={styles.statCard} key={stat.label}>
                  <span style={styles.statIcon}>{stat.icon}</span>
                  <h2 style={{ color: stat.color }}>{stat.value}</h2>
                  <p>{stat.label}</p>
                </div>
              ))}
            </section>

            <section style={styles.chartCard}>
              <div style={styles.cardHeading}>
                <div>
                  <h2>Overall Learning Progress</h2>
                  <p style={styles.muted}>Based on backend weekly analytics.</p>
                </div>
                <strong style={styles.percentage}>{progress}%</strong>
              </div>

              <div style={styles.progressTrack}>
                <div style={{ ...styles.progressFill, width: `${progress}%` }} />
              </div>

              <div style={styles.progressDetails}>
                <span>{totalCompleted} completed</span>
                <span>{pending} remaining</span>
              </div>
            </section>

            <section style={styles.chartCard}>
              <h2>Weekly Learning Activity</h2>
              <p style={styles.muted}>
                Tasks due and completed, grouped by week.
              </p>

              {allWeeks.length === 0 ? (
                <p style={styles.empty}>
                  Weekly analytics are not available yet for your dreams.
                </p>
              ) : (
                <div style={styles.weekList}>
                  {weeklyData.map((dream) => (
                    <div key={dream.dreamId} style={styles.roadmapItem}>
                      <h3>{dream.title}</h3>

                      {dream.weeks.length === 0 ? (
                        <p style={styles.muted}>No weekly records available.</p>
                      ) : (
                        dream.weeks.map((week) => (
                          <div key={week.week_start} style={styles.weekRow}>
                            <span>{week.week_start}</span>
                            <span>
                              {week.tasks_completed} / {week.tasks_due} completed
                            </span>
                          </div>
                        ))
                      )}

                      <button
                        style={styles.viewButton}
                        onClick={() => navigate(`/roadmap/${dream.dreamId}`)}
                      >
                        View Roadmap →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section style={styles.chartCard}>
              <h2>My Dreams</h2>
              <p style={styles.muted}>Your current career aspirations.</p>

              {dreams.length === 0 ? (
                <p style={styles.empty}>You haven't created any dreams yet.</p>
              ) : (
                <div style={styles.weekList}>
                  {dreams.map((dream) => {
                    const id = dream.id ?? dream._id;
                    return (
                      <div key={id} style={styles.roadmapItem}>
                        <h3>{dream.title || "Untitled Dream"}</h3>
                        <button
                          style={styles.viewButton}
                          onClick={() => navigate(`/roadmap/${id}`)}
                        >
                          View Roadmap →
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "linear-gradient(135deg, #f7f6ff, #f4f6fc)", padding: "35px 20px" },
  container: { maxWidth: 1000, margin: "0 auto" },
  back: { border: "none", background: "transparent", color: "#6558d3", fontWeight: 600, cursor: "pointer", marginBottom: 25 },
  header: { marginBottom: 30 },
  eyebrow: { color: "#6558d3", fontSize: 11, fontWeight: 700, letterSpacing: 2 },
  subtitle: { color: "#85869a", fontSize: 14, lineHeight: 1.7 },
  muted: { color: "#85869a", fontSize: 13, lineHeight: 1.6 },
  error: { color: "#d9364f", fontSize: 13 },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16, marginBottom: 25 },
  statCard: { background: "white", border: "1px solid #ececf4", borderRadius: 16, padding: 22, boxShadow: "0 5px 18px rgba(50,40,100,0.04)" },
  statIcon: { fontSize: 25 },
  chartCard: { background: "white", border: "1px solid #ececf4", borderRadius: 17, padding: 25, marginBottom: 22, boxShadow: "0 5px 18px rgba(50,40,100,0.04)" },
  cardHeading: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 25 },
  percentage: { color: "#6558d3", fontSize: 27 },
  progressTrack: { height: 10, background: "#eeeeF7", borderRadius: 20, overflow: "hidden" },
  progressFill: { height: "100%", background: "linear-gradient(90deg, #8e80ed, #5144bd)", borderRadius: 20 },
  progressDetails: { display: "flex", justifyContent: "space-between", marginTop: 12, color: "#85869a", fontSize: 12 },
  weekList: { display: "grid", gap: 15, marginTop: 20 },
  roadmapItem: { background: "#faf9ff", padding: 18, borderRadius: 13, border: "1px solid #f0edfa" },
  weekRow: { display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid #eeeeF5", color: "#55566b", fontSize: 13 },
  viewButton: { border: "none", background: "transparent", color: "#6558d3", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: "12px 0 0" },
  empty: { color: "#85869a", fontSize: 14, padding: "15px 0" },
};

export default AnalyticsPage;
