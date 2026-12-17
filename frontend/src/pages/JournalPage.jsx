

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import journalApi from "../api/journalApi";

const getEmptyForm = () => ({
  title: "",
  date: new Date().toISOString().split("T")[0],
  category: "Learning",
  content: "",
  mood: "😊",
});

function parseEntry(entry) {
  const raw = entry.content || "";
  const match = raw.match(
    /^Title: (.*)\nCategory: (.*)\nMood: (.*)\nDate: (.*)\n\n([\s\S]*)$/
  );

  return {
    id: entry.id,
    title: match?.[1] || "Journal Entry",
    category: match?.[2] || "Learning",
    mood: match?.[3] || "😊",
    date: match?.[4] || (entry.created_at
      ? new Date(entry.created_at).toISOString().split("T")[0]
      : ""),
    content: match?.[5] || raw,
  };
}

function JournalPage() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(getEmptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadEntries = async () => {
    try {
      setLoading(true);
      const response = await journalApi.getEntries();
      const data = response?.data ?? response;
      setEntries(Array.isArray(data) ? data.map(parseEntry) : []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load journal entries.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntries();
  }, []);

  const handleChange = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (form.title.trim().length < 3) {
      setError("Please enter a title with at least 3 characters.");
      return;
    }

    if (form.content.trim().length < 10) {
      setError("Please write at least 10 characters.");
      return;
    }

    const content = [
      `Title: ${form.title.trim()}`,
      `Category: ${form.category}`,
      `Mood: ${form.mood}`,
      `Date: ${form.date}`,
      "",
      form.content.trim(),
    ].join("\n");

    try {
      setSaving(true);
      await journalApi.createEntry({ content });
      setForm(getEmptyForm());
      await loadEntries();
    } catch (err) {
      setError(err.message || "Unable to save your journal entry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <button style={styles.back} onClick={() => navigate("/dreams")}>
          ← Back to Dashboard
        </button>

        <header style={styles.header}>
          <span style={styles.eyebrow}>REFLECT • LEARN • GROW</span>
          <h1>Your Learning Journal</h1>
          <p style={styles.muted}>
            Capture what you learn, celebrate small wins, and reflect
            on your journey towards your dreams.
          </p>
        </header>

        <section style={styles.formCard}>
          <h2>Add a Journal Entry</h2>
          <p style={styles.muted}>Write about your learning experience today.</p>

          <form onSubmit={handleSubmit}>
            <label style={styles.label} htmlFor="title">Entry Title</label>
            <input
              id="title"
              style={styles.input}
              name="title"
              value={form.title}
              onChange={handleChange}
              placeholder="Example: Learned React basics"
              required
            />

            <div style={styles.twoColumns}>
              <div>
                <label style={styles.label} htmlFor="date">Date</label>
                <input
                  id="date"
                  style={styles.input}
                  type="date"
                  name="date"
                  value={form.date}
                  onChange={handleChange}
                  required
                />
              </div>

              <div>
                <label style={styles.label} htmlFor="category">Category</label>
                <select
                  id="category"
                  style={styles.input}
                  name="category"
                  value={form.category}
                  onChange={handleChange}
                >
                  <option>Learning</option>
                  <option>Practice</option>
                  <option>Project</option>
                  <option>Achievement</option>
                  <option>Reflection</option>
                </select>
              </div>
            </div>

            <label style={styles.label} htmlFor="mood">How are you feeling?</label>
            <select
              id="mood"
              style={styles.input}
              name="mood"
              value={form.mood}
              onChange={handleChange}
            >
              <option value="😊">😊 Happy</option>
              <option value="😃">😃 Excited</option>
              <option value="😐">😐 Okay</option>
              <option value="😓">😓 Challenged</option>
              <option value="💪">💪 Motivated</option>
            </select>

            <label style={styles.label} htmlFor="content">
              What did you learn today?
            </label>
            <textarea
              id="content"
              style={styles.textarea}
              name="content"
              value={form.content}
              onChange={handleChange}
              placeholder="Describe what you studied, practiced, or achieved..."
              rows="5"
              required
            />

            {error && <p role="alert" style={styles.error}>{error}</p>}

            <button type="submit" style={styles.submit} disabled={saving}>
              {saving ? "Saving..." : "+ Save Journal Entry"}
            </button>
          </form>
        </section>

        <section style={styles.entriesSection}>
          <div style={styles.entriesHeading}>
            <div>
              <h2>Your Entries</h2>
              <p style={styles.muted}>Your learning memories in one place.</p>
            </div>
            <span style={styles.count}>{entries.length} entries</span>
          </div>

          {loading ? (
            <p style={styles.muted}>Loading journal entries...</p>
          ) : entries.length === 0 ? (
            <div style={styles.empty}>
              <div style={{ fontSize: 42 }}>📖</div>
              <h3>Your journal is waiting!</h3>
              <p style={styles.muted}>Add your first entry to begin tracking your learning.</p>
            </div>
          ) : (
            <div style={styles.entryList}>
              {entries.map((entry) => (
                <article key={entry.id} style={styles.entryCard}>
                  <div style={styles.entryTop}>
                    <div>
                      <span style={styles.category}>{entry.category}</span>
                      <h3 style={styles.entryTitle}>{entry.title}</h3>
                    </div>
                    <span style={{ fontSize: 25 }}>{entry.mood}</span>
                  </div>

                  <p style={styles.entryContent}>{entry.content}</p>
                  <div style={styles.entryBottom}>📅 {entry.date}</div>
                </article>
              ))}
            </div>
          )}
        </section>

        <p style={styles.footer}>
          Every day is an opportunity to learn something new. 💜
        </p>
      </div>
    </main>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "linear-gradient(135deg, #f7f6ff, #f4f6fc)", padding: "35px 20px" },
  container: { maxWidth: 850, margin: "0 auto" },
  back: { border: "none", background: "transparent", color: "#6558d3", fontWeight: 600, cursor: "pointer", marginBottom: 25 },
  header: { marginBottom: 30 },
  eyebrow: { color: "#6558d3", fontSize: 11, fontWeight: 700, letterSpacing: 2 },
  formCard: { background: "white", padding: 28, borderRadius: 18, border: "1px solid #ececf4", marginBottom: 35, boxShadow: "0 5px 18px rgba(50,40,100,0.04)" },
  label: { display: "block", fontSize: 13, fontWeight: 600, color: "#45465b", margin: "18px 0 8px" },
  input: { width: "100%", padding: 12, border: "1px solid #dedee9", borderRadius: 9, fontSize: 14, background: "white", boxSizing: "border-box" },
  textarea: { width: "100%", padding: 12, border: "1px solid #dedee9", borderRadius: 9, fontSize: 14, resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" },
  twoColumns: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 18 },
  submit: { width: "100%", padding: 13, marginTop: 22, border: "none", borderRadius: 9, background: "#6558d3", color: "white", fontWeight: 600, cursor: "pointer" },
  error: { color: "#d9364f", fontSize: 13, marginTop: 15 },
  muted: { color: "#85869a", fontSize: 13, lineHeight: 1.6 },
  entriesSection: { marginBottom: 30 },
  entriesHeading: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 15, marginBottom: 18 },
  count: { background: "#eeedff", color: "#6558d3", padding: "8px 13px", borderRadius: 20, fontSize: 12, fontWeight: 600 },
  empty: { textAlign: "center", background: "white", padding: "45px 20px", borderRadius: 15, border: "1px solid #ececf4" },
  entryList: { display: "grid", gap: 15 },
  entryCard: { background: "white", padding: 22, borderRadius: 16, border: "1px solid #ececf4", boxShadow: "0 4px 15px rgba(50,40,100,0.04)" },
  entryTop: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 },
  category: { color: "#6558d3", fontSize: 11, fontWeight: 700, textTransform: "uppercase" },
  entryTitle: { color: "#30284f", margin: "8px 0", overflowWrap: "anywhere" },
  entryContent: { color: "#65667a", fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap" },
  entryBottom: { color: "#85869a", fontSize: 12, borderTop: "1px solid #eeeeF5", paddingTop: 13 },
  footer: { textAlign: "center", color: "#85869a", fontSize: 13, marginTop: 30 },
};

export default JournalPage;
