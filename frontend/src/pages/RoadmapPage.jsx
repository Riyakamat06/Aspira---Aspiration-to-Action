
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import dreamApi from "../api/dreamApi";
import roadmapApi from "../api/roadmapApi";
import apiClient from "../api/apiClient";

function getRoadmapData(response) {
  const data = response?.data || response;

  if (Array.isArray(data)) return data[0] || null;

  if (Array.isArray(data?.roadmaps)) {
    return data.roadmaps[0] || null;
  }

  if (Array.isArray(data?.items)) {
    return data.items[0] || null;
  }

  return data?.roadmap || data;
}

function normalizePhases(roadmap) {
  const source =
    roadmap?.phases ||
    roadmap?.milestones ||
    roadmap?.roadmap_tasks ||
    roadmap?.tasks ||
    [];

  if (!Array.isArray(source)) return [];

  return source.map((phase, index) => {
    const phaseTasks = Array.isArray(phase.tasks)
      ? phase.tasks
      : Array.isArray(phase.activities)
      ? phase.activities
      : [];

    return {
      id: phase.id,
      phase: phase.phase || phase.name || `Phase ${index + 1}`,
      title:
        phase.title || phase.name || `Learning Phase ${index + 1}`,
      duration: phase.duration || phase.timeline || "Flexible",
      tasks: phaseTasks.map((task, taskIndex) => ({
        id: typeof task === "object" ? task.id : null,
        title:
          typeof task === "string"
            ? task
            : task.title || task.name || `Task ${taskIndex + 1}`,
        status:
          typeof task === "string"
            ? "pending"
            : task.status || (task.completed ? "completed" : "pending"),
        completed:
          typeof task === "object" &&
          (task.completed === true || task.status === "completed"),
      })),
    };
  });
}

function RoadmapPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [dream, setDream] = useState(null);
  const [roadmap, setRoadmap] = useState(null);
  const [phases, setPhases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingTask, setUpdatingTask] = useState(null);

  // Fetch dream and its roadmap from the backend.
  useEffect(() => {
    let cancelled = false;

    async function loadRoadmap() {
      try {
        setLoading(true);
        setError("");

        const dreamResponse = await dreamApi.getDreamById(id);
        const dreamData =
          dreamResponse?.dream ||
          dreamResponse?.data ||
          dreamResponse;

        // Correct API method: getRoadmaps(dreamId)
        const roadmapResponse = await roadmapApi.getRoadmaps(id);

        const roadmapData = getRoadmapData(roadmapResponse);

        if (!roadmapData) {
          throw new Error(
            "No generated roadmap was found for this dream."
          );
        }

        const normalized = normalizePhases(roadmapData);

        if (cancelled) return;

        setDream(dreamData);
        setRoadmap(roadmapData);
        setPhases(normalized);

        if (normalized.length === 0) {
          setError(
            "The generated roadmap does not contain any learning phases yet."
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load your roadmap.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (id) {
      loadRoadmap();
    } else {
      setError("Dream ID is missing.");
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Update task completion through the backend.
  const updateTask = async (phaseIndex, taskIndex) => {
    const phase = phases[phaseIndex];
    const task = phase?.tasks?.[taskIndex];

    if (!task?.id) {
      setError(
        "This task does not have a backend task ID, so its progress cannot be saved."
      );
      return;
    }

    const nextCompleted = !task.completed;
    const nextStatus = nextCompleted ? "completed" : "pending";

    try {
      setUpdatingTask(task.id);
      setError("");

      await apiClient.patch(`/tasks/${task.id}/status`, {
        status: nextStatus,
      });

      setPhases((previous) =>
        previous.map((item, pIndex) =>
          pIndex !== phaseIndex
            ? item
            : {
                ...item,
                tasks: item.tasks.map((currentTask, tIndex) =>
                  tIndex !== taskIndex
                    ? currentTask
                    : {
                        ...currentTask,
                        completed: nextCompleted,
                        status: nextStatus,
                      }
                ),
              }
        )
      );
    } catch (err) {
      setError(err.message || "Unable to update task progress.");
    } finally {
      setUpdatingTask(null);
    }
  };

  if (loading) {
    return (
      <main style={styles.page}>
        <div style={styles.messageCard}>
          <h2>Loading your roadmap...</h2>
          <p>Please wait while we fetch your learning journey.</p>
        </div>
      </main>
    );
  }

  if (error && !dream) {
    return (
      <main style={styles.page}>
        <div style={styles.messageCard}>
          <h2>Unable to load roadmap</h2>
          <p>{error}</p>
          <button
            style={styles.primaryButton}
            onClick={() => navigate("/dreams")}
          >
            Back to Dashboard
          </button>
        </div>
      </main>
    );
  }

  const allTasks = phases.flatMap((phase) => phase.tasks);
  const completedTasks = allTasks.filter(
    (task) => task.completed
  ).length;
  const totalTasks = allTasks.length;

  const progress = totalTasks
    ? Math.round((completedTasks / totalTasks) * 100)
    : 0;

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <button
          onClick={() => navigate("/dreams")}
          style={styles.backButton}
        >
          ← Back to Dashboard
        </button>

        {error && (
          <p role="alert" style={styles.errorMessage}>
            {error}
          </p>
        )}

        <section style={styles.hero}>
          <span style={styles.tag}>YOUR PERSONAL ROADMAP</span>

          <h1 style={styles.heading}>
            {dream?.title || "Your Learning Journey"}
          </h1>

          <p style={styles.description}>
            Follow your personalized learning plan, complete your
            activities, and make consistent progress towards your goal.
          </p>
        </section>

        <section style={styles.progressCard}>
          <div style={styles.progressHeader}>
            <div>
              <h2 style={styles.sectionTitle}>Your Progress</h2>
              <p style={styles.muted}>
                Every completed task brings you closer.
              </p>
            </div>

            <strong style={styles.percentage}>{progress}%</strong>
          </div>

          <div style={styles.progressTrack}>
            <div
              style={{
                ...styles.progressFill,
                width: `${progress}%`,
              }}
            />
          </div>

          <p style={styles.progressText}>
            {completedTasks} of {totalTasks} tasks completed
          </p>

          {progress === 100 && totalTasks > 0 && (
            <p style={styles.successMessage}>
              🎉 Congratulations! You completed your roadmap!
            </p>
          )}
        </section>

        <div style={styles.roadmapHeading}>
          <h2 style={styles.sectionTitle}>Your Learning Journey</h2>
          <p style={styles.muted}>
            Complete the activities in each phase at your own pace.
          </p>
        </div>

        {phases.length === 0 ? (
          <div style={styles.messageCard}>
            <h3>No learning phases available</h3>
            <p>Your generated roadmap has no tasks to display yet.</p>
          </div>
        ) : (
          <div style={styles.phases}>
            {phases.map((phase, phaseIndex) => {
              const done = phase.tasks.filter(
                (task) => task.completed
              ).length;

              const total = phase.tasks.length;
              const phaseProgress = total
                ? Math.round((done / total) * 100)
                : 0;

              return (
                <section
                  style={styles.phaseCard}
                  key={phase.id || phase.phase}
                >
                  <div style={styles.phaseHeader}>
                    <div>
                      <span style={styles.phaseTag}>
                        {phase.phase}
                      </span>
                      <h3 style={styles.phaseTitle}>
                        {phase.title}
                      </h3>
                    </div>

                    <span style={styles.duration}>
                      {phase.duration}
                    </span>
                  </div>

                  <div style={styles.phaseProgress}>
                    <div style={styles.phaseProgressHeader}>
                      <span>Phase progress</span>
                      <strong>{phaseProgress}%</strong>
                    </div>

                    <div style={styles.smallProgressTrack}>
                      <div
                        style={{
                          ...styles.smallProgressFill,
                          width: `${phaseProgress}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div style={styles.taskList}>
                    {phase.tasks.map((task, taskIndex) => (
                      <label
                        style={styles.task}
                        key={task.id || taskIndex}
                      >
                        <input
                          type="checkbox"
                          checked={task.completed}
                          disabled={
                            !task.id || updatingTask === task.id
                          }
                          onChange={() =>
                            updateTask(phaseIndex, taskIndex)
                          }
                          style={styles.checkbox}
                        />

                        <span
                          style={{
                            ...styles.taskText,
                            textDecoration: task.completed
                              ? "line-through"
                              : "none",
                            opacity: task.completed ? 0.55 : 1,
                          }}
                        >
                          {task.title}
                        </span>

                        {updatingTask === task.id && (
                          <span style={styles.completedLabel}>
                            Saving...
                          </span>
                        )}

                        {task.completed && (
                          <span style={styles.completedLabel}>
                            Done
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        <p style={styles.footer}>
          Small steps every day lead to big achievements. 💜
        </p>
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #f7f6ff, #f4f6fc)",
    padding: "35px 20px",
  },
  container: {
    maxWidth: "950px",
    margin: "0 auto",
  },
  messageCard: {
    maxWidth: "600px",
    margin: "70px auto",
    background: "white",
    padding: "30px",
    borderRadius: "16px",
    textAlign: "center",
    color: "#55566b",
  },
  errorMessage: {
    color: "#b42318",
    background: "#fff0ef",
    padding: "12px",
    borderRadius: "8px",
  },
  backButton: {
    border: "none",
    background: "transparent",
    color: "#6558d3",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
    marginBottom: "25px",
  },
  hero: {
    background: "linear-gradient(135deg, #5144bd, #8175e8)",
    color: "white",
    padding: "38px",
    borderRadius: "20px",
    marginBottom: "25px",
    boxShadow: "0 12px 30px rgba(101,88,211,0.15)",
  },
  tag: {
    fontSize: "11px",
    letterSpacing: "2px",
    fontWeight: "700",
    opacity: 0.85,
  },
  heading: {
    fontSize: "32px",
    margin: "14px 0",
    overflowWrap: "anywhere",
  },
  description: {
    fontSize: "14px",
    lineHeight: 1.7,
    maxWidth: "650px",
    opacity: 0.9,
  },
  progressCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    marginBottom: "30px",
    border: "1px solid #ececf4",
  },
  progressHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "15px",
  },
  sectionTitle: {
    fontSize: "21px",
    color: "#25263a",
    margin: "0 0 8px",
  },
  muted: {
    color: "#85869a",
    fontSize: "13px",
    margin: 0,
    lineHeight: 1.6,
  },
  percentage: {
    fontSize: "27px",
    color: "#6558d3",
  },
  progressTrack: {
    height: "10px",
    background: "#eeeeF7",
    borderRadius: "20px",
    overflow: "hidden",
    marginTop: "22px",
  },
  progressFill: {
    height: "100%",
    background: "linear-gradient(90deg, #8e80ed, #5144bd)",
    borderRadius: "20px",
    transition: "width 0.3s ease",
  },
  progressText: {
    color: "#85869a",
    fontSize: "12px",
    marginTop: "12px",
  },
  successMessage: {
    color: "#16834a",
    fontSize: "13px",
    fontWeight: "600",
  },
  roadmapHeading: {
    marginBottom: "20px",
  },
  phases: {
    display: "grid",
    gap: "18px",
  },
  phaseCard: {
    background: "white",
    border: "1px solid #ececf4",
    borderRadius: "18px",
    padding: "25px",
    boxShadow: "0 5px 18px rgba(50,40,100,0.04)",
  },
  phaseHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    marginBottom: "20px",
  },
  phaseTag: {
    color: "#6558d3",
    fontSize: "11px",
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: "1px",
  },
  phaseTitle: {
    color: "#25263a",
    fontSize: "18px",
    margin: "7px 0 0",
  },
  duration: {
    background: "#f0efff",
    color: "#6558d3",
    padding: "7px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "600",
  },
  phaseProgress: {
    marginBottom: "20px",
  },
  phaseProgressHeader: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "12px",
    color: "#85869a",
    marginBottom: "8px",
  },
  smallProgressTrack: {
    height: "6px",
    background: "#eeeeF7",
    borderRadius: "20px",
    overflow: "hidden",
  },
  smallProgressFill: {
    height: "100%",
    background: "#8175e8",
    borderRadius: "20px",
  },
  taskList: {
    display: "grid",
    gap: "15px",
  },
  task: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    color: "#55566b",
    fontSize: "14px",
    cursor: "pointer",
  },
  checkbox: {
    width: "17px",
    height: "17px",
    accentColor: "#6558d3",
    cursor: "pointer",
    flexShrink: 0,
  },
  taskText: {
    lineHeight: 1.5,
    flex: 1,
  },
  completedLabel: {
    color: "#16834a",
    fontSize: "11px",
    fontWeight: "700",
  },
  footer: {
    textAlign: "center",
    color: "#85869a",
    fontSize: "13px",
    marginTop: "30px",
  },
  primaryButton: {
    background: "#6558d3",
    color: "white",
    border: "none",
    borderRadius: "9px",
    padding: "12px 20px",
    cursor: "pointer",
  },
};

export default RoadmapPage;
