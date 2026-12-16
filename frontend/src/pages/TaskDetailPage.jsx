
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import dreamApi from "../api/dreamApi";
import roadmapApi from "../api/roadmapApi";
import apiClient from "../api/apiClient";

function unwrapResponse(response) {
  return response?.data ?? response;
}

function getDreamList(response) {
  const data = unwrapResponse(response);

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.dreams)) return data.dreams;
  if (Array.isArray(data?.items)) return data.items;

  return [];
}

function getRoadmapList(response) {
  const data = unwrapResponse(response);

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.roadmaps)) return data.roadmaps;
  if (Array.isArray(data?.items)) return data.items;
  if (data?.roadmap) return [data.roadmap];

  return data && typeof data === "object" ? [data] : [];
}

function getPhases(roadmap) {
  const source =
    roadmap?.phases ||
    roadmap?.milestones ||
    roadmap?.roadmap_tasks ||
    roadmap?.tasks ||
    [];

  if (!Array.isArray(source)) return [];

  return source.map((phase, index) => ({
    ...phase,
    phase: phase.phase || phase.name || `Phase ${index + 1}`,
    title: phase.title || phase.name || `Learning Phase ${index + 1}`,
    duration: phase.duration || phase.timeline || "Flexible",
    tasks: Array.isArray(phase.tasks)
      ? phase.tasks
      : Array.isArray(phase.activities)
      ? phase.activities
      : [],
  }));
}

function findTaskInRoadmap(roadmaps, taskId) {
  for (const roadmap of roadmaps) {
    const phases = getPhases(roadmap);

    for (const phase of phases) {
      const selectedTask = phase.tasks.find(
        (item) =>
          item &&
          typeof item === "object" &&
          String(item.id) === String(taskId)
      );

      if (selectedTask) {
        return {
          roadmap,
          phase,
          task: {
            ...selectedTask,
            completed:
              selectedTask.completed === true ||
              selectedTask.status === "completed",
          },
        };
      }
    }
  }

  return null;
}

function TaskDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [dream, setDream] = useState(null);
  const [task, setTask] = useState(null);
  const [phase, setPhase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");

  // Load task details from backend dreams and roadmaps.
  useEffect(() => {
    let cancelled = false;

    async function loadTask() {
      try {
        setLoading(true);
        setError("");

        const dreamsResponse = await dreamApi.getAllDreams();
        const dreams = getDreamList(dreamsResponse);

        if (!dreams.length) {
          throw new Error("No dreams were found in your account.");
        }

        const roadmapResults = await Promise.all(
          dreams.map(async (dreamItem) => {
            const dreamId = dreamItem.id || dreamItem._id;

            if (!dreamId) return null;

            const response = await roadmapApi.getRoadmaps(dreamId);

            return {
              dream: dreamItem,
              roadmaps: getRoadmapList(response),
            };
          })
        );

        let foundTask = null;

        for (const result of roadmapResults) {
          if (!result) continue;

          const found = findTaskInRoadmap(
            result.roadmaps,
            decodeURIComponent(id)
          );

          if (found) {
            foundTask = {
              ...found,
              dream: result.dream,
            };
            break;
          }
        }

        if (!foundTask) {
          throw new Error(
            "Task not found. It may have been removed from your roadmap."
          );
        }

        if (cancelled) return;

        setDream(foundTask.dream);
        setTask(foundTask.task);
        setPhase(foundTask.phase);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load task details.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (id) {
      loadTask();
    } else {
      setError("Task ID is missing.");
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Save task completion status through the backend.
  const toggleCompletion = async () => {
    if (!task?.id) {
      setError("This task does not have a valid backend task ID.");
      return;
    }

    const nextCompleted = !task.completed;
    const nextStatus = nextCompleted ? "completed" : "pending";

    try {
      setUpdating(true);
      setError("");

      await apiClient.patch(`/tasks/${task.id}/status`, {
        status: nextStatus,
      });

      setTask((previous) => ({
        ...previous,
        completed: nextCompleted,
        status: nextStatus,
      }));
    } catch (err) {
      setError(
        err.message || "Unable to update task status. Please try again."
      );
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <main style={styles.page}>
        <div style={styles.card}>
          <h2>Loading task details...</h2>
          <p style={styles.subtitle}>
            Please wait while we fetch your learning activity.
          </p>
        </div>
      </main>
    );
  }

  if (error && !task) {
    return (
      <main style={styles.page}>
        <div style={styles.card}>
          <h2>Task unavailable</h2>
          <p style={styles.subtitle}>{error}</p>

          <button
            style={styles.button}
            onClick={() => navigate("/dreams")}
          >
            Back to Dashboard
          </button>
        </div>
      </main>
    );
  }

  if (!task || !dream || !phase) return null;

  const resources = Array.isArray(task.resources)
    ? task.resources
    : Array.isArray(task.learning_resources)
    ? task.learning_resources
    : [];

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <button
          style={styles.backButton}
          onClick={() => navigate(-1)}
        >
          ← Back
        </button>

        {error && (
          <p role="alert" style={styles.errorMessage}>
            {error}
          </p>
        )}

        <section style={styles.card}>
          <span style={styles.label}>
            ASPIRA • TASK DETAILS
          </span>

          <h1 style={styles.heading}>
            {task.title || task.name || "Learning Task"}
          </h1>

          <p style={styles.subtitle}>
            Review your learning activity and track your progress.
          </p>

          <div style={styles.infoBox}>
            <h3>My Dream</h3>
            <p>{dream.title || dream.name || "Your Dream"}</p>
          </div>

          <div style={styles.infoBox}>
            <h3>Learning Phase</h3>
            <p>{phase.title}</p>
            <span style={styles.smallText}>
              {phase.phase} • {phase.duration}
            </span>
          </div>

          <div style={styles.infoBox}>
            <h3>Task Description</h3>
            <p>
              {task.description ||
                task.details ||
                "Work on this learning activity, practice the required concepts and apply what you learn."}
            </p>
          </div>

          <div style={styles.infoBox}>
            <h3>Task Status</h3>

            <span
              style={
                task.completed
                  ? styles.completed
                  : styles.pending
              }
            >
              {task.completed
                ? "Completed ✓"
                : "Not Completed"}
            </span>
          </div>

          <div style={styles.infoBox}>
            <h3>Learning Resources</h3>

            {resources.length > 0 ? (
              <ul style={styles.resourceList}>
                {resources.map((resource, index) => {
                  const title =
                    typeof resource === "string"
                      ? resource
                      : resource.title || resource.name || "Learning resource";

                  const url =
                    typeof resource === "object"
                      ? resource.url || resource.link
                      : null;

                  return (
                    <li key={resource.id || index}>
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          style={styles.resourceLink}
                        >
                          {title}
                        </a>
                      ) : (
                        title
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p style={styles.smallText}>
                No learning resources have been added to this task yet.
              </p>
            )}
          </div>

          <button
            style={{
              ...styles.button,
              background: task.completed ? "#e8e6f8" : "#6558d3",
              color: task.completed ? "#6558d3" : "#fff",
              opacity: updating ? 0.7 : 1,
              cursor: updating ? "not-allowed" : "pointer",
            }}
            onClick={toggleCompletion}
            disabled={updating || !task.id}
          >
            {updating
              ? "Saving..."
              : task.completed
              ? "Mark as Incomplete"
              : "Mark as Completed ✓"}
          </button>
        </section>

        <p style={styles.footer}>
          Every small achievement takes you closer to your dream. 💜
        </p>
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #f5efff, #f4f6fc)",
    padding: "40px 20px",
  },
  container: {
    maxWidth: "800px",
    margin: "auto",
  },
  backButton: {
    border: "none",
    background: "transparent",
    color: "#6558d3",
    fontSize: "15px",
    fontWeight: "600",
    cursor: "pointer",
    marginBottom: "20px",
  },
  card: {
    background: "#fff",
    borderRadius: "20px",
    padding: "35px",
    boxShadow: "0 10px 30px rgba(89,54,145,0.10)",
  },
  label: {
    color: "#9169d5",
    fontSize: "12px",
    fontWeight: "bold",
    letterSpacing: "1px",
  },
  heading: {
    color: "#30284f",
    fontSize: "28px",
    marginTop: "18px",
    overflowWrap: "anywhere",
  },
  infoBox: {
    background: "#faf8ff",
    padding: "18px",
    borderRadius: "12px",
    marginTop: "18px",
    border: "1px solid #f0ecfa",
  },
  button: {
    marginTop: "25px",
    padding: "13px 22px",
    border: "none",
    borderRadius: "9px",
    cursor: "pointer",
    fontWeight: "600",
    fontSize: "14px",
  },
  subtitle: {
    color: "#81758f",
    lineHeight: 1.6,
  },
  completed: {
    color: "#258653",
    fontWeight: "bold",
  },
  pending: {
    color: "#b17a25",
    fontWeight: "bold",
  },
  smallText: {
    color: "#85869a",
    fontSize: "12px",
  },
  errorMessage: {
    color: "#b42318",
    background: "#fff0ef",
    padding: "12px",
    borderRadius: "8px",
  },
  resourceList: {
    paddingLeft: "20px",
    color: "#6558d3",
    lineHeight: 1.9,
  },
  resourceLink: {
    color: "#6558d3",
    textDecoration: "underline",
  },
  footer: {
    textAlign: "center",
    color: "#85869a",
    fontSize: "13px",
    marginTop: "25px",
  },
};

export default TaskDetailPage;
