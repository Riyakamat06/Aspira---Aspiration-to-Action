
import { useCallback, useEffect, useState } from "react";
import useAuth from "./useAuth";

function useRoadmap(dreamId) {
  const { user } = useAuth();

  const userId =
    user?.id || user?._id || user?.email?.trim().toLowerCase();

  const storageKey = userId
    ? `aspiraDreams_${userId}`
    : null;

  const [roadmap, setRoadmap] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setLoading(true);

      if (!storageKey) {
        setRoadmap([]);
        setError("Please log in to view your roadmap.");
        return;
      }

      const dreams = JSON.parse(
        localStorage.getItem(storageKey) || "[]"
      );

      const selectedDream = dreams.find(
        (dream) => String(dream.id) === String(dreamId)
      );

      if (!selectedDream) {
        setRoadmap([]);
        setError("Dream not found.");
        return;
      }

      setRoadmap(selectedDream.roadmapTasks || []);
      setError("");
    } catch {
      setError("Unable to load your roadmap.");
      setRoadmap([]);
    } finally {
      setLoading(false);
    }
  }, [dreamId, storageKey]);

  const toggleTask = useCallback(
    (phaseIndex, taskIndex) => {
      try {
        if (!storageKey) {
          setError("Please log in to update your progress.");
          return;
        }

        const dreams = JSON.parse(
          localStorage.getItem(storageKey) || "[]"
        );

        const dreamIndex = dreams.findIndex(
          (dream) => String(dream.id) === String(dreamId)
        );

        if (dreamIndex === -1) {
          setError("Dream not found.");
          return;
        }

        const updatedRoadmap = (
          dreams[dreamIndex].roadmapTasks || []
        ).map((phase, pIndex) => {
          if (pIndex !== phaseIndex) return phase;

          return {
            ...phase,
            tasks: (phase.tasks || []).map((task, tIndex) => {
              if (tIndex !== taskIndex) return task;

              if (typeof task === "string") {
                return {
                  title: task,
                  completed: true,
                };
              }

              return {
                ...task,
                completed: !task.completed,
              };
            }),
          };
        });

        dreams[dreamIndex].roadmapTasks = updatedRoadmap;

        localStorage.setItem(
          storageKey,
          JSON.stringify(dreams)
        );

        setRoadmap(updatedRoadmap);
        setError("");
      } catch {
        setError("Unable to update task progress.");
      }
    },
    [dreamId, storageKey]
  );

  const totalTasks = roadmap.reduce(
    (total, phase) => total + (phase.tasks?.length || 0),
    0
  );

  const completedTasks = roadmap.reduce(
    (total, phase) =>
      total +
      (phase.tasks || []).filter(
        (task) =>
          typeof task === "object" && task.completed
      ).length,
    0
  );

  const progress =
    totalTasks > 0
      ? Math.round((completedTasks / totalTasks) * 100)
      : 0;

  return {
    roadmap,
    loading,
    error,
    toggleTask,
    totalTasks,
    completedTasks,
    progress,
  };
}

export default useRoadmap;
