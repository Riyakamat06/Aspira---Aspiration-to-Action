# Aspira – Data Dictionary (M1 Database)

Owner: Ananya. PK = primary key. FK = foreign key. Dates are stored as UTC.
Covers the 8 tables built in the two-week model. Tables marked "Later" in the
file structure (evidence, resource, attachment, reminder, quiz attempt) are not included.

## users
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| full_name | text (100) | required |
| email | text (255) | required, unique |
| hashed_password | text (255) | required; hash only, never the real password |
| created_at | datetime | set automatically |

## dreams
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| user_id | integer | FK to users.id, delete cascade |
| title | text (200) | required |
| description | text | optional |
| status | text (20) | default "active" |
| created_at | datetime | set automatically |

## roadmaps
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| dream_id | integer | FK to dreams.id, delete cascade |
| title | text (200) | required |
| summary | text | optional |
| intake_json | text | optional; the learner's intake answers saved as JSON text, so a roadmap can be regenerated without asking again |
| source | text (20) | "ai" or "user", default "ai" |
| created_at | datetime | set automatically |

## milestones
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| roadmap_id | integer | FK to roadmaps.id, delete cascade |
| title | text (200) | required |
| description | text | optional |
| order_index | integer | position in the roadmap, default 0 |
| target_date | date | optional |

## tasks
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| milestone_id | integer | FK to milestones.id, delete cascade |
| title | text (200) | required |
| task_type | text (20) | project, course, learning or practical |
| status | text (20) | pending, submitted, completed or overdue; default "pending" |
| due_date | date | required |
| description | text | optional; explanation of the task written by the AI |
| estimated_hours | float | optional; AI estimate of the time needed |

## journal_entries
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| user_id | integer | FK to users.id, delete cascade |
| dream_id | integer | FK to dreams.id, optional, set empty on delete |
| content | text | required |
| created_at | datetime | set automatically |

## chat_messages
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| user_id | integer | FK to users.id, delete cascade |
| dream_id | integer | FK to dreams.id, optional, set empty on delete |
| role | text (20) | "user" or "assistant" |
| content | text | required |
| created_at | datetime | set automatically |

## progress_snapshots
| Column | Type | Rules |
|---|---|---|
| id | integer | PK |
| user_id | integer | FK to users.id, delete cascade |
| dream_id | integer | FK to dreams.id, delete cascade |
| week_start | date | Monday of the week |
| tasks_completed | integer | default 0 |
| tasks_total | integer | default 0 |

## Open points for the team
- `task_type` and `status` values are checked in Sonali's schema and `constants.py`, not in the database.
- `due_date` on tasks is required because `TaskCreate` requires it. Riya confirmed that AI tasks always get a due date.
- The roadmap `version` and `disclaimer` are not stored in the table. Riya's roadmap API works them out when it sends a roadmap: version is the roadmap's position among its dream's roadmaps, and the disclaimer is made from the career title.
- Not decided: should the weekly graph count all roadmap versions or only the active one? The table has no "active" column.
- The database address is `settings.database_url` (Riya's `config.py`, set in `.env`), read in `db/session.py`. The two-week demo uses SQLite. PostgreSQL has NOT been tested. Moving to it should mean changing the URL in `.env` and installing the PostgreSQL driver.
- SQLite `create_all` does not add new columns to an old database file. After a column is added, delete the local `aspira.db` and run `python -m app.db.seed_data` again.